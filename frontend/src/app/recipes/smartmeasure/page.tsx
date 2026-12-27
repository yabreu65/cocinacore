import type { Metadata } from 'next';
import SmartMeasureCalculator from './SmartMeasureCalculator';

export const metadata: Metadata = { title: 'SmartMeasure | CocinaCore' };

export default function SmartMeasurePage() {
  return <SmartMeasureCalculator />;
}
