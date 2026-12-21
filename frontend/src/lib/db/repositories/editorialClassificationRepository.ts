import { scopedTransaction } from '@/lib/db';
import type { AuthUser } from '@/lib/auth/types';
import type { EditorialEdit } from '@/lib/library-editorial';

export async function saveEditorialClassification(user: AuthUser, edit: EditorialEdit) {
  if (!user.tenant) return { status: 'forbidden' } as const;
  return scopedTransaction({ tenantId: user.tenant.tenantId, userId: user.id }, async (client) => {
    const owner = await client.query(
      'select user_id from public.platform_owners where user_id = $1 and not requires_manual_review',
      [user.id]
    );
    if (!owner.rowCount) return { status: 'forbidden' } as const;
    const book = await client.query('select id from public.global_books where id = $1', [
      edit.bookId,
    ]);
    if (!book.rowCount) return { status: 'missing' } as const;
    const params = [edit.bookId, edit.regions, edit.country, edit.specialties];
    const result =
      edit.expectedRevision === 0
        ? await client.query<{ revision: number }>(
            `insert into public.global_book_editorial_classifications (book_id,regions,country,specialties)
          values ($1,$2,$3,$4) on conflict (book_id) do nothing returning revision`,
            params
          )
        : await client.query<{ revision: number }>(
            `update public.global_book_editorial_classifications set regions=$2,country=$3,specialties=$4,revision=revision+1,updated_at=now()
          where book_id=$1 and revision=$5 returning revision`,
            [...params, edit.expectedRevision]
          );
    return result.rows[0]
      ? ({ status: 'saved', revision: result.rows[0].revision } as const)
      : ({ status: 'conflict' } as const);
  });
}
