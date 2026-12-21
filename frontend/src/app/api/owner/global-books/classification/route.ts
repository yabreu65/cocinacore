import { type NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/auth/server';
import { isPlatformOwner } from '@/lib/db/repositories/platformOwnerRepository';
import { parseEditorialEdit } from '@/lib/library-editorial';
import { saveEditorialClassification } from '@/lib/db/repositories/editorialClassificationRepository';

export const runtime = 'nodejs';
export async function POST(request: NextRequest) {
  let user;
  try {
    user = await requireUser(request, 'Unauthorized');
  } catch {
    return NextResponse.json({ error: 'Iniciá sesión.' }, { status: 401 });
  }
  try {
    if (!(await isPlatformOwner(user)))
      return NextResponse.json({ error: 'Sin permiso.' }, { status: 403 });
    if (
      request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json' ||
      request.headers.get('sec-fetch-site') === 'cross-site'
    ) {
      return NextResponse.json({ error: 'Solicitud no válida.' }, { status: 400 });
    }
    const body = await request.text();
    if (body.length > 4096)
      return NextResponse.json({ error: 'Clasificación demasiado extensa.' }, { status: 400 });
    let data: unknown;
    try {
      data = JSON.parse(body);
    } catch {
      return NextResponse.json({ error: 'Solicitud no válida.' }, { status: 400 });
    }
    const edit = parseEditorialEdit(data);
    if (!edit)
      return NextResponse.json(
        { error: 'Revisá las regiones, el país y las especialidades.' },
        { status: 400 }
      );
    const result = await saveEditorialClassification(user, edit);
    if (result.status === 'saved') return NextResponse.json({ revision: result.revision });
    if (result.status === 'conflict')
      return NextResponse.json(
        { error: 'La clasificación cambió. Actualizá la página e intentá nuevamente.' },
        { status: 409 }
      );
    if (result.status === 'missing')
      return NextResponse.json({ error: 'El libro ya no está disponible.' }, { status: 404 });
    return NextResponse.json({ error: 'Sin permiso.' }, { status: 403 });
  } catch {
    return NextResponse.json({ error: 'No se pudo guardar la clasificación.' }, { status: 500 });
  }
}
