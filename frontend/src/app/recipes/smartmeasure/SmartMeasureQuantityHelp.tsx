'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { recipeMeasureInput } from '@/lib/smartmeasure/recipe-measure';

const MeasurePanel = dynamic(() => import('./RecipeMeasurePanel'), { ssr: false });

export default function SmartMeasureQuantityHelp({ name, quantity, unit, context }: {
  name: string;
  quantity: string | null | undefined;
  unit: string | null | undefined;
  context: 'pantry' | 'shopping' | 'budget';
}) {
  const [open, setOpen] = useState(false);
  const input = recipeMeasureInput({ name, quantity, unit });
  if (!input) return null;
  return <div className="grid min-w-0 gap-2">
    <button type="button" aria-expanded={open} aria-label={'Estimar gramos de ' + name}
      onClick={() => setOpen(value => !value)}
      className="min-h-11 justify-self-start text-left text-sm font-semibold text-bistro-action-primary underline">
      {open ? 'Cerrar estimación' : 'Estimar gramos'}
    </button>
    {open && <MeasurePanel key={name + ':' + unit} name={name} original={{ name, quantity, unit }} input={input} context={context} />}
  </div>;
}
