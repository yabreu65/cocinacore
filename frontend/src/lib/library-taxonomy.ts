// Read-only presentation taxonomy. Stored metadata remains authoritative and is never rewritten.
export const REGIONS = [
  {
    id: 'latin-america-caribbean',
    label: 'América Latina y el Caribe',
    aliases: [
      'América Latina',
      'Latinoamérica',
      'Caribe',
      'Sudamérica',
      'América del Sur',
      'Centroamérica',
      'Andes',
    ],
  },
  { id: 'mediterranean', label: 'Mediterráneo', aliases: ['Mediterránea', 'Cocina mediterránea'] },
  { id: 'europe', label: 'Europa', aliases: ['Europea'] },
  { id: 'asia', label: 'Asia', aliases: ['Asiática'] },
  {
    id: 'middle-east-north-africa',
    label: 'Medio Oriente y norte de África',
    aliases: ['Medio Oriente', 'Oriente Medio', 'Norte de África', 'Magreb'],
  },
  { id: 'north-america', label: 'América del Norte', aliases: ['Norteamérica'] },
  { id: 'sub-saharan-africa', label: 'África subsahariana', aliases: [] },
  { id: 'oceania', label: 'Oceanía', aliases: [] },
  { id: 'international', label: 'Internacional', aliases: ['Cocina internacional', 'Mundial'] },
  { id: 'unclassified', label: 'Por clasificar', aliases: [] },
] as const;

export const SPECIALTIES = [
  { id: 'bread', label: 'Panadería y masas', aliases: ['Panadería', 'Pan', 'Masas'] },
  {
    id: 'pastry',
    label: 'Repostería y pastelería',
    aliases: ['Repostería', 'Pastelería', 'Postres'],
  },
  { id: 'sauces', label: 'Salsas y fondos', aliases: ['Salsas', 'Fondos'] },
  {
    id: 'meat-fish',
    label: 'Carnes, aves y pescados',
    aliases: ['Carnes', 'Aves', 'Pescados', 'Mariscos'],
  },
  { id: 'quick', label: 'Ensaladas y comidas rápidas', aliases: ['Ensaladas', 'Comidas rápidas'] },
  {
    id: 'techniques',
    label: 'Ciencia y técnicas culinarias',
    aliases: ['Técnicas culinarias', 'Ciencia culinaria', 'Gastronomía molecular'],
  },
  {
    id: 'fermentation',
    label: 'Fermentación y conservación',
    aliases: ['Fermentación', 'Conservación'],
  },
  {
    id: 'plating',
    label: 'Emplatado y presentación',
    aliases: ['Emplatado', 'Presentación de platos'],
  },
  { id: 'cookbooks', label: 'Recetarios personales', aliases: ['Recetario personal'] },
] as const;

export type RegionId = (typeof REGIONS)[number]['id'];
export type SpecialtyId = (typeof SPECIALTIES)[number]['id'];
export type BookClassification = {
  regions: RegionId[];
  country: string | null;
  specialties: SpecialtyId[];
};

export const normalizeTaxonomy = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');

function matchesAlias(
  value: string,
  option: { id: string; label: string; aliases: readonly string[] }
) {
  return [option.id, option.label, ...option.aliases].some(
    (alias) => normalizeTaxonomy(alias) === value
  );
}

// Explicit country metadata can resolve overlapping areas, not an unknown primary
// region. This is a curated overlap list, not a geopolitical classification of every country.
const OVERLAPS: { country: string; aliases?: string[]; regions: RegionId[] }[] = [
  { country: 'España', regions: ['mediterranean', 'europe'] },
  { country: 'Francia', regions: ['mediterranean', 'europe'] },
  { country: 'Italia', regions: ['mediterranean', 'europe'] },
  { country: 'Grecia', regions: ['mediterranean', 'europe'] },
  { country: 'Croacia', regions: ['mediterranean', 'europe'] },
  { country: 'Malta', regions: ['mediterranean', 'europe'] },
  { country: 'Turquía', regions: ['mediterranean', 'middle-east-north-africa', 'asia', 'europe'] },
  { country: 'Marruecos', regions: ['mediterranean', 'middle-east-north-africa'] },
  { country: 'Argelia', regions: ['mediterranean', 'middle-east-north-africa'] },
  { country: 'Túnez', regions: ['mediterranean', 'middle-east-north-africa'] },
  { country: 'Egipto', regions: ['mediterranean', 'middle-east-north-africa'] },
  { country: 'Líbano', regions: ['mediterranean', 'middle-east-north-africa', 'asia'] },
  { country: 'México', regions: ['latin-america-caribbean', 'north-america'] },
];

export function classifyBook(metadata: {
  region?: string | null;
  country?: string | null;
  style?: string | null;
  tags?: readonly string[] | null;
}): BookClassification {
  const rawRegion = normalizeTaxonomy(metadata.region ?? '');
  const primary = REGIONS.find((option) => matchesAlias(rawRegion, option))?.id ?? 'unclassified';
  const rawCountry = metadata.country?.trim() || null;
  const overlap =
    rawCountry &&
    OVERLAPS.find((entry) =>
      [entry.country, ...(entry.aliases ?? [])].some(
        (country) => normalizeTaxonomy(country) === normalizeTaxonomy(rawCountry)
      )
    );
  const regions: RegionId[] = [primary];
  if (overlap && overlap.regions.includes(primary)) {
    regions.push(...overlap.regions.filter((region) => region !== primary));
  }
  const terms = [metadata.style ?? '', ...(metadata.tags ?? [])].map(normalizeTaxonomy);
  const specialties = SPECIALTIES.filter((option) =>
    terms.some((term) => matchesAlias(term, option))
  ).map((option) => option.id);
  return { regions, country: overlap ? overlap.country : rawCountry, specialties };
}

export function regionLabel(id: RegionId) {
  return REGIONS.find((option) => option.id === id)!.label;
}
export function specialtyLabel(id: SpecialtyId) {
  return SPECIALTIES.find((option) => option.id === id)!.label;
}
