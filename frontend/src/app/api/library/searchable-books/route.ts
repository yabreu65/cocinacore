import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/auth/server';
import { getSelectedEmbeddingModel } from '@/lib/ai/embedding-config';
import { listCatalogSelection, listSearchableBooks } from '@/lib/db/repositories/bookChunkRepository';

import { exactCatalogSelection, readCatalogHandoff } from '@/lib/recipes/library-scope';

export async function GET(request:NextRequest) {
  let user;
  try { user = await requireUser(request); } catch { return NextResponse.json({error:'Unauthorized'},{status:401}); }
  if (!user?.tenant) return NextResponse.json({error:'Unauthorized'},{status:401});
  const explicit = process.env.EMBEDDING_PROVIDER !== undefined;
  const model = explicit ? getSelectedEmbeddingModel() : null;
  if (explicit && !model) return NextResponse.json({error:'Biblioteca temporalmente no disponible.'},{status:503});
  try {
    const selection = readCatalogHandoff(request.nextUrl.searchParams);
    if (selection.kind === 'invalid') return NextResponse.json({error:'Selección de libros inválida.'},{status:400});
    const scope = {tenantId:user.tenant.tenantId,userId:user.id};
    const books = selection.kind === 'selected'
      ? await listCatalogSelection(scope,selection.bookIds,model ?? undefined,{signal:request.signal})
      : await listSearchableBooks(scope,model ?? undefined);
    if (selection.kind === 'selected' && !exactCatalogSelection(selection.bookIds,books))
      return NextResponse.json({error:'Algunos libros de la selección no están disponibles para consultar. Volvé al catálogo.'},{status:422,headers:{'Cache-Control':'private, no-store'}});
    return NextResponse.json({books:books.map(({id,title,library})=>({id,title,library}))},{headers:{'Cache-Control':'private, no-store'}});
  } catch { return NextResponse.json({error:'No se pudo cargar la biblioteca.'},{status:503}); }
}
