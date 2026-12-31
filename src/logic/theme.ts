// Card theme resolution. Pure: the caller reads the map's lightPreset.

export type ThemeOption = 'map' | 'light' | 'dark' | 'system';
/** null means "follow the system" (prefers-color-scheme). */
export type ResolvedTheme = 'light' | 'dark' | null;

/** Standard's light presets: dusk and night read as dark. Unknown values return null. */
export function themeFromPreset(preset: unknown): ResolvedTheme {
  if (preset === 'dusk' || preset === 'night') return 'dark';
  if (preset === 'dawn' || preset === 'day') return 'light';
  return null;
}

export function resolveTheme(option: ThemeOption, readPreset: () => unknown): ResolvedTheme {
  if (option === 'light' || option === 'dark') return option;
  if (option === 'system') return null;
  let preset: unknown;
  try { preset = readPreset(); } catch { preset = undefined; } // no Standard import: follow the system
  return themeFromPreset(preset);
}
