'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { safeFetch } from '@/lib/api';
import { LeftoversBoard } from './LeftoversBoard';
import { priority, type Leftover, type LeftoverDraft } from '@/lib/leftovers/leftover-draft';
import { serializeTodayHandoff } from '@/lib/recipes/today-handoff';

export default function LeftoversPage() {
  const router = useRouter();
  const [items, setItems] = useState<Leftover[] | null>(null);
  const [now, setNow] = useState(0);
  const [error, setError] = useState('');
  const [offset, setOffset] = useState(0);
  const load = useCallback(async () => {
    setError('');
    try {
      const result = await safeFetch<{ items: Leftover[]; now: number }>('/api/leftovers', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!result.ok) throw new Error(result.error);
      setItems(result.data.items);
      setNow(result.data.now);
      setOffset(result.data.now - Date.now());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron cargar tus comidas.');
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now() + offset), 15000);
    return () => clearInterval(timer);
  }, [offset]);
  async function add(draft: LeftoverDraft, id: string) {
    const result = await safeFetch<{ item: Leftover }>('/api/leftovers', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...draft, id }),
    });
    if (!result.ok) throw new Error(result.error);
    setItems((old) => [
      ...(old ?? []).filter((i) => i.id !== result.data.item.id),
      ...(result.data.item.portions > 0 ? [result.data.item] : []),
    ]);
  }
  async function remove(
    id: string,
    reason: 'used' | 'discarded',
    portions: number,
    revision: number,
    actionId: string
  ) {
    const result = await safeFetch<{ item: Leftover }>('/api/leftovers', {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, reason, portions, revision, actionId }),
    });
    if (!result.ok) {
      if (result.status === 409) await load();
      throw new Error(result.error);
    }
    setItems((old) =>
      (old ?? []).flatMap((i) =>
        i.id !== id ? [i] : result.data.item.portions > 0 ? [result.data.item] : []
      )
    );
  }
  function ideas(item: Leftover) {
    if (priority(item, Date.now() + offset) !== 'today') {
      void load();
      return;
    }
    const url = serializeTodayHandoff({
      slot: 'dinner',
      title: 'Aprovechar ' + item.name,
      ingredients: [item.name],
      targetServings: item.portions,
    });
    router.push(url + '&leftoverId=' + encodeURIComponent(item.id));
  }
  if (!items || error)
    return (
      <main className="lo-page">
        <Link href="/recipes/inventory" className="lo-back">
          ← Mi despensa
        </Link>
        <section className="lo-card">
          <h1>Lo que sobró</h1>
          {error ? (
            <>
              <p role="alert">{error}</p>
              <button className="lo-primary" onClick={() => void load()}>
                Volver a intentar
              </button>
            </>
          ) : (
            <p role="status">Cargando tus comidas…</p>
          )}
        </section>
      </main>
    );
  return (
    <LeftoversBoard
      items={items}
      onAdd={add}
      onRemove={remove}
      onIdeas={ideas}
      now={now}
      backHref="/recipes/inventory"
    />
  );
}
