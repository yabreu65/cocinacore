import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/auth/server';
import { getSelectedEmbeddingModel } from '@/lib/ai/embedding-config';
import { listSearchableBooks } from '@/lib/db/repositories/bookChunkRepository';

export async function GET(request:NextRequest) {
  let user;
  try { user = await requireUser(request); } catch { return NextResponse.json({error:'Unauthorized'},{status:401}); }
  if (!user?.tenant) return NextResponse.json({error:'Unauthorized'},{status:401});
  const explicit = process.env.EMBEDDING_PROVIDER !== undefined;
  const model = explicit ? getSelectedEmbeddingModel() : null;
  if (explicit && !model) return NextResponse.json({error:'Biblioteca temporalmente no disponible.'},{status:503});
  try {
    const books = await listSearchableBooks({tenantId:user.tenant.tenantId,userId:user.id},model ?? undefined);
    return NextResponse.json({books:books.map(({id,title,library})=>({id,title,library}))},{headers:{'Cache-Control':'private, no-store'}});
  } catch { return NextResponse.json({error:'No se pudo cargar la biblioteca.'},{status:503}); }
}
