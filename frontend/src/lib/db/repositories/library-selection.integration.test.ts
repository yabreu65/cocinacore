import { afterAll,beforeAll,describe,expect,it } from 'vitest';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { getPool } from '@/lib/db';
import { listCatalogSelection,listSearchableBooks,searchChunks } from './bookChunkRepository';
const enabled=process.env.COCINACORE_LIBRARY_SELECTION_TEST==='1';
const a={tenantId:randomUUID(),userId:randomUUID()};
const a2={tenantId:a.tenantId,userId:randomUUID()};
const b={tenantId:randomUUID(),userId:randomUUID()};
const globalBook=randomUUID(),privateA=randomUUID(),privateB=randomUUID(),otherA=randomUUID(),empty=randomUUID(),legacy=randomUUID();
const embedding=[1,...Array<number>(1535).fill(0)];
let admin:Pool;
describe.skipIf(!enabled)('M03 library selection on disposable PostgreSQL',()=>{
  beforeAll(async()=>{
    const owner=new URL(process.env.SIGNUP_TEST_ADMIN_URL??'');
    const runtime=new URL(process.env.DATABASE_URL??'');
    if(owner.hostname!=='127.0.0.1'||owner.pathname!=='/signup_real_disposable'||owner.username!=='cocinacore'||runtime.host!==owner.host||runtime.pathname!==owner.pathname||runtime.username!=='cocinacore_runtime_rls') throw new Error('Disposable PostgreSQL required');
    admin=new Pool({connectionString:owner.toString()});
    const marker=await admin.query<{marker:string}>("select shobj_description(oid,'pg_database') marker from pg_database where datname=current_database()");
    if(marker.rows[0]?.marker!=='cocinacore-signup-real-disposable')throw new Error('Disposable marker required');
    await admin.query("insert into tenants(id,name) values($1,'A'),($2,'B')",[a.tenantId,b.tenantId]);
    for(const scope of [a,a2,b]){
      await admin.query("insert into users(id,tenant_id,email,password_hash) values($1,$2,$3,'fixture')",[scope.userId,scope.tenantId,scope.userId+'@example.test']);
      await admin.query('insert into tenant_memberships(tenant_id,user_id) values($1,$2)',[scope.tenantId,scope.userId]);
    }
    await admin.query("insert into global_books(id,title) values($1,'Global'),($2,'Empty'),($3,'Legacy')",[globalBook,empty,legacy]);
    await admin.query("insert into tenant_books(id,tenant_id,title) values($1,$2,'Private A'),($3,$2,'Other A'),($4,$5,'Private B')",[privateA,a.tenantId,otherA,privateB,b.tenantId]);
    for(const [id,tenantId,content] of [[globalBook,null,'global'],[privateA,a.tenantId,'private A'],[otherA,a.tenantId,'other A'],[privateB,b.tenantId,'private B'],[legacy,null,'legacy']] as const){
      await admin.query('insert into book_chunks(tenant_id,global_book_id,tenant_book_id,source_type,content,metadata,embedding) values($1,$2,$3,$4,$5,$6::jsonb,$7::vector(1536))',[tenantId,tenantId?null:id,tenantId?id:null,tenantId?'tenant_pdf':'global_pdf',content,JSON.stringify({embedding_model:id===legacy?'gemini-embedding-001':'text-embedding-3-small'}),JSON.stringify(embedding)]);
    }
  });
  afterAll(async()=>{await admin?.end();await getPool().end();});
  const search=(scope:typeof a,libraryScope?:Parameters<typeof searchChunks>[0]['libraryScope'],matchCount=10)=>searchChunks({...scope,embedding,embeddingModel:'text-embedding-3-small',libraryScope,matchCount,statementTimeoutMs:5000});
  it('lists the global and own household books only, excluding empty and incompatible model books',async()=>{
    const books=await listSearchableBooks(a,'text-embedding-3-small');
    expect(books.map(b=>b.id).sort()).toEqual([globalBook,privateA,otherA].sort());
    expect((await listSearchableBooks(a2,'text-embedding-3-small')).map(b=>b.id).sort()).toEqual(books.map(b=>b.id).sort());
    expect((await listSearchableBooks(b,'text-embedding-3-small')).map(b=>b.id).sort()).toEqual([globalBook,privateB].sort());
    expect((await listSearchableBooks(a)).map(b=>b.id)).toEqual([legacy]);
  });
  it('restricts all, global and private searches to the authorized model and family',async()=>{
    expect((await search(a,{kind:'all'})).map(r=>r.content).sort()).toEqual(['global','other A','private A']);
    expect((await search(a,{kind:'global'},1)).map(r=>r.content)).toEqual(['global']);
    expect((await search(b,{kind:'private'})).map(r=>r.content)).toEqual(['private B']);
  });
  it('filters the exact selected book before LIMIT and rejects foreign, mismatched and unknown book identifiers',async()=>{
    expect((await search(a,{kind:'book',library:'private',bookId:privateA},1)).map(r=>r.content)).toEqual(['private A']);
    expect((await search(a,{kind:'book',library:'global',bookId:globalBook},1)).map(r=>r.content)).toEqual(['global']);
    expect(await search(a,{kind:'book',library:'private',bookId:privateB})).toEqual([]);
    expect(await search(a,{kind:'book',library:'global',bookId:privateA})).toEqual([]);
    expect(await search(a,{kind:'book',library:'private',bookId:randomUUID()})).toEqual([]);
  });
  it('checks the exact global catalog availability and filters selected books before ranking with real RLS',async()=>{
    const second=randomUUID(),unrelated=randomUUID(),noPdf=randomUUID();
    await admin.query("insert into global_books(id,title) values($1,'Second'),($2,'Unrelated'),($3,'No PDF')",[second,unrelated,noPdf]);
    for(const id of [second,unrelated,noPdf]) {
      await admin.query("insert into book_chunks(global_book_id,source_type,content,metadata,embedding) values($1,'global_pdf',$2,$3::jsonb,$4::vector(1536))",[id,id,JSON.stringify({embedding_model:'text-embedding-3-small'}),JSON.stringify(embedding)]);
    }
    for(const id of [globalBook,second,unrelated,legacy,empty]) {
      await admin.query('insert into global_pdf_library(global_book_id,storage_path,uploaded_by) values($1,$2,$3)',[id,'test/'+id+'.pdf',a.userId]);
    }
    const ids=[globalBook,second];
    const scope={kind:'catalog' as const,bookIds:ids};
    expect((await listCatalogSelection(a,ids,'text-embedding-3-small')).map(book=>book.id).sort()).toEqual(ids.slice().sort());
    for(const user of [a,b]){
      expect((await search(user,scope)).map(row=>row.content).sort()).toEqual(['global',second].sort());
      expect(['global',second]).toContain((await search(user,scope,1))[0]?.content);
    }
    expect(await listCatalogSelection(a,[privateB,legacy,empty,noPdf,randomUUID()],'text-embedding-3-small')).toEqual([]);
    expect(await search(a,{kind:'catalog',bookIds:[privateB,noPdf]})).toEqual([]);
  });
});
