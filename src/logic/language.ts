// Which language to ask Search Box for, so its names match the tile's.
// Standard's featureset gives the local name ("Kampin kappeli"); Search Box
// answers in English unless asked ("Kamppi Chapel").

/**
 * Main languages by ISO 3166-1 alpha-2 country code, most used first. Countries
 * missing here fall back to English, which is also what Search Box does.
 */
const LANGUAGES: Record<string, string[]> = {
  at: ['de'], be: ['fr', 'nl', 'de'], bg: ['bg'], br: ['pt'], ch: ['de', 'fr', 'it'],
  cl: ['es'], cn: ['zh'], co: ['es'], cz: ['cs'], de: ['de'], dk: ['da'], ee: ['et'],
  es: ['es', 'ca'], fi: ['fi', 'sv'], fr: ['fr'], gr: ['el'], hr: ['hr'], hu: ['hu'],
  id: ['id'], il: ['he'], it: ['it'], jp: ['ja'], kr: ['ko'], lt: ['lt'], lu: ['fr', 'de'],
  lv: ['lv'], mx: ['es'], nl: ['nl'], no: ['nb'], pe: ['es'], pl: ['pl'], pt: ['pt'],
  ro: ['ro'], rs: ['sr'], ru: ['ru'], se: ['sv'], si: ['sl'], sk: ['sk'], th: ['th'],
  tr: ['tr'], tw: ['zh'], ua: ['uk'], ar: ['es'], ca: ['en', 'fr'], vn: ['vi'],
};

/** The local languages for a country, or [] if unknown or English-speaking. */
export function localLanguages(countryCode: string | null | undefined): string[] {
  return LANGUAGES[(countryCode ?? '').toLowerCase()]?.filter((l) => l !== 'en') ?? [];
}

/**
 * The Search Box `language` value: local languages first, then English, so a
 * name comes back in the first language that has one. Max 3 languages.
 */
export function searchLanguage(countryCode: string | null | undefined): string {
  return [...localLanguages(countryCode), 'en'].slice(0, 3).join(',');
}
