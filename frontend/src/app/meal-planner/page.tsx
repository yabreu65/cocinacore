'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Plus, Minus, Sunrise, Sun, Moon, CalendarDays } from 'lucide-react';
import { safeFetch } from '@/lib/api';
import {
  rehydrateMealPlanner,
  shouldApplyMealPlannerRehydration,
  shouldApplyMealPlannerSuggestions,
  type MealPlanPublicResponse,
} from '@/lib/meal-planner/rehydration';
import type { StructuredMealPlan, StructuredMealType } from '@/lib/meal-planner/structured-plan';
import type { AdaptivePlanProposal } from '@/lib/meal-planner/adaptive-planning';
import { mapMealPlanLoadError } from '@/lib/meal-planner/meal-plan-load-error';
import { normalizeInventoryName } from '@/lib/inventory/normalize-inventory';
import { normalizeExplicitUnit } from '@/lib/inventory/quantity-normalization';
import {
  mealConsumptionKey,
  type MealConsumptionPayload,
  type MealConsumptionRecord,
} from '@/lib/meal-planner/consumption';
import { shouldApplyConsumptionResponse, withConsumptionRecord } from './consumptionState';
import LoadErrorNotice from './load-error-notice';
import MealPreparationAction from './MealPreparationAction';
import ScheduleConfirmation from './ScheduleConfirmation';
import QuantityReview, { isQuantityReviewCurrent } from './QuantityReview';
import { WeeklyOverview } from './WeeklyOverview';
import { MealExchange } from './MealExchange';
import { swapPlannedMeals, plannedCalendarDate, weeklyGroups } from '@/lib/meal-planner/weekly-view';
import type { CulinaryProfileApiData } from '@/lib/profile/culinary-profile-contract';

type ShoppingSuggestion = {
  normalizedName: string;
  ingredientName: string;
  requiredQuantity: number | null;
  availableQuantity: number | null;
  quantityToBuy: number | null;
  unit: string;
  status: 'buy' | 'review';
  usedInRecipes: string[];
  estimatedCost: number | null;
  alreadyPresent: boolean;
  shoppingStatus: 'pending' | 'purchased' | null;
  transferCompleted: boolean;
  existingShoppingSources: string[];
};

type ConfirmationItem = {
  ingredient_name: string;
  status: 'pending' | 'purchased';
};

const mealTypeLabels: Record<StructuredMealType, string> = {
  breakfast: 'Desayuno',
  lunch: 'Almuerzo',
  dinner: 'Cena',
};

