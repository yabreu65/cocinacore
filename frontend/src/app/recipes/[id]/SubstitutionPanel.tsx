'use client';
import { useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  LoaderCircle,
  PackageCheck,
  ShoppingBasket,
  X,
} from 'lucide-react';
import { safeFetch } from '@/lib/api';
import type { Ingredient, RecipeVersion } from '../recipe-ui';
import type { Stock, SubstitutionProposal } from '@/lib/recipes/substitution';

type Suggestion = { proposal: SubstitutionProposal; stock: Stock; token: string };
export function SubstitutionPanel({
  recipeId,
  version,
  index,
  disabled,
  onApply,
  onClose,
}: {
  recipeId: string;
  version: RecipeVersion;
  index: number;
  disabled: boolean;
  onApply: (body: unknown) => Promise<boolean>;
  onClose: () => void;
}) {
  const original: Ingredient | undefined = version.ingredients[index];
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [working, setWorking] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const [showSteps, setShowSteps] = useState(false);
  if (!original) return null;
  const ask = async () => {
    if (busy.current) return;
    busy.current = true;
    setWorking(true);
    setError('');
    setSuggestion(null);
    setReviewed(false);
    setShowSteps(false);
    try {
      const response = await safeFetch<Suggestion>(
        '/api/recipes/' + encodeURIComponent(recipeId) + '/substitution',
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'suggest', versionId: version.id, index }),
        }
      );
      if (!response.ok) {
        setError(response.error);
        return;
      }
      setSuggestion(response.data);
    } catch {
      setError('No se pudo buscar una alternativa. Intenta nuevamente.');
    } finally {
      busy.current = false;
      setWorking(false);
    }
  };
  const apply = async () => {
    if (busy.current || !suggestion || !reviewed || !showSteps) return;
    busy.current = true;
    setWorking(true);
    try {
      if (
        await onApply({
          action: 'apply',
          versionId: version.id,
          index,
          proposal: suggestion.proposal,
          token: suggestion.token,
          reviewed: true,
        })
      )
        onClose();
    } finally {
      busy.current = false;
      setWorking(false);
    }
  };
  return (
    <section
      aria-label="Sustituir ingrediente"
      className="my-2 grid gap-3 rounded-2xl border border-bistro-border bg-bistro-page p-3 text-bistro-text-primary"
    >
      <div className="flex items-start gap-2">
        <ArrowLeftRight
          className="mt-1 size-5 shrink-0 text-bistro-action-primary"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-wide text-bistro-action-primary">
            Alternativas de CocinaCore
          </p>
          <h3 className="mt-1 break-words text-base font-bold">Cambiar {original.name}</h3>
          <p className="text-xs text-bistro-text-secondary">
            Receta original · {version.servings} porciones ·{' '}
            {[original.quantity, original.unit].filter(Boolean).join(' ') || 'Cantidad por revisar'}
          </p>
        </div>
        <button
          type="button"
          aria-label="Cerrar alternativas"
          disabled={working || disabled}
          onClick={onClose}
          className="grid size-11 shrink-0 place-items-center rounded-lg border border-bistro-border bg-white"
        >
          <X size={18} />
        </button>
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-xl border border-bistro-border bg-white p-3 text-sm text-bistro-danger"
        >
          {error}
        </p>
      )}
      {working && !suggestion && (
        <p role="status" className="flex items-center gap-2 py-3 text-sm">
          <LoaderCircle className="size-5 animate-spin text-bistro-action-primary" />
          Buscando una alternativa para tu receta…
        </p>
      )}
      {!suggestion && !working && (
        <>
          <p className="text-sm text-bistro-text-secondary">
            Buscaremos una alternativa según la preparación, tu despensa y tu perfil culinario.
          </p>
          <button
            type="button"
            onClick={() => void ask()}
            disabled={disabled}
            className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-bistro-action-primary px-3 py-2 font-bold text-white disabled:opacity-50"
          >
            Buscar alternativa
          </button>
        </>
      )}
      {suggestion && (
        <>
          <div className="grid gap-2 rounded-xl border border-bistro-border bg-white p-3">
            <p className="text-xs font-semibold text-bistro-text-secondary">
              En lugar de {original.name}
            </p>
            <h4 className="break-words text-lg font-bold">{suggestion.proposal.name}</h4>
            <p className="text-lg font-semibold text-bistro-action-primary">
              {suggestion.proposal.quantity} {suggestion.proposal.unit}
            </p>
            <div className="flex items-start gap-2 rounded-lg bg-bistro-surface-warm p-2 text-sm">
              {suggestion.stock.status === 'enough' ? (
                <PackageCheck className="size-5 shrink-0 text-bistro-action-primary" />
              ) : (
                <ShoppingBasket className="size-5 shrink-0" />
              )}
              <div>
                <strong>
                  {
                    {
                      enough: 'Cantidad suficiente registrada',
                      insufficient: 'Falta cantidad en tu despensa',
                      unknown: 'Cantidad por comprobar',
                      absent: 'No figura en tu despensa',
                    }[suggestion.stock.status]
                  }
                </strong>
                {suggestion.stock.quantity !== null && (
                  <p>
                    Registrado: {suggestion.stock.quantity} {suggestion.stock.unit}
                  </p>
                )}
              </div>
            </div>
            <p className="text-sm leading-relaxed">{suggestion.proposal.reason}</p>
            <p className="text-xs text-bistro-text-secondary">
              Revisa etiquetas, alérgenos y conservación. Las existencias son una referencia del
              momento de la consulta.
            </p>
          </div>
          <button
            type="button"
            aria-expanded={showSteps}
            disabled={working}
            onClick={() => {
              setShowSteps((v) => !v);
              setReviewed(false);
            }}
            className="flex min-h-12 items-center justify-between rounded-xl border border-bistro-border bg-white p-3 text-sm font-bold"
          >
            Revisar cómo queda la receta{' '}
            <ChevronDown size={18} className={showSteps ? 'rotate-180' : ''} />
          </button>
          {showSteps && (
            <div className="grid gap-3 rounded-xl border border-bistro-border bg-white p-3">
              <h4 className="font-bold">{suggestion.proposal.title}</h4>
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                {suggestion.proposal.instructions}
              </p>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5 size-5 shrink-0 accent-bistro-action-primary"
                  checked={reviewed}
                  onChange={(e) => setReviewed(e.target.checked)}
                />
                <span>Revisé la cantidad, los ingredientes y los pasos adaptados.</span>
              </label>
            </div>
          )}
          <button
            type="button"
            onClick={() => void apply()}
            disabled={!reviewed || !showSteps || working || disabled}
            className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-bistro-action-primary p-3 text-sm font-bold text-white disabled:opacity-50"
          >
            <Check size={18} />
            {working ? 'Guardando…' : 'Aplicar sustitución'}
          </button>
          <p className="text-xs text-bistro-text-secondary">
            Se guardará una nueva versión. Tu receta anterior y el inventario no cambian.
          </p>
          <button
            type="button"
            disabled={working || disabled}
            onClick={() => void ask()}
            className="min-h-11 rounded-xl border border-bistro-border bg-white p-2 text-sm font-semibold"
          >
            Buscar otra alternativa
          </button>
        </>
      )}
    </section>
  );
}
