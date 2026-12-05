#!/usr/bin/env node
// Local Docker operator tool. Only explicit apply changes the database; requires stopped app and fresh backup.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

const MODEL = 'text-embedding-3-small';
const container = 'cocinacore-final-local-postgres-1';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hash = text => createHash('sha256').update(text).digest('hex');
const sql = statement => execFileSync('docker', ['exec', '-i', container, 'sh', '-c',
  'exec psql -X -qAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'],
  { input: statement, encoding: 'utf8', maxBuffer: 100 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
function snapshot() {
  const rows = JSON.parse(sql(`BEGIN READ ONLY;
    SELECT coalesce(json_agg(json_build_object('id', id, 'content', content,
      'source', source_type, 'model', metadata->>'embedding_model') ORDER BY id), '[]'::json)
    FROM public.book_chunks WHERE source_type IN ('global_pdf','tenant_pdf')
      AND (metadata->>'embedding_model') IS DISTINCT FROM '${MODEL}';
    COMMIT;`));
  if (!Array.isArray(rows) || rows.some(r => !uuid.test(r.id) || r.source !== 'global_pdf' ||
      typeof r.content !== 'string' || !r.content.trim() || r.content.length > 5000))
    throw new Error('Unexpected source scope or invalid text; this local conversion supports global PDFs only.');
  return rows;
}
function validVector(v) {
  return Array.isArray(v) && v.length === 1536 && v.every(Number.isFinite) && v.some(n => n !== 0);
}
async function embed(texts) {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) throw new Error('OpenAI API key not configured.');
  const response = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: MODEL, input: texts, dimensions: 1536, encoding_format: 'float' }),
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error('Embedding request failed with HTTP ' + response.status);
  const data = await response.json();
  if (data.model !== MODEL || !Array.isArray(data.data) || data.data.length !== texts.length)
    throw new Error('Unexpected embedding response.');
  const result = Array(texts.length).fill(null);
  for (const row of data.data) {
    if (!Number.isInteger(row.index) || row.index < 0 || row.index >= result.length ||
        result[row.index] !== null || !validVector(row.embedding)) throw new Error('Invalid vector response.');
    result[row.index] = row.embedding;
  }
  if (result.some(v => !v)) throw new Error('Incomplete response.');
  return { vectors: result, tokens: Number.isSafeInteger(data.usage?.total_tokens) ? data.usage.total_tokens : 0 };
}
function assertPrivate(path) {
  if ((statSync(dirname(path)).mode & 0o077) !== 0) throw new Error('Use a private directory (0700).');
}
function validateStage(path, rows) {
  assertPrivate(path);
  if ((statSync(path).mode & 0o077) !== 0) throw new Error('Stage file must be private (0600).');
  const stage = JSON.parse(readFileSync(path, 'utf8'));
  if (stage.model !== MODEL || stage.rows.length !== rows.length ||
    !validVector(stage.queryVector) ||
    rows.some((r, i) => stage.rows[i]?.id !== r.id || stage.rows[i]?.contentHash !== hash(r.content) ||
      !validVector(stage.rows[i]?.vector))) throw new Error('Stage does not match current database snapshot.');
  return stage;
}
// Use the identical guarded update in rehearsal and cutover.
function conversionSql(table, stage) {
  const payload = JSON.stringify(stage.rows.map(r => ({id:r.id, contentHash:r.contentHash, vector:r.vector})));
  return `
    CREATE TEMP TABLE cc_openai_payload (id uuid PRIMARY KEY, content_hash text NOT NULL, embedding vector(1536) NOT NULL) ON COMMIT DROP;
    INSERT INTO cc_openai_payload
      SELECT (s->>'id')::uuid, s->>'contentHash', (s->>'vector')::vector(1536)
      FROM jsonb_array_elements($stage$${payload}$stage$::jsonb) s;
    DO $guard$ BEGIN
      IF (SELECT count(*) FROM ${table} WHERE source_type IN ('global_pdf','tenant_pdf')
          AND metadata->>'embedding_model' IS DISTINCT FROM '${MODEL}') <> (SELECT count(*) FROM cc_openai_payload)
        OR EXISTS (SELECT 1 FROM cc_openai_payload p LEFT JOIN ${table} c ON c.id=p.id
          WHERE c.id IS NULL OR c.source_type <> 'global_pdf' OR c.tenant_id IS NOT NULL
          OR c.global_book_id IS NULL OR c.tenant_book_id IS NOT NULL
          OR c.metadata->>'embedding_model' = '${MODEL}'
          OR encode(sha256(convert_to(c.content,'UTF8')), 'hex') IS DISTINCT FROM p.content_hash)
      THEN RAISE EXCEPTION 'Reindex snapshot changed; refusing cutover'; END IF;
    END $guard$;
    UPDATE ${table} c SET embedding = p.embedding,
      metadata = jsonb_set(c.metadata, '{embedding_model}', to_jsonb('${MODEL}'::text), true)
      FROM cc_openai_payload p WHERE c.id=p.id;
    DO $guard$ BEGIN
      IF EXISTS (SELECT 1 FROM cc_openai_payload p JOIN ${table} c ON c.id=p.id
        WHERE c.metadata->>'embedding_model' IS DISTINCT FROM '${MODEL}' OR c.embedding::text IS DISTINCT FROM p.embedding::text)
      THEN RAISE EXCEPTION 'Reindex write verification failed'; END IF;
    END $guard$;
    SELECT json_build_object('converted',count(*),'dimensions_valid',bool_and(vector_dims(c.embedding)=1536))
      FROM ${table} c JOIN cc_openai_payload p ON c.id=p.id
      WHERE c.metadata->>'embedding_model'='${MODEL}';`;
}
function verify(path, rows) {
  const stage = validateStage(path, rows);
  const vector = JSON.stringify(stage.queryVector);
  const result = sql(`BEGIN;
    CREATE TEMP TABLE cc_openai_stage ON COMMIT DROP AS
      SELECT id, content, source_type, tenant_id, global_book_id, tenant_book_id, metadata, embedding
      FROM public.book_chunks WHERE source_type IN ('global_pdf','tenant_pdf');
    ${conversionSql('cc_openai_stage',stage)}
    SELECT json_build_object('matches',count(*),'best_similarity',round(max(similarity)::numeric,4))
      FROM (SELECT 1-(embedding <=> '${vector}'::vector(1536)) AS similarity
        FROM cc_openai_stage WHERE source_type='global_pdf' AND tenant_id IS NULL
          AND global_book_id IS NOT NULL AND tenant_book_id IS NULL
          AND metadata->>'embedding_model'='${MODEL}'
          AND 1-(embedding <=> '${vector}'::vector(1536)) > 0.35
        ORDER BY embedding <=> '${vector}'::vector(1536) LIMIT 6) matched;
    ROLLBACK;`);
  const [converted, matches] = result.split('\n').map(JSON.parse);
  if (converted.converted !== rows.length || !converted.dimensions_valid || matches.matches < 1)
    throw new Error('PostgreSQL semantic verification failed.');
  console.log(JSON.stringify({ verification: 'PASS', ...converted, ...matches, originalDatabaseModified: false }));
}
function apply(path, rows) {
  const stage = validateStage(path, rows);
  // Never replace vectors while the legacy application is serving traffic.
  const running = execFileSync('docker',['inspect','cocinacore-final-local-app-1','--format','{{.State.Running}}'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  if (running !== 'false') throw new Error('Cutover requires the original application to be stopped.');
  const backup = join(dirname(path),'pre-openai-cutover.dump');
  const archive = execFileSync('docker',['exec',container,'sh','-c',
    'exec pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"'],{maxBuffer:100*1024*1024,stdio:['ignore','pipe','pipe']});
  writeFileSync(backup,archive,{mode:0o600,flag:'wx'});
  execFileSync('docker',['exec','-i',container,'pg_restore','--file=/dev/null'],{input:archive,stdio:['pipe','ignore','pipe']});
  const result = JSON.parse(sql(`BEGIN;
    SET LOCAL lock_timeout='5s';
    SET LOCAL statement_timeout='60s';
    LOCK TABLE public.book_chunks IN SHARE ROW EXCLUSIVE MODE;
    ${conversionSql('public.book_chunks',stage)}
    COMMIT;`));
  console.log(JSON.stringify({cutover:'PASS',...result,backup}));
}
async function main() {
  const mode = process.argv[2] ?? 'plan';
  if (!['plan','stage','verify','apply'].includes(mode)) throw new Error('Usage: plan | stage <private-file> | verify <private-file> | apply <private-file>');
  const rows = snapshot();
  console.log(JSON.stringify({ mode, fragments: rows.length, characters: rows.reduce((sum,r)=>sum+r.content.length,0), model:MODEL }));
  if (mode === 'plan') return;
  const path = process.argv[3];
  if (!path || !rows.length) throw new Error('Stage path and pending rows required.');
  if (mode === 'verify') return verify(path, rows);
  if (mode === 'apply') return apply(path, rows);
  assertPrivate(path);
  // Reserve before requesting paid embeddings; never overwrite an existing stage.
  writeFileSync(path, '', { mode:0o600, flag:'wx' });
  const staged = [];
  let tokens = 0;
  for (let i=0;i<rows.length;i+=60) {
    const batch = rows.slice(i,i+60);
    const output = await embed(batch.map(r=>r.content));
    tokens += output.tokens;
    staged.push(...batch.map((r,j)=>({id:r.id,contentHash:hash(r.content),vector:output.vectors[j]})));
    console.log(JSON.stringify({ staged:staged.length,total:rows.length }));
  }
  // Use a fragment-derived query to check the same-model retrieval contract.
  const query = await embed([rows[0].content.slice(0,300)]);
  tokens += query.tokens;
  writeFileSync(path, JSON.stringify({model:MODEL,rows:staged,queryVector:query.vectors[0],tokens}), { mode:0o600 });
  console.log(JSON.stringify({stage:'complete',fragments:staged.length,tokens}));
  verify(path,rows);
}
main().catch(error => { console.error(error instanceof Error && !error.stderr ? error.message : 'Database operator command failed.'); process.exitCode=1; });
