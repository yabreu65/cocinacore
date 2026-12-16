import { createHash } from 'node:crypto';
import { scopedTransaction, type AuthenticatedDbScope } from '@/lib/db';
import { lockInventorySourceTenant } from '@/lib/db/inventory-source-lock';
import type { CreateLeftover, ChangeLeftover } from '@/lib/leftovers/contract';
import type { Leftover } from '@/lib/leftovers/leftover-draft';

type Row = {
  id: string;
  user_id: string;
  name: string;
  initial_portions: number;
  used_portions: number;
  discarded_portions: number;
  prepared_at: Date | string;
  storage: 'fridge' | 'freezer';
  cold_chain_confirmed: boolean;
  revision: number;
  last_action_id: string | null;
};
const view = (row: Row): Leftover => ({
  id: row.id,
  name: row.name,
  portions: row.initial_portions - row.used_portions - row.discarded_portions,
  preparedAt: new Date(row.prepared_at).toISOString(),
  storage: row.storage,
  coldChainConfirmed: row.cold_chain_confirmed,
  revision: row.revision,
});
export class LeftoverConflict extends Error {}
export class LeftoverNotFound extends Error {}
export async function listLeftovers(scope: AuthenticatedDbScope) {
  return scopedTransaction(scope, async (client) => {
    const r = await client.query<Row>(
      'select * from public.household_leftovers where tenant_id=$1 and used_portions+discarded_portions<initial_portions order by prepared_at,id limit 201',
      [scope.tenantId]
    );
    if (r.rows.length > 200)
      throw new LeftoverConflict('Hay demasiadas comidas activas. Revisa las comidas guardadas.');
    return r.rows.map(view);
  });
}
export async function getLeftover(scope: AuthenticatedDbScope, id: string) {
  return scopedTransaction(scope, async (client) => {
    const r = await client.query<Row>(
      'select * from public.household_leftovers where tenant_id=$1 and id=$2 and used_portions+discarded_portions<initial_portions',
      [scope.tenantId, id]
    );
    return r.rows[0] ? view(r.rows[0]) : null;
  });
}
export async function createLeftover(scope: AuthenticatedDbScope, draft: CreateLeftover) {
  return scopedTransaction(
    scope,
    async (client) => {
      await lockInventorySourceTenant(client, scope.tenantId);
      const prior = (
        await client.query<Row>(
          'select * from public.household_leftovers where tenant_id=$1 and id=$2',
          [scope.tenantId, draft.id]
        )
      ).rows[0];
      if (prior) {
        if (
          prior.user_id === scope.userId &&
          prior.name === draft.name &&
          prior.initial_portions === draft.portions &&
          new Date(prior.prepared_at).getTime() === Date.parse(draft.preparedAt) &&
          prior.storage === draft.storage &&
          prior.cold_chain_confirmed === draft.coldChainConfirmed
        )
          return view(prior);
        throw new LeftoverConflict('La comida ya existe con otros datos.');
      }
      const count = await client.query<{ count: string }>(
        'select count(*) from public.household_leftovers where tenant_id=$1 and used_portions+discarded_portions<initial_portions',
        [scope.tenantId]
      );
      if (Number(count.rows[0].count) >= 200)
        throw new LeftoverConflict('Revisa las comidas guardadas antes de agregar más.');
      const result = await client.query<Row>(
        'insert into public.household_leftovers(id,tenant_id,user_id,name,initial_portions,prepared_at,storage,cold_chain_confirmed) values($1,$2,$3,$4,$5,$6,$7,$8) on conflict(id) do nothing returning *',
        [
          draft.id,
          scope.tenantId,
          scope.userId,
          draft.name,
          draft.portions,
          draft.preparedAt,
          draft.storage,
          draft.coldChainConfirmed,
        ]
      );
      if (!result.rows[0]) throw new LeftoverConflict('No se pudo guardar esta comida.');
      return view(result.rows[0]);
    },
    { isolationLevel: 'read committed' }
  );
}
export async function changeLeftover(scope: AuthenticatedDbScope, change: ChangeLeftover) {
  return scopedTransaction(
    scope,
    async (client) => {
      const digest = createHash('sha256').update(JSON.stringify(change)).digest('hex').slice(0, 32);
      const actionKey = digest.replace(
        /^(........)(....)(....)(....)(............)$/,
        '$1-$2-$3-$4-$5'
      );
      const current = (
        await client.query<Row>(
          'select * from public.household_leftovers where tenant_id=$1 and id=$2 for update',
          [scope.tenantId, change.id]
        )
      ).rows[0];
      if (!current) throw new LeftoverNotFound();
      // A repeated request never changes the quantities twice. Revision conflicts
      // force a fresh view, even if an older operation already succeeded.
      if (current.last_action_id === actionKey && current.revision === change.revision + 1)
        return view(current);
      const remaining =
        current.initial_portions - current.used_portions - current.discarded_portions;
      if (current.revision !== change.revision || change.portions > remaining)
        throw new LeftoverConflict('Las porciones cambiaron. Vuelve a revisar esta comida.');
      const used = change.reason === 'used' ? change.portions : 0,
        discarded = change.reason === 'discarded' ? change.portions : 0;
      const result = await client.query<Row>(
        'update public.household_leftovers set used_portions=used_portions+$3, discarded_portions=discarded_portions+$4, revision=revision+1, last_action_id=$5, updated_at=now() where tenant_id=$1 and id=$2 returning *',
        [scope.tenantId, change.id, used, discarded, actionKey]
      );
      return view(result.rows[0]);
    },
    { isolationLevel: 'read committed' }
  );
}
