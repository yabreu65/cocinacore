import { z } from 'zod';

export const LibraryScopeSchema = z.discriminatedUnion('kind', [
  z.object({kind:z.literal('all')}).strict(),
  z.object({kind:z.literal('global')}).strict(),
  z.object({kind:z.literal('private')}).strict(),
  z.object({kind:z.literal('book'), library:z.enum(['global','private']), bookId:z.string().uuid()}).strict(),
]);
export type LibraryScope = z.infer<typeof LibraryScopeSchema>;
export type SearchableBook = {id:string; title:string; library:'global'|'private'};

export function matchesLibraryScope(scope:LibraryScope|undefined, source:{sourceType:string;bookId:string}):boolean {
  if (!scope || scope.kind === 'all') return true;
  const library = source.sourceType === 'global_pdf' ? 'global' : source.sourceType === 'tenant_pdf' ? 'private' : null;
  if (scope.kind === 'book') return library === scope.library && source.bookId === scope.bookId;
  return library === scope.kind;
}
