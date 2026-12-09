export type ParsedChunk = { content: string; pageNumber: number };

// Nginx allows 50 MiB for the multipart upload. Reserve 1 MiB for
// multipart framing and headers; preflight text, vectors and metadata in UTF-8.
export const PDF_UPLOAD_BUDGET_BYTES = 49 * 1024 * 1024;
// Leave headroom for the observed free-tier limits of 100 inputs and
// 30,000 tokens per minute. UTF-8 bytes are a conservative local size
// proxy, not an exact Gemini tokenizer or a shared quota counter.
const BATCH_SIZE = 60;
const BATCH_BYTE_LIMIT = 20_000;
const VECTOR_DIMENSIONS = 1536;
const MAX_RETRIES_PER_BATCH = 2;
const MAX_RETRIES_PER_UPLOAD = 6;
const MAX_RETRY_DELAY_SECONDS = 120;
// Conservative per-upload pacing for the observed free-tier quota of
// 100 embedding inputs/minute. Other clients can still consume shared quota.
const MIN_BATCH_PAUSE_SECONDS = 65;
// A finite JS number serialized as JSON needs at most 25 ASCII bytes,
// plus one separator. This upper bound avoids provider calls for oversized uploads.
const MAX_VECTOR_JSON_BYTES = VECTOR_DIMENSIONS * 26;
const encoder = new TextEncoder();

export function chunkPdfPage(content: string, pageNumber: number): ParsedChunk[] {
  const normalized = content.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  const chunks: ParsedChunk[] = [];
  let start = 0;
  while (start < normalized.length) {
    const end = Math.min(start + 900, normalized.length);
    const piece = normalized.slice(start, end).trim();
    if (piece) chunks.push({ content: piece, pageNumber });
    if (end >= normalized.length) break;
    start = end - 120;
  }
  return chunks;
}

export function assertPdfUploadSize(bytes: number, budget = PDF_UPLOAD_BUDGET_BYTES): void {
  if (!Number.isSafeInteger(bytes) || bytes < 0 || bytes > budget) {
    throw new Error('El PDF y su índice superan el tamaño de carga admitido por el servidor (' + (budget / (1024 * 1024) + 1) + ' MiB). Probá con un archivo más pequeño o dividilo. No se guardó el libro.');
  }
}

export function estimatedPdfChunkBytes(chunk: ParsedChunk): number {
  if (!chunk.content.trim() || chunk.content.length > 5000 ||
    !Number.isSafeInteger(chunk.pageNumber) || chunk.pageNumber < 1) {
    throw new Error('El PDF contiene un fragmento de texto inválido.');
  }
  return encoder.encode(JSON.stringify({ ...chunk, embedding: [] })).byteLength
    + MAX_VECTOR_JSON_BYTES + 128;
}

export function preparePdfChunks(
  chunks: ParsedChunk[],
  fileSizeBytes = 0,
  metadataBytes = 0,
  budget = PDF_UPLOAD_BUDGET_BYTES,
): ParsedChunk[] {
  if (!chunks.length) {
    throw new Error('El PDF no contiene texto extraíble. Usá una versión con texto o aplicá OCR antes de subirlo.');
  }
  assertPdfUploadSize(fileSizeBytes, budget);
  assertPdfUploadSize(metadataBytes, budget);
  let bytes = fileSizeBytes + metadataBytes + 2;
  for (const chunk of chunks) {
    bytes += estimatedPdfChunkBytes(chunk);
    assertPdfUploadSize(bytes, budget);
  }
  return chunks;
}

function isValidVector(value: unknown): value is number[] {
  return Array.isArray(value) &&
    value.length === VECTOR_DIMENSIONS &&
    value.every((entry) => typeof entry === 'number' && Number.isFinite(entry)) &&
    value.some((entry) => entry !== 0);
}

function embeddingBatches(chunks: ParsedChunk[]): string[][] {
  const batches: string[][] = [];
  let batch: string[] = [];
  let bytes = 0;
  for (const { content } of chunks) {
    const contentBytes = encoder.encode(content).byteLength;
    if (batch.length && (batch.length >= BATCH_SIZE || bytes + contentBytes > BATCH_BYTE_LIMIT)) {
      batches.push(batch);
      batch = [];
      bytes = 0;
    }
    batch.push(content);
    bytes += contentBytes;
  }
  if (batch.length) batches.push(batch);
  return batches;
}

