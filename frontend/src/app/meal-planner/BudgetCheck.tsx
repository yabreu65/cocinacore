'use client';

import type { PlanningHorizon } from '@/lib/meal-planner/planning-horizon';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { safeFetch } from '@/lib/api';
import type { MealPlanBudgetAssessment } from '@/lib/meal-planner/budget-planning';

export default function BudgetCheck({
  mealPlanId,
  horizon,
  disabled,
}: {
  mealPlanId: string;
  horizon: PlanningHorizon;
  disabled: boolean;
}) {
  const [assessment, setAssessment] = useState<MealPlanBudgetAssessment | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  async function check() {
    if (disabled || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setAssessment(null);
    try {
      const params = new URLSearchParams({ mealPlanId, horizon: String(horizon) });
      const result = await safeFetch<MealPlanBudgetAssessment>(
        `/api/meal-plan/budget-check?${params}`,
        { credentials: 'same-origin', cache: 'no-store' }
      );
      if (!result.ok) throw new Error(result.error);
      setAssessment(result.data);
    } catch {
      setError('No se pudo evaluar el presupuesto. Intentá nuevamente.');
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  return (
    <div className="mt-3 grid gap-2 rounded-xl border border-bistro-border p-3">
      <h3 className="font-semibold">Presupuesto de las próximas compras</h3>
      <p className="text-sm text-bistro-text-secondary">
        Compara los faltantes del horizonte elegido con el saldo de los períodos configurados si
        realizaras las compras ahora. No reserva dinero ni registra compras.
      </p>
      <button
        type="button"
        disabled={disabled || busy}
        onClick={() => void check()}
        className="min-h-11 rounded-xl border border-bistro-border px-3 font-semibold text-bistro-action-primary disabled:opacity-60"
      >
        {busy
          ? 'Evaluando…'
          : assessment
            ? 'Actualizar evaluación económica'
            : 'Evaluar presupuesto del menú'}
      </button>
      {error && (
        <p role="alert" className="text-sm text-bistro-danger">
          {error}
        </p>
      )}
      {assessment?.status === 'not_configured' && (
        <p className="text-sm">
          Todavía no hay un límite familiar.{' '}
          <Link href="/shopping-list" className="font-semibold underline">
            Configurar presupuesto en Compras
          </Link>
          .
        </p>
      )}
      {assessment && assessment.status !== 'not_configured' && (
        <div role="status" className="grid gap-2 text-sm">
          <p>
            {assessment.target.incompleteSpend
              ? 'Saldo provisional según gastos conocidos: '
              : 'Saldo de referencia para comprar ahora: '}
            <strong className="break-words">
              {assessment.target.currency} {assessment.target.amount}
            </strong>
          </p>
          {assessment.status === 'unavailable' ? (
            <p>Confirmá agenda, porciones y cobertura del menú para calcular los faltantes.</p>
          ) : (
            <>
              <p>
                Horizonte: {assessment.fromDate} al {assessment.throughDate} (
                {assessment.horizonDays} días).
              </p>
              <p className="break-words">
                {assessment.cost?.status === 'partial' ? 'Subtotal conocido de faltantes: ' : 'Costo estimado de faltantes: '}
                <strong>
                  {assessment.cost?.amount == null
                    ? 'No disponible'
                    : `${assessment.target.currency} ${assessment.cost.amount}`}
                </strong>
              </p>
              <p className="font-semibold">
                {assessment.status === 'over'
                  ? 'Los precios conocidos superan el saldo registrado.'
                  : assessment.status === 'within'
                    ? 'Dentro del saldo registrado según los precios disponibles.'
                    : 'No se puede confirmar que el menú se ajuste al presupuesto.'}
              </p>
              {assessment.cost && (
                <p>
                  {assessment.cost.knownCount} de {assessment.cost.totalCount} faltantes con precio
                  y cantidad calculables.
                </p>
              )}
            </>
          )}
          {assessment.target.incompleteSpend && (
            <p>
              El saldo puede estar incompleto: hay gastos sin precio, otras monedas o exceso previo.
            </p>
          )}
          <p className="text-bistro-text-secondary">
            Estimación con precios de despensa o compras anteriores, no precios vigentes
            garantizados. No incluye otros gastos futuros.
          </p>
        </div>
      )}
    </div>
  );
}
