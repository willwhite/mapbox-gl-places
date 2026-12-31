import { describe, expect, it } from 'vitest';
import { classifyPoi, pickStandardImport } from '../src/logic/poi.ts';
import { resolveTheme, themeFromPreset } from '../src/logic/theme.ts';

describe('classifyPoi', () => {
  it('recognises places with a mapbox_id', () => {
    expect(classifyPoi({ mapbox_id: 'dXJu', group: 'poi', name: 'Cafe' })).toBe('with-id');
    expect(classifyPoi({ mapbox_id: 'dXJu' })).toBe('with-id');
  });

  it('recognises Standard POIs without mapbox_id (found through Search Box)', () => {
    expect(classifyPoi({ group: 'poi', name: 'Cafe', class: 'food_and_drink' })).toBe('without-id');
    expect(classifyPoi({ group: 'poi', mapbox_id: '' })).toBe('without-id');
  });

  it('ignores transit, airports, natural points and empty input', () => {
    expect(classifyPoi({ group: 'transit', name: 'Kamppi' })).toBe('other');
    expect(classifyPoi({ group: 'airport', name: 'HEL' })).toBe('other');
    expect(classifyPoi({ group: 'natural-point', name: 'Peak' })).toBe('other');
    expect(classifyPoi(null)).toBe('other');
    expect(classifyPoi(undefined)).toBe('other');
  });
});

describe('theme', () => {
  it('maps Standard light presets to card themes', () => {
    expect(themeFromPreset('day')).toBe('light');
    expect(themeFromPreset('dawn')).toBe('light');
    expect(themeFromPreset('dusk')).toBe('dark');
    expect(themeFromPreset('night')).toBe('dark');
    expect(themeFromPreset(undefined)).toBe(null);
    expect(themeFromPreset('neon')).toBe(null);
  });

  it('resolves the theme option', () => {
    expect(resolveTheme('map', () => 'night')).toBe('dark');
    expect(resolveTheme('map', () => 'day')).toBe('light');
    expect(resolveTheme('light', () => 'night')).toBe('light');
    expect(resolveTheme('dark', () => 'day')).toBe('dark');
    expect(resolveTheme('system', () => 'night')).toBe(null);
  });

  it('follows the system when the map has no lightPreset', () => {
    expect(resolveTheme('map', () => { throw new Error('no import'); })).toBe(null);
    expect(resolveTheme('map', () => undefined)).toBe(null);
  });
});

describe('pickStandardImport', () => {
  const has = (...ids: string[]) => (id: string) => ids.includes(id);
  it('prefers basemap', () => {
    expect(pickStandardImport(['other', 'basemap'], has('other', 'basemap'))).toBe('basemap');
  });
  it('finds Standard under another id', () => {
    expect(pickStandardImport(['mine', 'standard'], has('standard'))).toBe('standard');
  });
  it('skips a basemap import without POIs', () => {
    expect(pickStandardImport(['basemap', 'std'], has('std'))).toBe('std');
  });
  it('returns null when no import has POIs', () => {
    expect(pickStandardImport(['basemap'], has())).toBeNull();
  });
});