// The upload deadline must cover every mandatory 65-second inter-batch pause,
// plus bounded quota retries and a per-request allowance for the provider.
export function embeddingDeadlineMs(chunks: ParsedChunk[]): number {
  const batchCount = embeddingBatches(chunks).length;
  return (
    Math.max(0, batchCount - 1) * MIN_BATCH_PAUSE_SECONDS +
    MAX_RETRIES_PER_UPLOAD * MAX_RETRY_DELAY_SECONDS +
    batchCount * 30 + 120
  ) * 1000;
}

export async function embedPdfChunks(
  chunks: ParsedChunk[],
  onProgress?: (completed: number, total: number) => void,
  onWait?: (completed: number, total: number, seconds: number) => void,
  endpoint = '/api/embeddings',
  signal?: AbortSignal,
  budget = PDF_UPLOAD_BUDGET_BYTES,
): Promise<number[][] & { proofs?: string[]; modelUsed?: string }> {
  const candidates = preparePdfChunks(chunks, 0, 0, budget);
  const batches = embeddingBatches(candidates);
  const embeddings: number[][] & { proofs?: string[]; modelUsed?: string } = [];
  let receivedSignedBatch: boolean | undefined;
  let retries = 0;
  const pause = async (seconds: number) => {
    onWait?.(embeddings.length, candidates.length, seconds);
    await new Promise<void>((resolve) => setTimeout(resolve, seconds * 1000));
  };
  for (const texts of batches) {
    if (embeddings.length > 0 && embeddings.modelUsed !== 'text-embedding-3-small') await pause(MIN_BATCH_PAUSE_SECONDS);
    let batchRetries = 0;
    let response: Response;
    while (true) {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texts }),
        ...(signal ? { signal } : {}),
      });
      if (response.ok) break;
      const payload: unknown = await response.json().catch(() => null);
      const message = payload && typeof payload === 'object' && 'error' in payload &&
        typeof payload.error === 'string' ? payload.error : 'Error de embeddings.';
      const header = response.headers.get('Retry-After');
      const seconds = header && /^\d+$/.test(header) ? Number(header) :
        !header && endpoint === '/api/library/private-pdfs/embeddings' ? MIN_BATCH_PAUSE_SECONDS : null;
      if (response.status !== 429 || seconds === null || !Number.isSafeInteger(seconds) ||
        seconds < 1 || seconds > MAX_RETRY_DELAY_SECONDS ||
        batchRetries >= MAX_RETRIES_PER_BATCH || retries >= MAX_RETRIES_PER_UPLOAD) {
        throw new Error(message);
      }
      batchRetries += 1;
      retries += 1;
      await pause(Math.max(MIN_BATCH_PAUSE_SECONDS, seconds));
    }
    const payload: unknown = await response.json();
    const vectors = payload && typeof payload === 'object' && 'embeddings' in payload
      ? payload.embeddings : null;
    if (!Array.isArray(vectors) || vectors.length !== texts.length || !vectors.every(isValidVector)) {
      throw new Error('El servicio de embeddings devolvió un resultado incompleto o inválido. No se indexó el PDF.');
    }
    const evidence = payload as { proofs?: unknown; modelUsed?: unknown };
    const signed = evidence.proofs !== undefined;
    if (receivedSignedBatch !== undefined && receivedSignedBatch !== signed) throw new Error('Cambió el proveedor durante la indexación.');
    receivedSignedBatch = signed;
    if (signed) {
      if (!Array.isArray(evidence.proofs) || evidence.proofs.length !== texts.length ||
        !evidence.proofs.every(proof => typeof proof === 'string') ||
        (evidence.modelUsed !== 'gemini-embedding-001' && evidence.modelUsed !== 'text-embedding-3-small') ||
        (embeddings.modelUsed && embeddings.modelUsed !== evidence.modelUsed)) {
        throw new Error('El servicio devolvió un índice sin procedencia válida.');
      }
      embeddings.modelUsed = evidence.modelUsed;
      (embeddings.proofs ??= []).push(...(evidence.proofs as string[]));
    }
    embeddings.push(...vectors);
    onProgress?.(embeddings.length, candidates.length);
  }
  return embeddings;
}