export default function MealPlannerPage() {
  const [peopleCount, setPeopleCount] = useState(4);
  const [selectedDay,setSelectedDay]=useState(1);
  const [selectedWeek,setSelectedWeek]=useState(0);
  const [householdDefault, setHouseholdDefault] = useState(false);
  const [isSwapping, setIsSwapping] = useState(false);
  const [swapError, setSwapError] = useState<string | null>(null);
  const [swapMessage, setSwapMessage] = useState<string | null>(null);
  const [swapNeedsReload, setSwapNeedsReload] = useState(false);
  const swapLock = useRef(false);
  const swapReloadRef = useRef(false);
  const [planPeopleCount, setPlanPeopleCount] = useState(4);
  const [period, setPeriod] = useState<'week' | 'fortnight' | 'month'>('week');
  const [baseCuisine, setBaseCuisine] = useState('');
  const [restrictions, setRestrictions] = useState('');
  // Snapshot from the saved plan, not the currently editable form field.
  const [planHardRestrictions, setPlanHardRestrictions] = useState<string[]>([]);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadRequestVersion, setLoadRequestVersion] = useState(0);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [plan, setPlan] = useState<StructuredMealPlan | null>(null);
  const [activePlanId, setActivePlanId] = useState<string | null>(null);
  const [adaptiveProposal, setAdaptiveProposal] = useState<AdaptivePlanProposal | null>(null);
  const [adaptiveExpectedUpdatedAt, setAdaptiveExpectedUpdatedAt] = useState<string | null>(null);
  const [adaptiveSourceFingerprint, setAdaptiveSourceFingerprint] = useState<string | null>(null);
  const [isLoadingAdaptive, setIsLoadingAdaptive] = useState(false);
  const [isConfirmingAdaptive, setIsConfirmingAdaptive] = useState(false);
  const [adaptiveMessage, setAdaptiveMessage] = useState<string | null>(null);
  const [adaptiveError, setAdaptiveError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<ShoppingSuggestion[]>([]);
  const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set());
  const [isLoadingSuggestions, setIsLoadingSuggestions] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [shoppingMessage, setShoppingMessage] = useState<string | null>(null);
  const [shoppingError, setShoppingError] = useState<string | null>(null);
  const [shoppingHorizon, setShoppingHorizon] = useState<7 | 14>(7);
  const shoppingHorizonRef = useRef<7 | 14>(7);
  const [shoppingStatus, setShoppingStatus] = useState<'ready' | 'unknown'>('ready');
  const [shoppingReason, setShoppingReason] = useState<string | null>(null);
  const [shoppingExpectedUpdatedAt, setShoppingExpectedUpdatedAt] = useState<string | null>(null);
  const [shoppingFingerprint, setShoppingFingerprint] = useState<string | null>(null);
  const [consumptions, setConsumptions] = useState<MealConsumptionPayload>({});
  const [isLoadingConsumptions, setIsLoadingConsumptions] = useState(false);
  const [consumingMealKeys, setConsumingMealKeys] = useState<Set<string>>(new Set());
  const [consumptionMessage, setConsumptionMessage] = useState<string | null>(null);
  const [consumptionError, setConsumptionError] = useState<string | null>(null);
  const planRef = useRef(plan);
  const generationStartedRef = useRef(false);
  const generationInFlightRef = useRef(false);
  const activePlanIdRef = useRef<string | null>(null);
  const suggestionRequestVersionRef = useRef(0);
  const consumptionRequestVersionRef = useRef(0);
  const adaptiveRequestVersionRef = useRef(0);
  const componentActiveRef = useRef(true);
  const userEditedRef = useRef(false);
  const toBuy = suggestions.filter((item) => item.status === 'buy' && !item.alreadyPresent);
  const toReview = suggestions.filter((item) => item.status === 'review' && !item.alreadyPresent);
  const alreadyListed = suggestions.filter((item) => item.alreadyPresent).length;

  const setCurrentPlan = (next: StructuredMealPlan | null) => {
    planRef.current = next;
    setPlan(next);
  };

  const loadSuggestions = useCallback(
    async (
      mealPlanId: string,
      preserveMessage = false,
      horizonDays: 7 | 14 = shoppingHorizonRef.current
    ) => {
      const requestVersion = ++suggestionRequestVersionRef.current;
      setIsLoadingSuggestions(true);
      setShoppingError(null);
      if (!preserveMessage) setShoppingMessage(null);
      try {
        const result = await safeFetch<{
          items: ShoppingSuggestion[];
          status: 'ready' | 'unknown';
          reason?: string;
          expectedUpdatedAt: string;
          sourceFingerprint: string;
        }>(
          `/api/meal-plan/shopping-suggestions?mealPlanId=${encodeURIComponent(mealPlanId)}&horizon=${horizonDays}`,
          { credentials: 'same-origin' }
        );
        if (!result.ok) throw new Error(result.error ?? 'No se pudieron cargar los faltantes.');
        if (
          !shouldApplyMealPlannerSuggestions({
            componentActive: componentActiveRef.current,
            requestVersion,
            latestRequestVersion: suggestionRequestVersionRef.current,
            activePlanId: activePlanIdRef.current,
            mealPlanId,
          })
        )
          return;
        setShoppingStatus(result.data.status);
        setShoppingReason(result.data.reason ?? null);
        setShoppingExpectedUpdatedAt(result.data.expectedUpdatedAt);
        setShoppingFingerprint(result.data.sourceFingerprint);
        setSuggestions(result.data.items);
        setSelectedItems(
          new Set(
            result.data.items
              .filter((item) => item.status === 'buy' && !item.alreadyPresent)
              .map((item) => item.normalizedName)
          )
        );
      } catch (error) {
        if (
          componentActiveRef.current &&
          suggestionRequestVersionRef.current === requestVersion &&
          activePlanIdRef.current === mealPlanId
        ) {
          setShoppingError(
            error instanceof Error ? error.message : 'No se pudieron cargar los faltantes.'
          );
          setShoppingStatus('unknown');
          setShoppingReason(null);
          setShoppingExpectedUpdatedAt(null);
          setShoppingFingerprint(null);
          setSuggestions([]);
          setSelectedItems(new Set());
        }
      } finally {
        if (componentActiveRef.current && suggestionRequestVersionRef.current === requestVersion) {
          setIsLoadingSuggestions(false);
        }
      }
    },
    []
  );

  const loadConsumptions = useCallback(async (mealPlanId: string) => {
    const requestVersion = ++consumptionRequestVersionRef.current;
    setIsLoadingConsumptions(true);
    setConsumptionError(null);
    try {
      const result = await safeFetch<{ consumptions: MealConsumptionPayload }>(
        `/api/meal-plan/consumption?mealPlanId=${encodeURIComponent(mealPlanId)}`,
        { credentials: 'same-origin' }
      );
      if (!result.ok) throw new Error(result.error ?? 'No se pudo cargar el estado de comidas.');
      if (
        !shouldApplyConsumptionResponse({
          componentActive: componentActiveRef.current,
          requestVersion,
          latestRequestVersion: consumptionRequestVersionRef.current,
          activePlanId: activePlanIdRef.current,
          mealPlanId,
        })
      )
        return;
      setConsumptions(result.data.consumptions);
    } catch (error) {
      if (
        componentActiveRef.current &&
        consumptionRequestVersionRef.current === requestVersion &&
        activePlanIdRef.current === mealPlanId
      ) {
        setConsumptionError(
          error instanceof Error ? error.message : 'No se pudo cargar el estado de comidas.'
        );
      }
    } finally {
      if (componentActiveRef.current && consumptionRequestVersionRef.current === requestVersion) {
        setIsLoadingConsumptions(false);
      }
    }
  }, []);

  const onRequestAdaptiveProposal = async () => {
    if (!activePlanId || isLoadingAdaptive || isConfirmingAdaptive || swapLock.current || swapReloadRef.current) return;
    const mealPlanId = activePlanId;
    const requestVersion = ++adaptiveRequestVersionRef.current;
    setIsLoadingAdaptive(true);
    setAdaptiveError(null);
    setAdaptiveMessage(null);
    try {
      const result = await safeFetch<{
        expectedUpdatedAt: string;
        sourceFingerprint: string;
        proposal: AdaptivePlanProposal;
      }>('/api/meal-plan/adaptive-proposal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ mealPlanId: activePlanId }),
      });
      if (!result.ok) throw new Error(result.error ?? 'No se pudo preparar la propuesta.');
      if (
        !componentActiveRef.current ||
        activePlanIdRef.current !== mealPlanId ||
        adaptiveRequestVersionRef.current !== requestVersion
      )
        return;
      setAdaptiveProposal(result.data.proposal);
      setAdaptiveExpectedUpdatedAt(result.data.expectedUpdatedAt);
      setAdaptiveSourceFingerprint(result.data.sourceFingerprint);
    } catch (error) {
      if (
        componentActiveRef.current &&
        activePlanIdRef.current === mealPlanId &&
        adaptiveRequestVersionRef.current === requestVersion
      ) {
        setAdaptiveError(
          error instanceof Error ? error.message : 'No se pudo preparar la propuesta.'
        );
      }
    } finally {
      if (componentActiveRef.current && adaptiveRequestVersionRef.current === requestVersion) {
        setIsLoadingAdaptive(false);
      }
    }
  };

  const onConfirmAdaptiveProposal = async () => {
    if (
      !activePlanId ||
      !adaptiveProposal ||
      !adaptiveExpectedUpdatedAt ||
      !adaptiveSourceFingerprint ||
      swapLock.current || swapReloadRef.current ||
      isConfirmingAdaptive ||
      isLoadingAdaptive
    )
      return;
    if (isLoadingConsumptions || consumingMealKeys.size > 0) {
      setAdaptiveError('Esperá a que termine el registro de la comida antes de confirmar.');
      return;
    }
    const mealPlanId = activePlanId;
    const requestVersion = ++adaptiveRequestVersionRef.current;
    setIsConfirmingAdaptive(true);
    setAdaptiveError(null);
    setAdaptiveMessage(null);
    try {
      const result = await safeFetch<{ plan: StructuredMealPlan }>(
        '/api/meal-plan/adaptive-proposal/confirm',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            mealPlanId: activePlanId,
            expectedUpdatedAt: adaptiveExpectedUpdatedAt,
            sourceFingerprint: adaptiveSourceFingerprint,
            proposedPlan: adaptiveProposal.plan,
          }),
        }
      );
      if (!result.ok) throw new Error(result.error ?? 'La propuesta quedó desactualizada.');
      if (
        !componentActiveRef.current ||
        activePlanIdRef.current !== mealPlanId ||
        adaptiveRequestVersionRef.current !== requestVersion
      )
        return;
      setCurrentPlan(result.data.plan);
      setAdaptiveProposal(null);
      setAdaptiveExpectedUpdatedAt(null);
      setAdaptiveSourceFingerprint(null);
      setAdaptiveMessage(
        'Propuesta confirmada. El menú guardado fue actualizado sin descontar inventario.'
      );
      void loadSuggestions(mealPlanId, true);
    } catch (error) {
      if (
        componentActiveRef.current &&
        activePlanIdRef.current === mealPlanId &&
        adaptiveRequestVersionRef.current === requestVersion
      ) {
        setAdaptiveError(
          error instanceof Error ? error.message : 'No se pudo confirmar la propuesta.'
        );
      }
    } finally {
      if (componentActiveRef.current && adaptiveRequestVersionRef.current === requestVersion) {
        setIsConfirmingAdaptive(false);
      }
    }
  };

  useEffect(() => {
    let active = true;
    componentActiveRef.current = true;
    setIsInitialLoading(true);
    setLoadError(null);

    const loadLatestMealPlan = async () => {
      try {
        const result = await safeFetch<MealPlanPublicResponse>('/api/meal-plan', {
          credentials: 'same-origin',
        });
        if (!result.ok) {
          throw new Error(mapMealPlanLoadError(result.error));
        }
        if (
          !shouldApplyMealPlannerRehydration({
            active,
            generationStarted: generationStartedRef.current,
            userEdited: userEditedRef.current,
          })
        ) {
          return;
        }

        const restored = rehydrateMealPlanner(result.data);
        const restoredPlanId =
          restored.plan && typeof result.data.id === 'string' ? result.data.id : null;
        activePlanIdRef.current = restoredPlanId;
        setActivePlanId(restoredPlanId);
        setHouseholdDefault(false);
        setPeopleCount(restored.peopleCount);
        setPlanPeopleCount(restored.peopleCount);
        setPeriod(restored.period);
        setBaseCuisine(restored.baseCuisine);
        setRestrictions(restored.restrictions);
        setPlanHardRestrictions(result.data.restrictions ?? []);
        setSelectedDay(1);setSelectedWeek(0);
        setCurrentPlan(restored.plan);
        if (restoredPlanId) {
          void loadSuggestions(restoredPlanId);
          void loadConsumptions(restoredPlanId);
        } else if (!restored.plan) {
          // The saved plan always wins. A late optional profile lookup must not overwrite edits.
          void safeFetch<Pick<CulinaryProfileApiData, 'profile'>>('/api/profile', {
            credentials: 'same-origin',
          }).then((response) => {
            if (!response.ok || !active || generationStartedRef.current || userEditedRef.current || planRef.current) return;
            const members = response.data.profile?.householdMembers;
            const total = response.data.profile?.householdCount ?? (Array.isArray(members) ? members.length : 0);
            if (Number.isInteger(total) && total > 0 && total <= 12) {
              setPeopleCount(total);
              setHouseholdDefault(true);
            }
          }).catch(() => { /* Profile is an optional default, not a prerequisite. */ });
        }
      } catch (error) {
        if (active && !generationStartedRef.current) {
          setLoadError(
            error instanceof Error ? error.message : 'No se pudo cargar el menú guardado.'
          );
        }
      } finally {
        if (active) setIsInitialLoading(false);
      }
    };

    void loadLatestMealPlan();
    return () => {
      active = false;
      componentActiveRef.current = false;
      suggestionRequestVersionRef.current += 1;
      consumptionRequestVersionRef.current += 1;
    };
  }, [loadConsumptions, loadSuggestions, loadRequestVersion]);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (generationInFlightRef.current || swapLock.current || swapReloadRef.current || isConfirmingAdaptive || isConfirming || consumingMealKeys.size > 0) return;
    if (!Number.isInteger(peopleCount) || peopleCount < 1 || peopleCount > 100) {
      setGenerationError('Elegí entre 1 y 100 comensales.');
      return;
    }
    generationStartedRef.current = true;
    setSwapMessage(null);
    setSwapError(null);
    generationInFlightRef.current = true;
    adaptiveRequestVersionRef.current += 1;
    suggestionRequestVersionRef.current += 1;
    consumptionRequestVersionRef.current += 1;
    activePlanIdRef.current = null;
    setActivePlanId(null);
    setPlanHardRestrictions([]);
    setIsLoadingSuggestions(false);
    setSuggestions([]);
    setSelectedItems(new Set());
    setShoppingMessage(null);
    setShoppingError(null);
    setShoppingStatus('ready');
    setShoppingReason(null);
    setShoppingExpectedUpdatedAt(null);
    setShoppingFingerprint(null);
    setConsumptions({});
    setIsLoadingConsumptions(false);
    setConsumingMealKeys(new Set());
    setConsumptionMessage(null);
    setConsumptionError(null);
    setIsConfirming(false);
    setAdaptiveProposal(null);
    setAdaptiveExpectedUpdatedAt(null);
    setAdaptiveSourceFingerprint(null);
    setAdaptiveMessage(null);
    setAdaptiveError(null);
    setIsLoadingAdaptive(false);
    setIsConfirmingAdaptive(false);
    setIsGenerating(true);
    setGenerationError(null);
    setSelectedDay(1);setSelectedWeek(0);
    setCurrentPlan(null);

    try {
      const result = await safeFetch<{ id?: string; plan?: StructuredMealPlan; content?: string }>(
        '/api/meal-plan',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            peopleCount,
            period,
            baseCuisine: baseCuisine || 'Latinoamericana',
            fusionCuisines: [],
            fusionIntensity: 'media',
            restrictions: restrictions
              .split(',')
              .map((restriction) => restriction.trim())
              .filter(Boolean),
            mode: 'balanced_ai',
          }),
        }
      );

      if (!result.ok) {
        throw new Error(result.error ?? 'No se pudo generar el menú.');
      }

      if (!result.data.plan) {
        throw new Error('CocinaCore no devolvió un menú estructurado.');
      }
      setCurrentPlan(result.data.plan);
      setPlanPeopleCount(peopleCount);
      setPlanHardRestrictions(
        restrictions
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean)
      );
      const generatedPlanId = typeof result.data.id === 'string' ? result.data.id : null;
      activePlanIdRef.current = generatedPlanId;
      setActivePlanId(generatedPlanId);
      if (generatedPlanId) {
        void loadSuggestions(generatedPlanId);
        void loadConsumptions(generatedPlanId);
      }
    } catch (error) {
      setGenerationError(error instanceof Error ? error.message : 'Error desconocido.');
    } finally {
      generationInFlightRef.current = false;
      setIsGenerating(false);
    }
  };

  const onConfirmSelected = async () => {
    if (
      !activePlanId ||
      selectedItems.size === 0 ||
      swapLock.current || swapReloadRef.current ||
      isConfirming ||
      !shoppingExpectedUpdatedAt ||
      !shoppingFingerprint
    )
      return;
    const mealPlanId = activePlanId;
    const requestVersion = ++suggestionRequestVersionRef.current;
    setIsConfirming(true);
    setShoppingError(null);
    setShoppingMessage(null);
    try {
      const result = await safeFetch<{
        added: ConfirmationItem[];
        alreadyPresent: ConfirmationItem[];
        ignored: string[];
      }>('/api/meal-plan/shopping-suggestions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          mealPlanId,
          horizonDays: shoppingHorizon,
          selectedItems: [...selectedItems],
          expectedUpdatedAt: shoppingExpectedUpdatedAt,
          expectedFingerprint: shoppingFingerprint,
        }),
      });
      if (!result.ok) throw new Error(result.error ?? 'No se pudieron agregar los artículos.');
      if (
        !componentActiveRef.current ||
        activePlanIdRef.current !== mealPlanId ||
        suggestionRequestVersionRef.current !== requestVersion
      )
        return;

      const confirmed = new Map<string, 'pending' | 'purchased'>();
      for (const item of [...result.data.added, ...result.data.alreadyPresent]) {
        confirmed.set(normalizeInventoryName(item.ingredient_name), item.status);
      }
      setSuggestions((current) =>
        current.map((item) => {
          const status = confirmed.get(item.normalizedName);
          return status ? { ...item, alreadyPresent: true, shoppingStatus: status } : item;
        })
      );
      setSelectedItems((current) => new Set([...current].filter((name) => !confirmed.has(name))));
      const parts: string[] = [];
      if (result.data.added.length) {
        parts.push(
          `Se agregaron ${result.data.added.length} ${result.data.added.length === 1 ? 'artículo' : 'artículos'}.`
        );
      }
      if (result.data.alreadyPresent.length) {
        parts.push(
          `${result.data.alreadyPresent.length} ${result.data.alreadyPresent.length === 1 ? 'ya estaba' : 'ya estaban'} en compras.`
        );
      }
      if (result.data.ignored.length) {
        parts.push(`Se ignoraron claves desactualizadas: ${result.data.ignored.join(', ')}.`);
      }
      setShoppingMessage(parts.join(' ') || 'No hubo artículos nuevos para agregar.');
      void loadSuggestions(mealPlanId, true);
    } catch (error) {
      if (componentActiveRef.current && activePlanIdRef.current === mealPlanId) {
        setShoppingError(
          error instanceof Error ? error.message : 'No se pudieron agregar los artículos.'
        );
      }
    } finally {
      if (componentActiveRef.current && activePlanIdRef.current === mealPlanId)
        setIsConfirming(false);
    }
  };

  const onConfirmMealConsumed = async (dayIndex: number, mealType: StructuredMealType) => {
    if (!activePlanId || swapLock.current || swapReloadRef.current) return;
    const mealPlanId = activePlanId;
    const key = mealConsumptionKey(dayIndex, mealType);
    if (consumptions[key] || consumingMealKeys.has(key)) return;

    consumptionRequestVersionRef.current += 1;
    setIsLoadingConsumptions(false);
    setConsumingMealKeys((current) => new Set(current).add(key));
    setConsumptionError(null);
    setConsumptionMessage(null);
    try {
      const result = await safeFetch<{
        alreadyConsumed: boolean;
        record: MealConsumptionRecord;
      }>('/api/meal-plan/consumption', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ mealPlanId, dayIndex, mealType }),
      });
      if (!result.ok) throw new Error(result.error ?? 'No se pudo registrar la comida cocinada.');
      if (!componentActiveRef.current || activePlanIdRef.current !== mealPlanId) return;

      setConsumptions((current) => withConsumptionRecord(current, key, result.data.record));
      if (result.data.alreadyConsumed) {
        setConsumptionMessage('Esta comida ya estaba registrada como cocinada.');
      } else {
        const updated = result.data.record.decrements.length;
        const skipped = result.data.record.skipped.length;
        const parts = ['Comida registrada.'];
        if (updated > 0)
          parts.push(
            `Se actualizaron ${updated} ${updated === 1 ? 'existencia' : 'existencias'} del inventario.`
          );
        if (skipped > 0)
          parts.push(
            `${skipped} ${skipped === 1 ? 'ingrediente quedó' : 'ingredientes quedaron'} sin descuento automático.`
          );
        setConsumptionMessage(parts.join(' '));
      }
      void loadSuggestions(mealPlanId);
    } catch (error) {
      if (componentActiveRef.current && activePlanIdRef.current === mealPlanId) {
        setConsumptionError(
          error instanceof Error ? error.message : 'No se pudo registrar la comida cocinada.'
        );
      }
    } finally {
      if (componentActiveRef.current && activePlanIdRef.current === mealPlanId) {
        setConsumingMealKeys((current) => {
          const next = new Set(current);
          next.delete(key);
          return next;
        });
      }
    }
  };

  const onExchange = async (mealType: StructuredMealType, first: number, second: number) => {
    if (!activePlanId || !plan || swapLock.current || swapReloadRef.current || generationInFlightRef.current ||
      isLoadingConsumptions || !!consumptionError || consumingMealKeys.size > 0 ||
      isConfirming || isLoadingAdaptive || isConfirmingAdaptive || isLoadingSuggestions) return;
    const source = plan;
    const id = activePlanId;
    if (!swapPlannedMeals(source, consumptions, mealType, first, second, new Date())) return;
    const a = source.days.find((day) => day.dayIndex === first)?.meals.find((meal) => meal.mealType === mealType);
    const b = source.days.find((day) => day.dayIndex === second)?.meals.find((meal) => meal.mealType === mealType);
    if (!window.confirm('¿Intercambiar día ' + first + ': ' + a?.title + ' con día ' + second + ': ' + b?.title + '?')) return;
    swapLock.current = true;
    setIsSwapping(true);
    setSwapError(null);
    setSwapMessage(null);
    setAdaptiveProposal(null);
    setAdaptiveExpectedUpdatedAt(null);
    setAdaptiveSourceFingerprint(null);
    setAdaptiveMessage(null);
    setAdaptiveError(null);
    const current = () => componentActiveRef.current && activePlanIdRef.current === id && planRef.current === source;
    let writeStarted = false;
    try {
      // Obtain current version/evidence from the existing reorder preview. No new recipes or provider call.
      const evidence = await safeFetch<{ mealPlanId: string; expectedUpdatedAt: string; sourceFingerprint: string; proposal: AdaptivePlanProposal }>('/api/meal-plan/adaptive-proposal', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify({ mealPlanId: id }),
      });
      if (!current()) return;
      if (!evidence.ok) throw new Error(evidence.error || 'No se pudo verificar el menú.');
      if (evidence.data.mealPlanId !== id || !evidence.data.expectedUpdatedAt ||
          evidence.data.sourceFingerprint !== JSON.stringify(source)) {
        swapReloadRef.current = true;
        setSwapNeedsReload(true);
        throw new Error('El menú cambió. Actualizá antes de intercambiar comidas.');
      }
      const proposedPlan = swapPlannedMeals(source, consumptions, mealType, first, second, new Date(), evidence.data.proposal.lockedSlotKeys);
      if (!proposedPlan) throw new Error('Una de las comidas ya no está disponible para intercambiar.');
      writeStarted = true;
      const result = await safeFetch<{ id: string; plan: StructuredMealPlan }>('/api/meal-plan/adaptive-proposal/confirm', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify({ mealPlanId: id, expectedUpdatedAt: evidence.data.expectedUpdatedAt, sourceFingerprint: evidence.data.sourceFingerprint, proposedPlan }),
      });
      if (!current()) {
        if (componentActiveRef.current && activePlanIdRef.current === id) {
          swapReloadRef.current = true;
          setSwapNeedsReload(true);
          setSwapError('El menú cambió mientras guardábamos. Actualizá antes de continuar.');
        }
        return;
      }
      if (!result.ok || result.data.id !== id || JSON.stringify(result.data.plan) !== JSON.stringify(proposedPlan)) {
        throw new Error(!result.ok ? result.error : 'No se pudo verificar el intercambio guardado.');
      }
      setCurrentPlan(result.data.plan);
      setSwapMessage('Comidas intercambiadas. Revisá las compras actualizadas; no se descontó inventario ni se eliminaron compras anteriores.');
      void loadSuggestions(id);
      void loadConsumptions(id);
    } catch (error) {
      if (componentActiveRef.current && activePlanIdRef.current === id) {
        if (writeStarted) {
          swapReloadRef.current = true;
          setSwapNeedsReload(true);
        }
        setSwapError(error instanceof Error ? error.message : 'No se pudo comprobar el intercambio.');
      }
    } finally {
      swapLock.current = false;
      if (componentActiveRef.current) setIsSwapping(false);
    }
  };
  const swapBlocked = isSwapping || swapNeedsReload;
  const unresolvedQuantities = plan?.days.some((day) => day.meals.some((meal) => meal.ingredients.some((ingredient) => ingredient.quantity == null || normalizeExplicitUnit(ingredient.unit) === 'unknown'))) ?? false;

  return (
    <main className="texture-paper min-h-screen bg-bistro-page px-4 py-6 text-bistro-text-primary md:px-6">
      <section className="mx-auto w-full max-w-5xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-bistro-inverse p-5 text-white shadow-sm sm:p-8">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-bistro-champagne">
              Tu semana en la cocina
            </p>
            <h1 className="mt-2 font-bistro-heading text-3xl font-semibold sm:text-4xl">
              Planificador de menú
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-bistro-cream">
              Elegí para cuántas personas y por cuántos días. El asistente te ayuda con las comidas.
            </p>
          </div>
          <Link
            href="/app"
            className="inline-flex min-h-11 items-center rounded-xl border border-white/40 px-3 text-sm font-semibold text-white"
          >
            Volver
          </Link>
        </div>

        {isInitialLoading ? (
          <div
            role="status"
            aria-live="polite"
            className="mb-4 rounded-2xl border border-bistro-border bg-white px-5 py-4 text-sm text-bistro-text-secondary"
          >
            Consultando tu menú guardado… No se generará otro menú durante esta consulta.
          </div>
        ) : null}
        {loadError ? (
          <LoadErrorNotice
            message={loadError}
            onRetry={() => setLoadRequestVersion((current) => current + 1)}
          />
        ) : null}

        <form
          onSubmit={onSubmit}
          className="grid gap-4 rounded-2xl border border-bistro-border bg-white p-4 shadow-sm sm:grid-cols-2 sm:p-6"
        >
          <label className="grid gap-1 text-sm font-semibold text-bistro-text-secondary">
            Comensales
            <span className="flex items-center gap-2">
              <button type="button" aria-label="Quitar comensal" disabled={peopleCount<=1||isGenerating} onClick={()=>{userEditedRef.current=true;setHouseholdDefault(false);setPeopleCount(n=>Math.max(1,n-1))}} className="grid size-11 place-items-center rounded-lg border border-bistro-border disabled:opacity-50"><Minus size={18}/></button>
            <input
              type="number"
              min={1}
              max={100}
              step={1}
              required
              value={peopleCount}
              onChange={(event) => {
                userEditedRef.current = true;
                setHouseholdDefault(false);
                setPeopleCount(Number(event.target.value));
              }}
              aria-label="Comensales"
              className="h-11 w-20 min-w-0 rounded-xl border border-bistro-border bg-white px-2 text-center text-base outline-none"
            />
              <button type="button" aria-label="Añadir comensal" disabled={peopleCount>=100||isGenerating} onClick={()=>{userEditedRef.current=true;setHouseholdDefault(false);setPeopleCount(n=>Math.min(100,n+1))}} className="grid size-11 place-items-center rounded-lg border border-bistro-border disabled:opacity-50"><Plus size={18}/></button>
            </span>
            {householdDefault && <span className="text-xs font-normal">Sugerido según los integrantes de tu hogar. Podés cambiarlo.</span>}
          </label>

          <label className="grid gap-1 text-sm font-semibold text-bistro-text-secondary">
            Período
            <select
              value={period}
              onChange={(event) => {
                userEditedRef.current = true;
                setPeriod(event.target.value as 'week' | 'fortnight' | 'month');
              }}
              className="h-11 min-w-0 rounded-xl border border-bistro-border bg-white px-3 text-base outline-none"
            >
              <option value="week">Semana · 7 días</option>
              <option value="fortnight">Quincena · 14 días</option>
              <option value="month">Mes · 30 días</option>
            </select>
          </label>

          <label className="grid gap-1 text-sm font-semibold text-bistro-text-secondary">
            Cocina base
            <input
              value={baseCuisine}
              onChange={(event) => {
                userEditedRef.current = true;
                setBaseCuisine(event.target.value);
              }}
              placeholder="Latinoamericana"
              className="h-11 min-w-0 rounded-xl border border-bistro-border bg-white px-3 text-base outline-none"
            />
          </label>

          <label className="grid gap-1 text-sm font-semibold text-bistro-text-secondary">
            Restricciones (separadas por comas)
            <input
              value={restrictions}
              onChange={(event) => {
                userEditedRef.current = true;
                setRestrictions(event.target.value);
              }}
              className="h-11 min-w-0 rounded-xl border border-bistro-border bg-white px-3 text-base outline-none"
            />
          </label>

          <button
            type="submit"
            disabled={isGenerating || swapBlocked || isConfirmingAdaptive || isConfirming || consumingMealKeys.size > 0}
            className="min-h-12 w-full rounded-xl bg-bistro-action-primary px-5 py-3 font-semibold text-white disabled:opacity-60 sm:col-span-2 sm:w-fit"
          >
            {isGenerating ? 'Preparando propuesta…' : 'Generar menú'}
          </button>
        </form>

        {isGenerating ? (
          <section
            role="status"
            aria-live="polite"
            className="mt-4 rounded-2xl border border-bistro-action-secondary/25 bg-white p-5 shadow-sm"
          >
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-bistro-surface-warm text-bistro-action-secondary"
              >
                ◌
              </span>
              <div>
                <h2 className="font-bistro-heading text-xl font-semibold">Preparando tu menú</h2>
                <p className="mt-1 text-sm leading-relaxed text-bistro-text-secondary">
                  Estamos solicitando una propuesta a CocinaCore. Todavía no tenemos un
                  porcentaje de avance ni un resultado confirmado.
                </p>
                <p className="mt-2 text-xs text-bistro-text-secondary">
                  Generar el menú no registra compras ni descuenta ingredientes del inventario.
                </p>
              </div>
            </div>
          </section>
        ) : null}

        {generationError ? (
          <p className="mt-4 rounded-xl border border-bistro-danger/30 bg-bistro-danger/10 px-3 py-2 text-sm text-bistro-danger">
            {generationError} <button type="button" onClick={()=>window.location.reload()} className="ml-2 min-h-11 font-semibold underline">Consultar menú guardado</button>
          </p>
        ) : null}

        {plan ? (
          <div className="mt-5 rounded-2xl border border-bistro-border bg-white p-4 shadow-sm sm:p-6">
            <h2 className="font-bistro-heading text-2xl font-semibold">Menú generado</h2>
            <p className="mt-1 text-sm text-bistro-text-secondary">{plan.dayCount} días · {planPeopleCount} comensales · según los datos disponibles del perfil e inventario.</p>
            {activePlanId && <nav aria-label="Revisión del menú" className="mt-3 grid gap-2 rounded-xl bg-bistro-page p-3 text-sm sm:grid-cols-3">
              <a href="#schedule-title" className="min-h-11 font-semibold text-bistro-action-primary underline">{plan.schedule?.portionConfirmation ? '1. Agenda confirmada' : '1. Confirmar agenda'}</a>
              {plan.schedule?.portionConfirmation && unresolvedQuantities ? <a href="#quantity-review-title" className="min-h-11 font-semibold text-bistro-action-primary underline">2. Revisar cantidades</a> : <span className="min-h-11">{unresolvedQuantities ? '2. Cantidades: después de confirmar agenda' : '2. Cantidades declaradas'}</span>}
              <a href="#planner-shopping" className="min-h-11 font-semibold text-bistro-action-primary underline">3. Preparar compras</a>
            </nav>}
            {activePlanId && <MealExchange key={activePlanId} plan={plan} consumptions={consumptions} disabled={swapBlocked || isGenerating || isLoadingConsumptions || !!consumptionError || consumingMealKeys.size > 0 || isConfirming || isLoadingAdaptive || isConfirmingAdaptive || isLoadingSuggestions} onExchange={onExchange} />}
            {isSwapping && <p role="status" className="mt-2 text-sm">Verificando y guardando el intercambio…</p>}
            {swapMessage && <p role="status" className="mt-2 text-sm font-semibold text-bistro-success">{swapMessage}</p>}
            {swapError && <p role="alert" className="mt-2 text-sm text-bistro-danger">{swapError}</p>}
            {swapNeedsReload && <button type="button" onClick={() => window.location.reload()} className="mt-2 min-h-11 rounded-xl bg-bistro-action-primary px-3 font-semibold text-white">Actualizar menú</button>}
            <p className="mt-3 text-sm text-bistro-text-secondary">¿Querés utilizar una receta guardada? <Link href="/recipes" className="font-semibold text-bistro-action-primary underline">Abrí Mi recetario</Link> y elegí «Añadir a una comida del menú».</p>
            {activePlanId ? (
              <ScheduleConfirmation
                key={`${activePlanId}:${JSON.stringify(plan.days)}`}
                plan={plan}
                mealPlanId={activePlanId}
                peopleCount={planPeopleCount}
                disabled={isGenerating || isConfirmingAdaptive || swapBlocked}
                onConfirmed={(mealPlanId, confirmedPlan, schedule) => {
                  if (
                    !componentActiveRef.current ||
                    activePlanIdRef.current !== mealPlanId ||
                    planRef.current !== confirmedPlan
                  )
                    return;
                  setCurrentPlan({ ...confirmedPlan, schedule });
                  void loadSuggestions(mealPlanId);
                }}
              />
            ) : null}

            {activePlanId ? (
              <QuantityReview
                key={`${activePlanId}:${JSON.stringify(plan)}`}
                plan={plan}
                mealPlanId={activePlanId}
                disabled={isGenerating || isConfirmingAdaptive || swapBlocked}
                isCurrent={(sourcePlan, id) =>
                  isQuantityReviewCurrent(
                    componentActiveRef.current,
                    generationInFlightRef.current,
                    activePlanIdRef.current,
                    id,
                    planRef.current,
                    sourcePlan
                  )
                }
                onReloaded={(sourcePlan, id, result) => {
                  if (
                    !isQuantityReviewCurrent(
                      componentActiveRef.current,
                      generationInFlightRef.current,
                      activePlanIdRef.current,
                      id,
                      planRef.current,
                      sourcePlan
                    ) ||
                    !result.plan
                  )
                    return;
                  setCurrentPlan(result.plan);
                  setPlanHardRestrictions(result.restrictions ?? []);
                  void loadSuggestions(id);
                }}
              />
            ) : null}

            <p className="mt-1 text-sm text-bistro-text-secondary">
              Los tiempos son estimaciones de CocinaCore, no una garantía de duración real.
            </p>
            {isLoadingConsumptions ? (
              <p className="mt-2 text-sm text-bistro-text-secondary">
                Cargando comidas cocinadas...
              </p>
            ) : null}
            {consumptionError ? (
              <p role="alert" className="mt-2 text-sm text-bistro-danger">
                {consumptionError}
              </p>
            ) : null}
            {consumptionMessage ? (
              <p role="status" className="mt-2 text-sm font-semibold text-bistro-success">
                {consumptionMessage}
              </p>
            ) : null}
            <p className="mt-2 text-xs text-bistro-text-secondary">
              Revisa los ingredientes y etiquetas del menú antes de cocinar. El plan no certifica
              ausencia de alérgenos.
            </p>
            <section className="mt-4 rounded-xl border border-bistro-border bg-white p-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="font-semibold">Adaptar menú con evidencia</h3>
                  <p className="text-sm text-bistro-text-secondary">
                    Prepara una propuesta con inventario y preferencias reales. No guarda ni
                    descuenta stock hasta que confirmes.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onRequestAdaptiveProposal()}
                  disabled={isLoadingAdaptive || isConfirmingAdaptive || swapBlocked}
                  className="h-10 rounded-lg border border-bistro-action-primary px-3 text-sm font-semibold text-bistro-action-primary disabled:opacity-60"
                >
                  {isLoadingAdaptive ? 'Analizando...' : 'Preparar propuesta'}
                </button>
              </div>
              {adaptiveError ? (
                <p role="alert" className="mt-2 text-sm text-bistro-danger">
                  {adaptiveError}
                </p>
              ) : null}
              {adaptiveMessage ? (
                <p role="status" className="mt-2 text-sm font-semibold text-bistro-success">
                  {adaptiveMessage}
                </p>
              ) : null}
              {adaptiveProposal ? (
                <div className="mt-3 grid gap-3" data-testid="adaptive-proposal">
                  <p className="text-sm text-bistro-text-secondary">
                    Confianza declarada: <strong>{adaptiveProposal.confidence}</strong>. Los cambios
                    son temporales hasta confirmarlos.
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {adaptiveProposal.evidence.map((item) => (
                      <p
                        key={item.label}
                        className="rounded-lg bg-bistro-page p-2 text-xs text-bistro-text-secondary"
                      >
                        <strong>{item.label}:</strong>{' '}
                        {item.status === 'known' ? 'conocido' : 'desconocido'} — {item.detail}
                      </p>
                    ))}
                  </div>
                  {adaptiveProposal.changes.length === 0 ? (
                    <p className="rounded-lg bg-bistro-surface-warm p-2 text-sm text-bistro-success">
                      No hay una mejora justificable con la evidencia disponible. El menú no cambia.
                    </p>
                  ) : (
                    <ul className="grid gap-2 text-sm">
                      {adaptiveProposal.changes.map((change) => (
                        <li
                          key={`${change.slotKey}-${change.previousMeal}-${change.proposedMeal}`}
                          className="rounded-lg border border-bistro-border p-2"
                        >
                          <strong>{change.slotKey}:</strong> {change.previousMeal} →{' '}
                          {change.proposedMeal}
                          <span className="block text-xs text-bistro-text-secondary">
                            {change.reason}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="text-xs text-bistro-text-secondary">
                    {adaptiveProposal.limitations.join(' ')}
                  </p>
                  {adaptiveProposal.changes.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => void onConfirmAdaptiveProposal()}
                      disabled={
                        swapBlocked ||
                        isConfirmingAdaptive ||
                        isLoadingAdaptive ||
                        isLoadingConsumptions ||
                        consumingMealKeys.size > 0
                      }
                      className="h-10 rounded-lg bg-bistro-action-primary px-3 text-sm font-semibold text-white disabled:opacity-60"
                    >
                      {isConfirmingAdaptive ? 'Guardando...' : 'Confirmar y guardar propuesta'}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </section>

            <WeeklyOverview key={activePlanId ?? 'unsaved'} plan={plan} consumptions={consumptions} selectedDay={selectedDay} selectedWeek={selectedWeek}
              disabled={swapBlocked || consumingMealKeys.size>0 || isGenerating || isConfirmingAdaptive}
              onSelectDay={setSelectedDay}
              onSelectWeek={week=>{setSelectedWeek(week);setSelectedDay(weeklyGroups(plan)[week]?.[0]?.dayIndex??1)}} />
            <div className="mt-3 grid gap-3">
              {plan.days.map((day) => (
                <section
                  key={day.dayIndex}
                  id={'planner-day-' + day.dayIndex}
                  hidden={day.dayIndex!==selectedDay}
                  className="scroll-mt-24 rounded-xl border border-bistro-border bg-white p-3"
                >
                  <h3 className="flex items-center gap-2 font-semibold"><CalendarDays size={18} aria-hidden="true"/>{plannedCalendarDate(plan,day.dayIndex)?new Intl.DateTimeFormat('es-AR',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(plannedCalendarDate(plan,day.dayIndex)+'T00:00:00Z')):day.label}</h3>
                  <div className="mt-2 grid gap-2 text-sm lg:grid-cols-3">
                    {day.meals.map((meal) => {
                      const consumptionKey = mealConsumptionKey(day.dayIndex, meal.mealType);
                      const consumed = consumptions[consumptionKey];
                      const isConsuming = consumingMealKeys.has(consumptionKey);
                      const MealIcon = meal.mealType==='breakfast'?Sunrise:meal.mealType==='lunch'?Sun:Moon;
                      return (
                        <article
                          key={meal.mealType}
                          className="rounded-lg border border-bistro-border p-3"
                        >
                          <p className="flex items-start gap-2 font-semibold text-bistro-text-primary"><MealIcon size={20} className="shrink-0" aria-hidden="true"/><span>{mealTypeLabels[meal.mealType]}: {meal.title}</span></p>
                          {meal.prepMinutes === null || meal.prepMinutes === undefined ? (
                            <p className="text-bistro-text-secondary">tiempo no estimado</p>
                          ) : (
                            <p className="text-bistro-text-secondary">
                              {meal.prepMinutes} min estimados
                            </p>
                          )}
                          {meal.description ? (
                            <p className="text-bistro-text-secondary">{meal.description}</p>
                          ) : null}
                          {meal.recipeRef && (
                            <p className="mt-1 text-xs text-bistro-text-secondary">
                              Receta vinculada: los datos de abajo corresponden a la estimación
                              original del menú.
                            </p>
                          )}
                          {meal.ingredients.length > 0 ? (
                            <ul className="mt-1 list-disc pl-5 text-bistro-text-secondary">
                              {meal.ingredients.map((ingredient, index) => (
                                <li key={`${ingredient.name}-${index}`}>
                                  {ingredient.quantity === null
                                    ? ingredient.name
                                    : `${ingredient.quantity}${ingredient.unit ? ` ${ingredient.unit}` : ''} ${ingredient.name}`}
                                </li>
                              ))}
                            </ul>
                          ) : null}
                          <MealPreparationAction
                            key={`${activePlanId ?? 'unsaved'}:${day.dayIndex}:${meal.mealType}:${JSON.stringify(meal)}`}
                            meal={meal}
                            peopleCount={planPeopleCount}
                            hardRestrictions={planHardRestrictions}
                          />
                          {activePlanId ? (
                            <div className="mt-3">
                              {consumed ? (
                                <span className="inline-flex rounded-full bg-bistro-success/10 px-3 py-1 text-xs font-semibold text-bistro-success">
                                  Cocinado
                                </span>
                              ) : meal.recipeRef ? (
                                <Link
                                  href={
                                    '/app/cooking-intent?source=meal_slot&mealPlanId=' +
                                    encodeURIComponent(activePlanId) +
                                    '&dayIndex=' +
                                    day.dayIndex +
                                    '&mealType=' +
                                    meal.mealType
                                  }
                                  className="text-sm font-semibold text-bistro-action-primary underline"
                                >
                                  Ver receta vinculada y registrar consumo real
                                </Link>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void onConfirmMealConsumed(day.dayIndex, meal.mealType)
                                  }
                                  disabled={
                                    swapBlocked ||
                                    isLoadingConsumptions ||
                                    isGenerating ||
                                    isConsuming ||
                                    isConfirmingAdaptive
                                  }
                                  aria-label={`Ya cociné ${mealTypeLabels[meal.mealType]}: ${meal.title}`}
                                  className="min-h-11 rounded-lg border border-bistro-action-primary px-3 text-sm font-semibold text-bistro-action-primary disabled:opacity-60"
                                >
                                  {isConsuming ? 'Registrando...' : 'Ya cociné'}
                                </button>
                              )}
                            </div>
                          ) : null}
                        </article>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          </div>
        ) : null}

        {activePlanId ? (
          <section
            id="planner-shopping"
            className="mt-6 scroll-mt-24 rounded-xl border border-bistro-border bg-white p-4"
            aria-busy={isLoadingSuggestions || isConfirming}
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="font-semibold">Compras anticipadas</h2>
                <p className="mt-1 text-sm text-bistro-text-secondary">
                  Calculadas sólo con agenda, porciones, inventario y comidas confirmadas.
                </p>
              </div>
              <label className="grid gap-1 text-sm font-semibold text-bistro-text-secondary">
                Horizonte
                <select
                  value={shoppingHorizon}
                  onChange={(event) => {
                    const nextHorizon = event.target.value === '14' ? 14 : 7;
                    shoppingHorizonRef.current = nextHorizon;
                    setShoppingHorizon(nextHorizon);
                    setSuggestions([]);
                    setSelectedItems(new Set());
                    setShoppingMessage(null);
                    setShoppingError(null);
                    if (activePlanIdRef.current) {
                      void loadSuggestions(activePlanIdRef.current, false, nextHorizon);
                    }
                  }}
                  disabled={isLoadingSuggestions || isConfirming || isGenerating || swapBlocked}
                  className="min-h-11 rounded-lg border border-bistro-border bg-white px-2 text-base font-normal"
                >
                  <option value="7">7 días</option>
                  <option value="14">14 días</option>
                </select>
              </label>
            </div>
            {isLoadingSuggestions ? (
              <p className="mt-2 text-sm text-bistro-text-secondary">Calculando compras...</p>
            ) : null}
            {shoppingError ? (
              <p role="alert" className="mt-2 text-sm text-bistro-danger">
                {shoppingError}
              </p>
            ) : null}
            {!isLoadingSuggestions && !shoppingError && shoppingStatus === 'unknown' ? (
              <p
                aria-live="polite"
                className="mt-2 rounded-lg bg-bistro-warning/10 p-3 text-sm text-bistro-warning"
              >
                No se puede calcular este horizonte con seguridad
                {shoppingReason ? ` (${shoppingReason}).` : '.'} Confirmá la agenda y las porciones
                y asegurate de que el plan cubra el horizonte solicitado.
              </p>
            ) : null}
            {!isLoadingSuggestions &&
            !shoppingError &&
            shoppingStatus === 'ready' &&
            suggestions.length === 0 ? (
              <p className="mt-2 text-sm text-bistro-text-secondary">
                No hay faltantes accionables para este menú.
              </p>
            ) : null}
            {!isLoadingSuggestions && shoppingStatus === 'ready' && suggestions.length > 0 ? (
              <div
                aria-live="polite"
                className="mt-3 flex flex-wrap gap-x-4 gap-y-1 rounded-lg bg-bistro-page p-3 text-sm"
              >
                <span>
                  <strong>{toBuy.length}</strong> por comprar
                </span>
                <span>
                  <strong>{alreadyListed}</strong> ya en la lista
                </span>
                <span>
                  <strong>{toReview.length}</strong> requieren revisar cantidad
                </span>
              </div>
            ) : null}
            {toBuy.length > 0 ? (
              <details className="mt-3 rounded-xl border border-bistro-border p-3">
                <summary className="min-h-11 cursor-pointer py-2 font-semibold">
                  Revisar o ajustar {toBuy.length} productos ({selectedItems.size} seleccionados)
                </summary>
                <ul className="mt-3 divide-y divide-bistro-border">
                  {toBuy.map((item) => (
                    <li key={item.normalizedName} className="py-2">
                      <label className="flex min-h-11 items-center gap-3 text-sm">
                        <input
                          type="checkbox"
                          checked={selectedItems.has(item.normalizedName)}
                          disabled={isLoadingSuggestions || isConfirming || isGenerating || swapBlocked}
                          onChange={(event) =>
                            setSelectedItems((current) => {
                              const next = new Set(current);
                              if (event.target.checked) next.add(item.normalizedName);
                              else next.delete(item.normalizedName);
                              return next;
                            })
                          }
                          aria-label={item.ingredientName + ', Comprar'}
                        />
                        <span className="flex flex-1 flex-wrap justify-between gap-x-3">
                          <span className="font-semibold">{item.ingredientName}</span>
                          <span>
                            {item.quantityToBuy} {item.unit}
                          </span>
                        </span>
                      </label>
                      <details className="ml-7 mt-1 text-xs text-bistro-text-secondary">
                        <summary className="cursor-pointer">Ver origen y cálculo</summary>
                        <p>
                          Requerido: {item.requiredQuantity ?? 'Sin dato'} {item.unit} · Disponible:{' '}
                          {item.availableQuantity ?? 'Sin dato'} {item.unit}
                        </p>
                        <p>Recetas: {item.usedInRecipes.join('; ')}</p>
                      </details>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
            {toReview.length > 0 ? (
              <details className="mt-3 rounded-xl border border-bistro-border p-3">
                <summary className="cursor-pointer text-sm font-semibold">
                  Revisar cantidad ({toReview.length}) — no se agregarán automáticamente
                </summary>
                <ul className="mt-2 divide-y divide-bistro-border text-sm">
                  {toReview.map((item) => (
                    <li key={item.normalizedName} className="py-2">
                      <span className="font-semibold">{item.ingredientName}</span>
                      <span className="ml-2 text-bistro-text-secondary">
                        Cantidad o unidad pendiente
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-bistro-text-secondary">
                  Completá y confirmá las cantidades pendientes desde el menú antes de agregar estos
                  productos.
                </p>
              </details>
            ) : null}
            {shoppingMessage ? (
              <p role="status" className="mt-3 text-sm font-semibold text-bistro-success">
                {shoppingMessage}
              </p>
            ) : null}
            {selectedItems.size > 250 ? (
              <p role="alert" className="mt-3 text-sm text-bistro-danger">
                Hay más de 250 productos seleccionados. Desmarcá algunos para confirmar una sola
                lista segura.
              </p>
            ) : null}
            {shoppingMessage ? (
              <Link
                href="/shopping-list"
                className="mt-2 inline-block text-sm font-semibold text-bistro-action-primary underline"
              >
                Ver mi lista del supermercado
              </Link>
            ) : null}
            <button
              type="button"
              onClick={() => void onConfirmSelected()}
              disabled={
                swapBlocked ||
                isLoadingSuggestions ||
                isConfirming ||
                isGenerating ||
                shoppingStatus !== 'ready' ||
                !shoppingExpectedUpdatedAt ||
                !shoppingFingerprint ||
                selectedItems.size === 0 ||
                selectedItems.size > 250
              }
              className="mt-4 h-11 rounded-xl bg-bistro-action-primary px-4 font-semibold text-white disabled:opacity-60"
            >
              {isConfirming
                ? 'Agregando...'
                : 'Agregar ' +
                  selectedItems.size +
                  (selectedItems.size === 1 ? ' producto' : ' productos') +
                  ' al supermercado'}
            </button>
          </section>
        ) : null}
      </section>
    </main>
  );
}
