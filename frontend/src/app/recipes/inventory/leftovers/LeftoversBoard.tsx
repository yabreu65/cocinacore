'use client';

import { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Clock3,
  CookingPot,
  Plus,
  Refrigerator,
  Snowflake,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  priority,
  validateDraft,
  localDateTime,
  type Leftover,
  type LeftoverDraft,
  type Storage,
} from '@/lib/leftovers/leftover-draft';
import './leftovers.css';

type Props = {
  items: Leftover[];
  onAdd: (draft: LeftoverDraft, id: string) => Promise<void>;
  onRemove: (
    id: string,
    reason: 'used' | 'discarded',
    portions: number,
    revision: number,
    actionId: string
  ) => Promise<void>;
  onIdeas: (item: Leftover) => void;
  now: number;
  backHref: string;
  preview?: boolean;
};
const blank = (): LeftoverDraft => ({
  name: '',
  portions: 1,
  preparedAt: '',
  storage: 'fridge',
  coldChainConfirmed: false,
});
const label = { today: 'Priorizar hoy', frozen: 'En el freezer', review: 'Revisar conservación' };
const rank = { today: 0, review: 1, frozen: 2 };
export function LeftoversBoard({
  items,
  onAdd,
  onRemove,
  onIdeas,
  now,
  backHref,
  preview = false,
}: Props) {
  const [draft, setDraft] = useState<LeftoverDraft | null>(null);
  const [selected, setSelected] = useState<Leftover | null>(null);
  const [action, setAction] = useState<'used' | 'discarded' | null>(null);
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState(1);
  const operation = useRef('');
  const locked = useRef(false);
  const [error, setError] = useState('');
  const sorted = [...items].sort(
    (a, b) =>
      rank[priority(a, now)] - rank[priority(b, now)] ||
      Date.parse(a.preparedAt) - Date.parse(b.preparedAt)
  );
  const today = items.filter((i) => priority(i, now) === 'today').length;
  const total = items.reduce((sum, i) => sum + i.portions, 0);
  const update = (fields: Partial<LeftoverDraft>) =>
    setDraft((old) => (old ? { ...old, ...fields } : old));
  const close = () => {
    setDraft(null);
    setSelected(null);
    setAction(null);
    setError('');
  };
  async function save() {
    if (!draft || locked.current) return;
    const issue = validateDraft(draft, now);
    if (issue) {
      setError(issue);
      return;
    }
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      await onAdd(
        {
          ...draft,
          name: draft.name.trim(),
          preparedAt: new Date(draft.preparedAt).toISOString(),
        },
        operation.current
      );
      close();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'No se pudo guardar. Revisa los datos e intenta otra vez.'
      );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  async function remove() {
    if (!selected || !action || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      await onRemove(selected.id, action, amount, selected.revision ?? 0, operation.current);
      close();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'No se pudo actualizar la comida. Intenta nuevamente.'
      );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  return (
    <main className="lo-page">
      <a className="lo-back" href={backHref}>
        <ArrowLeft size={18} /> Mi despensa
      </a>
      {preview && <p className="lo-preview">Vista de prueba · datos de ejemplo</p>}
      <header className="lo-hero">
        <span className="lo-kicker">TU COCINA · APROVECHAMIENTO</span>
        <div className="lo-hero-row">
          <div>
            <h1>Lo que sobró</h1>
            <p>Otra comida empieza aquí.</p>
          </div>
          <CookingPot size={44} strokeWidth={1.4} />
        </div>
      </header>
      {error && (
        <p role="alert" className="lo-error">
          {error}
        </p>
      )}
      {draft ? (
        <section className="lo-card lo-form" aria-label="Guardar sobras">
          <button className="lo-back" onClick={close} disabled={busy}>
            <ArrowLeft size={18} /> Volver a mis comidas
          </button>
          <h2>¿Qué sobró?</h2>
          <label>
            Nombre de la comida
            <input
              autoComplete="off"
              placeholder="Ej. pollo al horno"
              value={draft.name}
              maxLength={100}
              onChange={(e) => update({ name: e.target.value })}
            />
          </label>
          <div>
            <span className="lo-label">¿Cuántas porciones quedaron?</span>
            <div className="lo-counter">
              <button
                aria-label="Quitar porción"
                disabled={draft.portions <= 1 || busy}
                onClick={() => update({ portions: draft.portions - 1 })}
              >
                −
              </button>
              <strong aria-live="polite">
                {draft.portions} {draft.portions === 1 ? 'porción' : 'porciones'}
              </strong>
              <button
                aria-label="Añadir porción"
                disabled={draft.portions >= 50 || busy}
                onClick={() => update({ portions: draft.portions + 1 })}
              >
                +
              </button>
            </div>
          </div>
          <div>
            <span className="lo-label">¿Dónde la guardaste?</span>
            <div className="lo-two">
              {(
                [
                  { id: 'fridge', name: 'Heladera', Icon: Refrigerator },
                  { id: 'freezer', name: 'Freezer', Icon: Snowflake },
                ] as const
              ).map(({ id, name, Icon }) => (
                <button
                  key={id}
                  aria-pressed={draft.storage === id}
                  className="lo-choice"
                  onClick={() => update({ storage: id as Storage })}
                >
                  <Icon size={24} />
                  {name}
                  {draft.storage === id && <Check size={16} />}
                </button>
              ))}
            </div>
          </div>
          <label>
            ¿Cuándo la preparaste?
            <input
              type="datetime-local"
              value={draft.preparedAt}
              max={localDateTime(new Date(now))}
              onChange={(e) => update({ preparedAt: e.target.value })}
            />
          </label>
          <label className="lo-check">
            <input
              type="checkbox"
              checked={draft.coldChainConfirmed}
              onChange={(e) => update({ coldChainConfirmed: e.target.checked })}
            />
            <span>
              La enfrié y guardé pronto y se mantuvo a temperatura adecuada.
              <small>
                En frío dentro de 2 h (1 h si hacía más de 32 °C); heladera a 4 °C o menos o freezer
                a −18 °C. Si no estás seguro, déjalo sin marcar.
              </small>
            </span>
          </label>
          <button className="lo-primary" onClick={() => void save()} disabled={busy}>
            <Check size={19} /> {busy ? 'Guardando…' : 'Guardar comida'}
          </button>
        </section>
      ) : selected ? (
        <section className="lo-card" aria-label="Detalle de comida">
          <button className="lo-back" onClick={close} disabled={busy}>
            <ArrowLeft size={18} /> Volver a mis comidas
          </button>
          <h2>{selected.name}</h2>
          <p>
            {selected.portions} {selected.portions === 1 ? 'porción' : 'porciones'} ·{' '}
            {selected.storage === 'fridge' ? 'Heladera' : 'Freezer'}
          </p>
          <p className={'lo-status lo-' + priority(selected, now)}>
            {label[priority(selected, now)]}
          </p>
          {priority(selected, now) === 'today' ? (
            <>
              <p className="lo-muted">
                Comprueba las condiciones reales de conservación y los ingredientes antes de
                reutilizarla. La fecha no garantiza que sea segura.
              </p>
              <button className="lo-primary" onClick={() => onIdeas(selected)}>
                <Sparkles size={20} /> Buscar una nueva receta <ArrowRight size={18} />
              </button>
            </>
          ) : (
            <p className="lo-warning">
              {priority(selected, now) === 'frozen'
                ? 'Revisa el tiempo de congelación y descongela de forma segura antes de aprovecharla.'
                : 'No hay datos suficientes para recomendar su consumo. Si la conservación fue inadecuada o tienes dudas, descártala.'}
            </p>
          )}
          {action ? (
            <div className="lo-confirm">
              <strong>
                {action === 'used'
                  ? '¿Cuántas porciones aprovechaste?'
                  : '¿Cuántas porciones descartaste?'}
              </strong>
              <div className="lo-counter">
                <button
                  aria-label="Quitar porción registrada"
                  disabled={busy || amount <= 1}
                  onClick={() => setAmount((a) => a - 1)}
                >
                  −
                </button>
                <strong>
                  {amount} de {selected.portions}
                </strong>
                <button
                  aria-label="Añadir porción registrada"
                  disabled={busy || amount >= selected.portions}
                  onClick={() => setAmount((a) => a + 1)}
                >
                  +
                </button>
              </div>
              <p className="lo-muted">
                Las demás porciones seguirán guardadas. No se modifica el inventario de ingredientes
                ni los gastos.
              </p>
              <div className="lo-two">
                <button className="lo-secondary" disabled={busy} onClick={() => setAction(null)}>
                  Cancelar
                </button>
                <button className="lo-primary" disabled={busy} onClick={() => void remove()}>
                  Confirmar
                </button>
              </div>
            </div>
          ) : (
            <div className="lo-two">
              <button
                className="lo-secondary"
                onClick={() => {
                  operation.current = crypto.randomUUID();
                  setAmount(selected.portions);
                  setAction('used');
                }}
              >
                <Check size={17} /> Ya la usé
              </button>
              <button
                className="lo-secondary"
                onClick={() => {
                  operation.current = crypto.randomUUID();
                  setAmount(selected.portions);
                  setAction('discarded');
                }}
              >
                <Trash2 size={17} /> Descartar
              </button>
            </div>
          )}
        </section>
      ) : (
        <>
          <button
            className="lo-primary lo-add"
            onClick={() => {
              operation.current = crypto.randomUUID();
              setDraft(blank());
            }}
          >
            <Plus size={22} /> Guardar lo que sobró
          </button>
          <section className="lo-metrics" aria-label="Resumen">
            <div>
              <strong>{today}</strong>
              <span>Para priorizar hoy</span>
            </div>
            <div>
              <strong>{total}</strong>
              <span>Porciones guardadas</span>
            </div>
          </section>
          <div className="lo-section-title">
            <h2>Mis comidas guardadas</h2>
            <span>{items.length}</span>
          </div>
          {sorted.length === 0 ? (
            <section className="lo-card lo-empty">
              <CookingPot size={40} />
              <h2>Todo aprovechado</h2>
              <p>Cuando sobre comida, guárdala aquí para encontrarla fácilmente.</p>
            </section>
          ) : (
            <section aria-label="Comidas guardadas" className="lo-list">
              {sorted.map((item) => {
                const p = priority(item, now);
                return (
                  <article key={item.id} className="lo-card lo-item">
                    <div className="lo-item-row">
                      <span className="lo-food-icon">
                        {item.storage === 'freezer' ? (
                          <Snowflake size={24} />
                        ) : (
                          <CookingPot size={24} />
                        )}
                      </span>
                      <div className="lo-item-text">
                        <h3>{item.name}</h3>
                        <p>
                          {item.portions} {item.portions === 1 ? 'porción' : 'porciones'} ·{' '}
                          {item.storage === 'freezer' ? 'Freezer' : 'Heladera'}
                        </p>
                      </div>
                      <span className={'lo-status lo-' + p}>{label[p]}</span>
                    </div>
                    <button className="lo-secondary lo-detail" onClick={() => setSelected(item)}>
                      {p === 'today' ? 'Aprovechar comida' : 'Ver comida'}
                      <ChevronRight size={19} />
                    </button>
                  </article>
                );
              })}
            </section>
          )}
          <details className="lo-safety">
            <summary>
              <Clock3 size={17} /> Cómo conservar las sobras
            </summary>
            <p>
              Esta lista prioriza de forma conservadora las comidas refrigeradas de menos de 24
              horas con conservación declarada. No certifica inocuidad. Refrigera cuanto antes,
              especialmente arroz y pasta. Revisa fechas, temperaturas y alérgenos. Al recalentar
              sobras, alcanza 74 °C en el centro.{' '}
              <a
                href="https://www.argentina.gob.ar/senasa/alimentos/articulos/como-guardar-los-alimentos-en-la-heladera"
                target="_blank"
                rel="noreferrer"
              >
                Consejos de SENASA
              </a>
              .
            </p>
          </details>
        </>
      )}
    </main>
  );
}
