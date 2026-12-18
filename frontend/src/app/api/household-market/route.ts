import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/server';
import { scopedTransaction } from '@/lib/db';
import { lockInventorySourceTenant } from '@/lib/db/inventory-source-lock';
import { listInventoryItemsScoped } from '@/lib/db/repositories/inventoryRepository';
import { normalizeInventoryName } from '@/lib/inventory/normalize-inventory';
import { HOUSEHOLD_MARKET_CATALOG } from '@/lib/inventory/household-market';

const headers = { 'Cache-Control': 'private, no-store' };
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers });
const selectionSchema = z.object({
  items: z.array(z.object({ id: z.string().min(1).max(80), quantity: z.number().int().min(1).max(100) }).strict()).max(HOUSEHOLD_MARKET_CATALOG.length),
  custom: z.object({ name: z.string().trim().min(1).max(200).refine((name) => !/[\u0000-\u001f\u007f]/u.test(name)), quantity: z.number().int().min(1).max(100) }).strict().optional(),
}).strict().refine((selection) => selection.items.length > 0 || !!selection.custom);

async function scope() {
  const user = await requireUser();
  if (!user.tenant) throw new Error('Unauthorized');
  return { tenantId: user.tenant.tenantId, userId: user.id };
}
export async function GET() {
  try {
    const items = await listInventoryItemsScoped(await scope(), 'household');
    return json({ items: items.map((item) => ({ id: item.id, name: item.ingredient_name, quantity: item.quantity, unit: item.unit, revision: item.revision })) });
  } catch (error) {
    if (error instanceof Error && error.message === 'Unauthorized') return json({ error: 'Iniciá sesión.' }, 401);
    return json({ error: 'No se pudo consultar la despensa del hogar.' }, 503);
  }
}
export async function POST(request: Request) {
  try {
    const currentScope = await scope();
    const parsed = selectionSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return json({ error: 'Revisá los artículos y cantidades.' }, 400);
    const selected = parsed.data.items.map((line) => ({
      ...line, product: HOUSEHOLD_MARKET_CATALOG.find((product) => product.id === line.id),
    }));
    if (selected.some((line) => !line.product) || new Set(selected.map((line) => line.id)).size !== selected.length)
      return json({ error: 'Revisá los artículos y cantidades.' }, 400);
    const result = await scopedTransaction(currentScope, async (client) => {
      await lockInventorySourceTenant(client, currentScope.tenantId);
      const existing = await client.query<{ ingredient_name: string }>(
        "select ingredient_name from public.shopping_list_items where tenant_id=$1 and user_id=$2 and status='pending' and item_kind='household'",
        [currentScope.tenantId, currentScope.userId]
      );
      const names = new Set(existing.rows.map((row) => normalizeInventoryName(row.ingredient_name)));
      const added: string[] = [];
      const alreadyListed: string[] = [];
      const lines: { name: string; quantity: number }[] = selected.map((line) => {
        if (!line.product) throw new Error('Invalid product');
        return { name: line.product.name, quantity: line.quantity };
      });
      if (parsed.data.custom) lines.push(parsed.data.custom);
      for (const line of lines) {
        const identity = normalizeInventoryName(line.name);
        if (names.has(identity)) { alreadyListed.push(line.name); continue; }
        await client.query(
          "insert into public.shopping_list_items (tenant_id,user_id,source,ingredient_name,quantity,item_kind) values ($1,$2,'household-market',$3,$4,'household')",
          [currentScope.tenantId, currentScope.userId, line.name, `${line.quantity} unidad`]
        );
        names.add(identity);
        added.push(line.name);
      }
      return { added, alreadyListed };
    });
    return json(result);
  } catch (error) {
    if (error instanceof Error && error.message === 'Unauthorized') return json({ error: 'Iniciá sesión.' }, 401);
    return json({ error: 'No se pudieron agregar los artículos. Intentá nuevamente.' }, 503);
  }
}
