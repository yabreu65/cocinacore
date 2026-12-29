'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ChevronRight,
  SlidersHorizontal,
  Sparkles,
  Plus,
  Minus,
  CookingPot,
  Package,
  Clock,
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import GeneratedCooking from '../GeneratedCooking';
import type { StructuredRecipeIngredient } from '@/components/recipe-view/types';
import { safeFetch } from '@/lib/api';
import { PantryIngredientPicker } from './PantryIngredientPicker';
import GenerationWaiting from '@/components/loading/GenerationWaiting';
import { RecipeGenerateSchema } from '@/lib/validation';
import { quickTimes } from '@/lib/recipes/quick-meals';
import { buildRecipeImportPayload } from '@/lib/recipes/recipe-import';
import { getVisibleRecipeSources } from '@/lib/recipes/source-citations';
import {
  buildRecipeGenerationRequestPayload,
  buildTodayRecipeRequestFields,
} from '@/lib/recipes/today-handoff';
import type { Citation } from '@/services/types';
import { catalogSelectionQuery, exactCatalogSelection, readCatalogHandoff, type LibraryScope, type SearchableBook } from '@/lib/recipes/library-scope';
import type { CulinaryProfileApiData } from '@/lib/profile/culinary-profile-contract';
import {
  RecipeEditor,
  draftFromImport,
  payloadFromDraft,
  type Draft,
} from '../RecipeLibraryClient';

type RecipeGenerationResponse = {
  recipe: string;
  preparation?: string;
  title: string;
  structuredIngredients?: StructuredRecipeIngredient[];
  ragContextUsed?: boolean;
  sources?: Citation[];
  recipeHistoryId?: string;
  servings?: number;
  estimatedTotalMinutes?: number;
  ingredientsToCheck?: string[];
};

interface RecipeSearchResult {
  recipe: string;
  preparation?: string;
  title: string;
  structuredIngredients: StructuredRecipeIngredient[];
  missingDocumentContext: boolean;
  recipeHistoryId?: string;
  servings: number;
  estimatedTotalMinutes?: number;
  ingredientsToCheck?: string[];
}

