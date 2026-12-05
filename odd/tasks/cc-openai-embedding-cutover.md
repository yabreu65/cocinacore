# OA7: embedding cutover
- Existing vectors have unverified provenance. Do not label them Gemini without evidence.
- Prepare additive migration 028; no existing content, PDF, vector or RLS mutation.
- Keep OpenAI generation independent of embedding selection.
- Before cutover: update ledger/manifest, capability attestations, global writer view checks, bootstrap and CI boundaries. Preserve historical migrations.
- Do not trust browser-supplied model labels. Generate trusted vectors server-side, or attest exact content/vector/model before persistence.
- Reindex stored content under operator authority, with backup and bounded batches; never grant runtime UPDATE on book_chunks.
- Switch search and writes together after complete coverage, or filter strictly by model during migration. No cross-model similarity.
- Validate tenant isolation, global writer access, partial indexes, rollback and real retrieval.

## Revised storage decision
Use book_chunks.metadata.embedding_model (verified by server-signed proof) rather than migration 028. Preserve existing global writer view and all RLS/ACL attestations. Explicit provider mode retrieves only exact model tags; legacy mode excludes OpenAI-tagged chunks. Old untagged chunks require reindexing before OpenAI cutover. No schema migration or new privilege is required.