export default function RecipeSearchContent({quick = false}: {quick?: boolean} = {}) {
  const searchParams = useSearchParams();
  const leftoverId=quick ? null : searchParams.get('leftoverId');
  const catalogHandoff = readCatalogHandoff(quick ? new URLSearchParams() : searchParams);
  const catalogQuery = catalogHandoff.kind === 'selected' ? catalogSelectionQuery(catalogHandoff.bookIds) : null;
  const [leftoverReviewed,setLeftoverReviewed]=useState(false);
  const todayFields = quick ? null : buildTodayRecipeRequestFields(new URLSearchParams(searchParams.toString()));
  const [ingredients, setIngredients] = useState(todayFields?.ingredients.join('\n') ?? '');
  const [recipeName, setRecipeName] = useState(todayFields?.recipeName ?? '');
  const [restrictions, setRestrictions] = useState('');
  const [intent, setIntent] = useState<'named' | 'ingredients' | 'surprise'>(
    quick ? 'surprise' : todayFields?.recipeName ? 'named' : 'ingredients'
  );
  const [mode, setMode] = useState<'free' | 'rag'>(quick || (leftoverId && catalogHandoff.kind === 'absent') ? 'free' : 'rag');
  const [libraryKind, setLibraryKind] = useState<'all'|'global'|'private'|'book'|'catalog'>(catalogHandoff.kind === 'absent' ? 'all' : 'catalog');
  const [books, setBooks] = useState<SearchableBook[]>([]);
  const [bookKey, setBookKey] = useState('');
  const [booksLoading, setBooksLoading] = useState(false);
  const [booksError, setBooksError] = useState('');
  const [catalogReload, setCatalogReload] = useState(0);
  const [verifiedCatalogQuery, setVerifiedCatalogQuery] = useState<string | null>(null);
  const catalogReady = catalogHandoff.kind === 'selected' && catalogQuery !== null && verifiedCatalogQuery === catalogQuery && !booksLoading && !booksError && exactCatalogSelection(catalogHandoff.bookIds, books);
  const [time, setTime] = useState(quick ? '15' : 'profile');
  const [customTime, setCustomTime] = useState('30');
  const [peopleCount, setPeopleCount] = useState(String(todayFields?.targetServings ?? 4));
  const servingsEdited = useRef(false);
  const handoffServings = todayFields?.targetServings;
  const [loading, setLoading] = useState(false);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RecipeSearchResult | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importedRecipe, setImportedRecipe] = useState<{ id: string; duplicates: number } | null>(
    null
  );
  const importLock = useRef(false);
  const generationLock = useRef(false);
  const [reviewing, setReviewing] = useState(false);

  useEffect(() => {
    if (handoffServings !== undefined || servingsEdited.current) return;
    const controller = new AbortController();
    void safeFetch<Pick<CulinaryProfileApiData, 'profile'>>('/api/profile', {
      credentials: 'same-origin',
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok || controller.signal.aborted || servingsEdited.current) return;
        const members = response.data.profile?.householdMembers;
        const total =
          response.data.profile?.householdCount ?? (Array.isArray(members) ? members.length : 0);
        if (Number.isInteger(total) && total > 0 && total <= 12) {
          setPeopleCount(String(total));
        }
      })
      .catch(() => {
        // Profile lookup is a convenience, not a prerequisite for cooking.
      });
    return () => controller.abort();
  }, [handoffServings]);

  useEffect(() => {
    if (mode !== 'rag' || (libraryKind !== 'book' && libraryKind !== 'catalog')) return;
    setVerifiedCatalogQuery(null);
    if (libraryKind === 'catalog' && !catalogQuery) {
      setBooks([]); setBooksLoading(false); setBooksError('La selección de libros no es válida. Volvé al catálogo.');
      return;
    }
    const controller = new AbortController();
    setBooksLoading(true); setBooksError(''); setBooks([]); setBookKey('');
    void safeFetch<{books:SearchableBook[]}>('/api/library/searchable-books' + (libraryKind === 'catalog' ? '?' + catalogQuery : ''),{credentials:'same-origin',signal:controller.signal})
      .then(response => {
        if (controller.signal.aborted) return;
        if (!response.ok) { setBooksError(libraryKind === 'catalog' ? 'No se pudo verificar la selección. Reintentá o volvé al catálogo.' : 'No se pudo cargar la biblioteca.'); return; }
        if (libraryKind === 'catalog') {
          const selection = readCatalogHandoff(new URLSearchParams(catalogQuery ?? ''));
          if (selection.kind !== 'selected' || !exactCatalogSelection(selection.bookIds, response.data.books)) {
            setBooksError('Algunos libros no están disponibles. Volvé al catálogo.'); return;
          }
          setVerifiedCatalogQuery(catalogQuery);
        }
        setBooks(response.data.books);
      })
      .catch(() => { if (!controller.signal.aborted) setBooksError('No se pudo cargar la biblioteca.'); })
      .finally(() => { if (!controller.signal.aborted) setBooksLoading(false); });
    return () => controller.abort();
  },[mode,libraryKind,catalogReload,catalogQuery]);

  useEffect(() => {
    if (!result || loading || !resultHeading.current) return;
    const heading = resultHeading.current;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [result, loading]);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if(leftoverId&&!leftoverReviewed){setError('Confirma la conservación y composición de la comida guardada antes de buscar.');return;}
    if (generationLock.current || importLock.current || reviewing) return;
    if (intent === 'named' && !recipeName.trim()) {
      setError('Escribí qué plato querés preparar.');
      return;
    }
    if (intent === 'ingredients' && !ingredients.trim()) {
      setError('Añadí al menos un ingrediente que tengas disponible o elegí otro modo de búsqueda.');
      return;
    }
    let libraryScope: LibraryScope | undefined;
    if (mode === 'rag') {
      if (libraryKind === 'book') {
        const selected = books.find(book => book.library + ':' + book.id === bookKey);
        if (!selected || booksLoading || booksError) { setError('Elegí un libro disponible antes de buscar.'); return; }
        libraryScope = {kind:'book',library:selected.library,bookId:selected.id};
      } else if (libraryKind === 'catalog') {
        if (!catalogReady || catalogHandoff.kind !== 'selected') { setError('Verificá la selección de libros antes de buscar.'); return; }
        libraryScope = {kind:'catalog',bookIds:catalogHandoff.bookIds};
      } else libraryScope = {kind:libraryKind};
    }
    const payload = {...buildRecipeGenerationRequestPayload({
      strictIngredients: !leftoverId && intent === 'ingredients',
      mode,
      ingredients: intent === 'surprise' ? '' : ingredients,
      recipeName: intent === 'surprise' ? '' : recipeName,
      restrictions,
      todayFields,
      peopleCount: Number(peopleCount),
      ...(quick || time === 'profile'
        ? {}
        : {
            availableTimeMinutes:
              time === 'none' ? null : Number(time === 'custom' ? customTime : time),
          }),
    }), ...(quick ? {quickMinutes:Number(time)} : {}), ...(libraryScope ? {libraryScope} : {}),...(leftoverId?{leftoverId,leftoverReviewed:true as const}:{})};
    if (!RecipeGenerateSchema.safeParse(payload).success) {
      setError(
        'Revisá los comensales (1 a 100), el nombre, los ingredientes y las restricciones: máximo 30 ingredientes de 200 caracteres y 10 restricciones de 100 caracteres; tiempo personalizado entre 5 y 240 minutos.'
      );
      return;
    }
    servingsEdited.current = true;
    generationLock.current = true;
    setLoading(true);
    setError(null);
    setImportError(null);
    setImportedRecipe(null);
    setResult(null);

    try {
      const result = await safeFetch<RecipeGenerationResponse>('/api/recipe-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload),
      });

      if (!result.ok) {
        throw new Error(result.error ?? 'No se pudo generar la receta.');
      }

      const data = result.data;

      if(quick && (!Number.isInteger(data.estimatedTotalMinutes) || (data.estimatedTotalMinutes ?? 0)<=0 || (data.estimatedTotalMinutes ?? Infinity)>Number(time))) {
        throw new Error('No pudimos verificar la duración estimada. Probá con más minutos.');
      }
      const ragContextUsed = data.ragContextUsed ?? false;

      setResult({
        recipe: data.recipe,
        preparation: data.preparation,
        title: data.title,
        structuredIngredients: data.structuredIngredients ?? [],
        missingDocumentContext:
          mode === 'rag' &&
          getVisibleRecipeSources(mode, ragContextUsed, data.sources ?? []).length === 0,
        recipeHistoryId: data.recipeHistoryId,
        servings: data.servings ?? Number(peopleCount),
        ...(quick && data.estimatedTotalMinutes !== undefined ? {estimatedTotalMinutes:data.estimatedTotalMinutes, ingredientsToCheck:data.ingredientsToCheck} : {}),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error desconocido.');
    } finally {
      generationLock.current = false;
      setLoading(false);
    }
  };

  const onImport = async (draft: Draft) => {
    if (
      !reviewing ||
      !result?.recipeHistoryId ||
      generationLock.current ||
      importLock.current ||
      importedRecipe
    )
      return;
    importLock.current = true;
    setImporting(true);
    setImportError(null);
    try {
      const response = await safeFetch<{
        recipe: { id: string };
        warnings: {
          duplicates: Array<{ recipeId: string; title: string; versionNumber: number }>;
        };
      }>('/api/recipes', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payloadFromDraft(draft),
          sourceRecipeHistoryId: result.recipeHistoryId,
        }),
      });
      if (!response.ok) throw new Error('No se pudo importar la receta al recetario.');
      setImportedRecipe({
        id: response.data.recipe.id,
        duplicates: response.data.warnings.duplicates.length,
      });
      setReviewing(false);
    } catch {
      setImportError('No se pudo importar la receta al recetario. Intentá nuevamente.');
    } finally {
      importLock.current = false;
      setImporting(false);
    }
  };

  return (
    <main className="texture-paper min-h-screen bg-bistro-page px-4 py-6 text-bistro-text-primary md:px-6 md:py-8">
      <div className="mx-auto w-full max-w-4xl">
        <header className="rounded-3xl bg-bistro-inverse px-5 py-4 text-white shadow-sm sm:px-8 sm:py-7">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-bold uppercase tracking-[0.15em] text-bistro-champagne">
              Tu asistente de cocina
            </p>
            <Link
              href="/recipes/history"
              className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-white/40 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-white/10"
            >
              Historial
            </Link>
          </div>
          <h1 className="mt-2 font-bistro-heading text-3xl font-semibold leading-tight sm:text-4xl">
            {quick ? 'Comida rápida' : 'Buscar recetas'}
          </h1>
          <p className="mt-1 max-w-xl text-sm leading-relaxed text-bistro-cream sm:text-base">
            {quick ? 'Resuelve tu próxima comida con lo que tienes en casa.' : 'Usamos tu despensa y perfil culinario. Elegí qué te gustaría cocinar.'}
          </p>
        </header>

        <section
          aria-label="Crear una receta con CocinaCore"
          className="mt-4 rounded-2xl border border-bistro-border bg-white p-4 shadow-sm sm:p-6"
        >
          {todayFields?.recipeName ? (
            <p className="mb-3 rounded-lg bg-bistro-surface-warm px-3 py-2 text-sm font-semibold text-bistro-action-primary">
              Receta que elegiste: {todayFields.recipeName}
            </p>
          ) : null}

          <form onSubmit={onSubmit} className="grid gap-3">
            {leftoverId&&<div className="grid gap-2 rounded-xl border border-bistro-border bg-bistro-surface-warm p-3"><strong>Aprovechar comida guardada</strong><p className="text-sm text-bistro-text-secondary">CocinaCore usará las porciones registradas. Comprueba los ingredientes reales y la conservación. Si hay restricciones obligatorias, no sugeriremos reutilizar una comida de composición desconocida.</p><label className="flex items-start gap-2 text-sm font-semibold"><input type="checkbox" className="mt-1 size-5 shrink-0 accent-bistro-action-primary" checked={leftoverReviewed} onChange={e=>setLeftoverReviewed(e.target.checked)}/><span>He revisado la composición y las condiciones reales de conservación.</span></label><Link href="/recipes/inventory/leftovers" className="text-sm font-semibold text-bistro-action-primary underline">Volver a Lo que sobró</Link></div>}

            {quick && <fieldset className="grid gap-2">
              <legend className="mb-2 text-base font-semibold">¿Cuánto tiempo tienes?</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {quickTimes.map(minutes => <button type="button" key={minutes} aria-label={minutes+' min'} aria-pressed={time===String(minutes)} disabled={loading || importing || reviewing}
                  onClick={()=>setTime(String(minutes))}
                  className={'flex min-h-16 items-center justify-center gap-2 rounded-xl border px-2 font-semibold '+(time===String(minutes)?'border-bistro-action-primary bg-bistro-surface-warm text-bistro-action-primary':'border-bistro-border bg-white')}>
                  <Clock size={19} aria-hidden/><span>{minutes} min</span>
                </button>)}
              </div>
            </fieldset>}
            {!quick && <fieldset className="grid gap-2">
              <legend className="mb-2 text-base font-semibold">¿Qué querés cocinar?</legend>
              {(
                [
                  { id: 'named', label: 'Tengo un plato en mente', Icon: CookingPot },
                  { id: 'ingredients', label: 'Con los ingredientes que tengo', Icon: Package },
                  { id: 'surprise', label: 'Sorprendeme', Icon: Sparkles },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  disabled={loading || importing || reviewing}
                  aria-pressed={intent === id}
                  onClick={() => setIntent(id)}
                  className={
                    'flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm font-semibold ' +
                    (intent === id
                      ? 'border-bistro-action-primary bg-bistro-surface-warm text-bistro-action-primary'
                      : 'border-bistro-border bg-white')
                  }
                >
                  <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />
                  {label}
                </button>
              ))}
            </fieldset>}
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="recipe-people-count"
                className="text-sm font-semibold text-bistro-text-primary"
              >
                Comensales
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Quitar comensal"
                  disabled={loading || importing || reviewing || Number(peopleCount) <= 1}
                  onClick={() => {
                    servingsEdited.current = true;
                    setPeopleCount(String(Math.max(1, (Number(peopleCount) || 1) - 1)));
                  }}
                  className="grid h-11 w-11 place-items-center rounded-lg border border-bistro-border disabled:opacity-50"
                >
                  <Minus aria-hidden="true" className="h-4 w-4" />
                </button>
                <input
                  id="recipe-people-count"
                  name="peopleCount"
                  type="number"
                  min={1}
                  max={100}
                  step={1}
                  required
                  value={peopleCount}
                  disabled={loading || importing || reviewing}
                  onChange={(event) => {
                    servingsEdited.current = true;
                    setPeopleCount(event.target.value);
                  }}
                  className="h-11 w-16 text-center rounded-lg border border-bistro-border bg-white px-3 text-base focus-visible:outline-2 focus-visible:outline-bistro-action-primary"
                />
                <button
                  type="button"
                  aria-label="Añadir comensal"
                  disabled={loading || importing || reviewing || Number(peopleCount) >= 100}
                  onClick={() => {
                    servingsEdited.current = true;
                    setPeopleCount(String(Math.min(100, (Number(peopleCount) || 0) + 1)));
                  }}
                  className="grid h-11 w-11 place-items-center rounded-lg border border-bistro-border disabled:opacity-50"
                >
                  <Plus aria-hidden="true" className="h-4 w-4" />
                </button>
              </div>
            </div>
            {!quick && <>
            {intent === 'named' && (
              <label className="grid gap-1.5 text-sm font-semibold text-bistro-text-primary">
                Nombre de receta (opcional)
                <input
                  name="recipeName"
                  maxLength={200}
                  value={recipeName}
                  placeholder="Ej.: Pasta cremosa con verduras"
                  onChange={(e) => setRecipeName(e.target.value)}
                  className="min-h-12 w-full rounded-xl border border-bistro-border bg-white px-3 py-2 text-base font-normal text-bistro-text-primary focus-visible:outline-2 focus-visible:outline-bistro-action-primary"
                />
              </label>
            )}
            {intent === 'ingredients' && (
              <details
                className="group rounded-xl border border-bistro-border bg-bistro-page"
                open={Boolean(todayFields?.recipeName)}
              >
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-sm font-semibold text-bistro-action-primary [&::-webkit-details-marker]:hidden">
                  <span className="inline-flex items-center gap-2">
                    <SlidersHorizontal aria-hidden="true" className="h-4 w-4" />
                    Ponerle nombre a mi receta
                    {recipeName.trim() ? (
                      <span className="rounded-full bg-bistro-champagne px-2 py-0.5 text-xs text-bistro-text-primary">
                        Definido
                      </span>
                    ) : null}
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    className="h-4 w-4 transition-transform group-open:rotate-90"
                  />
                </summary>
                <div className="border-t border-bistro-border px-3 py-3">
                  <label className="grid gap-1.5 text-sm font-semibold text-bistro-text-primary">
                    Nombre de receta (opcional)
                    <input
                      name="recipeName"
                      maxLength={200}
                      value={recipeName}
                      placeholder="Ej.: Pasta cremosa con verduras"
                      onChange={(e) => setRecipeName(e.target.value)}
                      className="min-h-12 w-full rounded-xl border border-bistro-border bg-white px-3 py-2 text-base font-normal text-bistro-text-primary focus-visible:outline-2 focus-visible:outline-bistro-action-primary"
                    />
                  </label>
                </div>
              </details>
            )}
            {intent !== 'surprise' && (
              <label className="grid gap-2 text-sm font-semibold text-bistro-text-primary">
                {intent === 'ingredients' ? 'Quiero cocinar con (uno por línea)' : 'Quiero cocinar con (opcional; uno por línea)'}
                {intent === 'ingredients' && (
                  <span className="text-xs font-normal text-bistro-text-secondary">
                    Solo usaremos los ingredientes que indiques, incluidos agua, sal o aceite si los necesitás. Escribí los nombres, sin cantidades.
                  </span>
                )}
                <textarea
                  value={ingredients}
                  onChange={(e) => setIngredients(e.target.value)}
                  rows={2}
                  placeholder={'pollo\narroz\nzanahoria'}
                  className="min-h-24 w-full resize-y rounded-xl border border-bistro-border bg-bistro-page px-3 py-3 text-base font-normal leading-relaxed text-bistro-text-primary placeholder:text-bistro-text-secondary focus-visible:outline-2 focus-visible:outline-bistro-action-primary"
                />
                {todayFields ? (
                  <span className="text-xs font-normal text-bistro-text-secondary">
                    Ingredientes sugeridos para tu comida; todavía no se ha confirmado tu
                    inventario.
                  </span>
                ) : null}
              </label>
            )}
            {intent !== 'surprise' && (
              <PantryIngredientPicker
                value={ingredients}
                onChange={setIngredients}
                disabled={loading || importing || reviewing}
              />
            )}

            <div className="grid gap-3 border-t border-bistro-border pt-3 sm:grid-cols-2">
              <div>
                <label className="grid gap-1.5 text-sm font-semibold text-bistro-text-primary">
                  Restricciones (separadas por comas)
                  <input
                    value={restrictions}
                    aria-describedby="recipe-restrictions-hint"
                    placeholder="Ej.: sin gluten, sin leche"
                    onChange={(e) => setRestrictions(e.target.value)}
                    className="min-h-12 w-full rounded-xl border border-bistro-border bg-bistro-page px-3 py-2 text-base font-normal text-bistro-text-primary focus-visible:outline-2 focus-visible:outline-bistro-action-primary"
                  />
                </label>
                <p
                  id="recipe-restrictions-hint"
                  className="mt-1.5 text-xs leading-relaxed text-bistro-text-secondary"
                >
                  Separá con comas lo que querés evitar.
                </p>
              </div>

              <div>
                <label className="grid gap-1.5 text-sm font-semibold text-bistro-text-primary">
                  ¿De dónde tomamos ideas?
                  <select
                    aria-label="Modo"
                    value={mode}
                    onChange={(e) => setMode(e.target.value as 'free' | 'rag')}
                    disabled={loading || importing || reviewing}
                    className="min-h-12 w-full rounded-xl border border-bistro-border bg-bistro-page px-3 py-2 text-base font-normal text-bistro-text-primary focus-visible:outline-2 focus-visible:outline-bistro-action-primary"
                  >
                    <option value="rag">Libros de cocina (PDF)</option>
                    <option value="free">Ideas de CocinaCore sin libros</option>
                  </select>
                </label>
                <p className="mt-1.5 text-xs leading-relaxed text-bistro-text-secondary">
                  {mode === 'rag'
                    ? (libraryKind === 'catalog' ? 'CocinaCore consultará únicamente la selección del catálogo.' : 'Por defecto, CocinaCore consulta todas tus fuentes disponibles.')
                    : 'CocinaCore propondrá una receta según tu solicitud.'}
                </p>
                {mode === 'rag' && <div className="mt-3 grid gap-2">
                  <label className="grid gap-1.5 text-sm font-semibold">Fuente bibliográfica
                    <select aria-label="Fuente bibliográfica" value={libraryKind} disabled={loading || importing || reviewing} onChange={e => setLibraryKind(e.target.value as typeof libraryKind)} className="min-h-12 min-w-0 w-full rounded-xl border border-bistro-border bg-bistro-page px-3 text-base">
                      <option value="all">Automática · todos los libros disponibles</option>
                      <option value="global">Biblioteca general</option>
                      <option value="private">Mis libros privados</option>
                      <option value="book">Elegir un libro específico</option>
                      {(catalogHandoff.kind !== 'absent' || libraryKind === 'catalog') && <option value="catalog">Selección del catálogo</option>}
                    </select>
                  </label>
                  {libraryKind === 'book' && <>
                    {booksLoading ? <p role="status" className="text-sm">Cargando libros…</p> : booksError ? <div role="alert" className="text-sm">{booksError} <button type="button" onClick={()=>setCatalogReload(n=>n+1)} className="min-h-11 underline">Reintentar</button></div> : books.length ? <label className="grid gap-1.5 text-sm font-semibold">Libro
                      <select aria-label="Libro" value={bookKey} onChange={e=>setBookKey(e.target.value)} disabled={loading || importing || reviewing} className="min-h-12 min-w-0 w-full rounded-xl border border-bistro-border bg-bistro-page px-3 text-base">
                        <option value="">Elegí un libro</option>
                        {(['private','global'] as const).map(library => books.some(book=>book.library===library) && <optgroup key={library} label={library==='private'?'Mis libros':'Biblioteca general'}>
                          {books.filter(book=>book.library===library).map(book=><option key={book.id} value={library+':'+book.id}>{book.title}</option>)}
                        </optgroup>)}
                      </select>
                    </label> : <p className="text-sm">No hay libros disponibles para buscar en este momento.</p>}
                  </>}
                  {libraryKind === 'catalog' && (
                    <div className="space-y-2 rounded-xl border border-bistro-border bg-bistro-surface-warm p-3 text-sm">
                      {catalogHandoff.kind !== 'selected' ? (
                        <p role="alert">La selección no es válida. Elegí los libros desde la biblioteca.</p>
                      ) : catalogReady ? (
                        <>
                          <p className="font-semibold">Libros seleccionados ({books.length})</p>
                          <ul className="list-disc space-y-1 break-words pl-5">
                            {books.map((book) => <li key={book.id}>{book.title}</li>)}
                          </ul>
                        </>
                      ) : booksError ? (
                        <div role="alert">{booksError} <button type="button" onClick={() => setCatalogReload(n => n + 1)} className="min-h-11 underline">Reintentar</button></div>
                      ) : (
                        <p role="status">Verificando libros seleccionados…</p>
                      )}
                      <Link href="/library" className="inline-flex min-h-11 items-center font-semibold text-bistro-action-primary underline">Cambiar selección en la biblioteca</Link>
                    </div>
                  )}
                  <p className="text-xs text-bistro-text-secondary">{libraryKind==='all'?'Si no encontramos información relevante, CocinaCore podrá proponer una receta general.':'La búsqueda se limitará a la fuente elegida; no se cambiará automáticamente a otra.'}</p>
                </div>}
              </div>
            </div>

            <fieldset className="grid gap-2 rounded-xl border border-bistro-border p-3">
              <legend className="px-1 text-sm font-semibold">¿Cuánto tiempo tenés?</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  ['profile', 'Según mi perfil'],
                  ['15', '15 min'],
                  ['30', '30 min'],
                  ['45', '45 min'],
                  ['60', '60 min'],
                  ['120', '120 min'],
                  ['custom', 'Otro tiempo'],
                  ['none', 'Sin límite'],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    disabled={loading || importing || reviewing}
                    aria-pressed={time === value}
                    onClick={() => setTime(value)}
                    className={
                      'min-h-11 rounded-lg border px-2 text-sm font-semibold ' +
                      (time === value
                        ? 'border-bistro-action-primary bg-bistro-surface-warm text-bistro-action-primary'
                        : 'border-bistro-border bg-white')
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
              {time === 'custom' && (
                <label className="grid gap-1 text-sm">
                  Minutos (5 a 240)
                  <input
                    type="number"
                    min={5}
                    max={240}
                    step={1}
                    required
                    value={customTime}
                    onChange={(e) => setCustomTime(e.target.value)}
                    disabled={loading || importing || reviewing}
                    className="min-h-11 rounded-lg border border-bistro-border px-3 text-base"
                  />
                </label>
              )}
              <p className="text-xs text-bistro-text-secondary">
                Preferencia solo para esta receta. No cambia tu perfil ni garantiza la duración
                real.
              </p>
            </fieldset>
            </>}
            {quick && <div className="rounded-xl bg-bistro-page p-3 text-sm">
              <p className="font-semibold">Usaremos tu despensa y perfil culinario</p>
              <p className="mt-1 text-bistro-text-secondary">Priorizamos las existencias registradas. Te avisaremos qué ingredientes revisar.</p>
            </div>}
            <button
              type="submit"
              disabled={loading || importing || reviewing || (mode==='rag' && libraryKind==='book' && (!bookKey || booksLoading || !!booksError)) || (mode==='rag' && libraryKind==='catalog' && !catalogReady)}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-bistro-action-primary px-5 py-3 text-base font-bold text-white transition-colors hover:bg-bistro-action-primary-hover disabled:opacity-60 sm:w-fit"
            >
              <Sparkles aria-hidden="true" className="h-5 w-5" />
              {loading ? (quick ? 'Buscando una receta…' : 'Generando...') : quick ? 'Encontrar comida rápida' : 'Generar receta'}
            </button>

            <p className="-mt-2 text-xs leading-relaxed text-bistro-text-secondary">
              Antes de guardar, vas a poder revisar y corregir la receta que se genere.
            </p>
          </form>
        </section>

        {loading && (
          <GenerationWaiting title="Buscando una receta"
            description="Estamos preparando una propuesta para ti."
            labels={['Receta', 'Ingredientes', 'Preparación']} />
        )}

        {error ? (
          <p className="mt-4 rounded-xl border border-bistro-danger/30 bg-bistro-danger/10 px-3 py-2 text-sm text-bistro-danger">
            {error}
          </p>
        ) : null}

        {result ? (
          <div
            className="mt-5 min-w-0 rounded-2xl border border-bistro-border bg-white p-4 shadow-sm sm:p-6"
            role="region"
            id={quick ? "quick-recipe-result" : undefined}
            tabIndex={quick ? -1 : undefined}
            aria-label="Receta generada"
          >
            <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-bistro-action-primary">
              <Sparkles aria-hidden="true" className="h-4 w-4" /> Propuesta de receta
            </div>
            <h2 ref={resultHeading} tabIndex={-1} className="font-bistro-heading text-2xl font-semibold leading-snug">
              {result.title}
            </h2>
            {quick && result.estimatedTotalMinutes !== undefined && <div className="mt-3 grid gap-2">
              <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-bistro-action-primary"><Clock size={19} aria-hidden/> {result.estimatedTotalMinutes} min estimados · {result.servings} comensales</div>
              <div className="rounded-xl bg-bistro-page p-3 text-sm">
                {result.ingredientsToCheck?.length ? <><strong>Comprueba estos ingredientes</strong><p className="mt-1">{result.ingredientsToCheck.join(', ')}</p></> : result.ingredientsToCheck ? <strong>Ingredientes cubiertos según tu inventario registrado</strong> : <strong>Comprueba los ingredientes en tu despensa</strong>}
                <p className="mt-1 text-xs text-bistro-text-secondary">Confirma las cantidades y la conservación antes de cocinar. El tiempo es una estimación.</p>
              </div>
            </div>}
            <p className="mt-2 text-xs text-bistro-text-secondary">
              Propuesta generada por CocinaCore: revisa que todos los ingredientes de la preparación
              estén en la lista, sus cantidades y las etiquetas antes de guardar o cocinar. No
              certifica ausencia de alérgenos ni de contaminación cruzada.
            </p>
            {result.preparation ? (
              <GeneratedCooking
                key={result.recipeHistoryId ?? result.preparation}
                historyId={result.recipeHistoryId}
                preparation={result.preparation}
                ingredients={result.structuredIngredients}
                summary={<pre className="mt-4 max-w-full whitespace-pre-wrap break-words rounded-xl bg-bistro-page p-4 font-sans text-sm leading-relaxed [overflow-wrap:anywhere]">
              {result.recipe}
            </pre>}
              />
            ) : <pre className="mt-4 max-w-full whitespace-pre-wrap break-words rounded-xl bg-bistro-page p-4 font-sans text-sm leading-relaxed [overflow-wrap:anywhere]">
              {result.recipe}
            </pre>}

            {result.recipeHistoryId ? (
              <div className="mt-4 grid gap-2">
                {!importedRecipe && reviewing ? (
                  <RecipeEditor
                    key={result.recipeHistoryId}
                    initial={draftFromImport(
                      buildRecipeImportPayload({
                        title: result.title,
                        instructions: result.recipe,
                        preparation: result.preparation,
                        servings: result.servings,
                        structuredIngredients: result.structuredIngredients,
                        recipeHistoryId: result.recipeHistoryId,
                      })
                    )}
                    saving={importing}
                    saveLabel="Confirmar y guardar"
                    onSave={(draft) => void onImport(draft)}
                    onCancel={() => {
                      if (!importLock.current) setReviewing(false);
                    }}
                  />
                ) : !importedRecipe ? (
                  <button
                    type="button"
                    onClick={() => setReviewing(true)}
                    disabled={importing}
                    className="min-h-12 w-full rounded-xl bg-bistro-action-primary px-4 py-3 font-semibold text-white disabled:opacity-60 sm:w-fit"
                  >
                    {importing ? 'Importando...' : 'Importar al recetario'}
                  </button>
                ) : (
                  <p role="status" className="text-sm text-bistro-success">
                    Receta importada.{' '}
                    <Link
                      href={`/recipes/${importedRecipe.id}`}
                      className="font-semibold underline"
                    >
                      Ver en el recetario
                    </Link>
                  </p>
                )}
                {importError ? (
                  <p role="alert" className="text-sm text-bistro-danger">
                    {importError}
                  </p>
                ) : null}
                {importedRecipe && importedRecipe.duplicates > 0 ? (
                  <p role="status" className="text-sm text-bistro-text-secondary">
                    Hay recetas con títulos similares en tu recetario; la receta igualmente fue
                    importada.
                  </p>
                ) : null}
              </div>
            ) : null}

            {result.missingDocumentContext ? (
              <p className="mt-4 text-sm text-bistro-text-secondary">
                No se encontró contexto documental relevante para esta receta.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </main>
  );
}
