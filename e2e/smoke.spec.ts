// Clicks a known POI in Helsinki on official Standard and checks the card,
// the highlight and the requests the plugin makes.
import { expect, test, type Page } from '@playwright/test';

// Places that Search Box and Places both know, checked by hand. Label
// collision differs between GL versions and window sizes, so the test clicks
// whichever is drawn.
const POIS = ['Hotel Finn', 'Belge Bar & Bistro'];
const AT = '#16/60.16839/24.93864';

type DemoWindow = typeof globalThis & {
  map: import('mapbox-gl').Map;
  places: unknown;
};

/** The first of these POIs that's drawn, and where, once the map has settled. */
async function findPoi(page: Page, names: string[]): Promise<{ name: string; x: number; y: number }> {
  const handle = await page.waitForFunction((names) => {
    const w = window as unknown as DemoWindow;
    if (!w.map || !w.places || !w.map.loaded()) return null;
    const drawn = w.map.queryRenderedFeatures({ target: { featuresetId: 'poi', importId: 'basemap' } } as never);
    for (const name of names) {
      const f = drawn.find((x) => x.properties?.name === name);
      if (!f || f.geometry.type !== 'Point') continue;
      const p = w.map.project(f.geometry.coordinates as [number, number]);
      const box = w.map.getCanvas().getBoundingClientRect();
      return { name, x: box.left + p.x, y: box.top + p.y };
    }
    return null;
  }, names, { timeout: 30_000, polling: 250 });
  return (await handle.jsonValue())!;
}

test('clicking a POI opens its card with one Details request', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  const calls = { search: 0, details: 0 };
  page.on('request', (r) => {
    if (r.url().includes('/search/searchbox/v1/forward')) calls.search++;
    if (r.url().includes('/places/v1/details/retrieve/')) calls.details++;
  });

  await page.goto(`/${AT}`);
  const point = await findPoi(page, POIS);
  await page.mouse.click(point.x, point.y);

  const card = page.getByRole('dialog');
  // Places may name it more fully ("Belge Bar & Bistro Helsinki"), so match its first word.
  await expect(card.getByRole('heading')).toContainText(point.name.split(' ')[0], { timeout: 15_000 });
  await expect(card.getByRole('link', { name: 'Suggest an edit' })).toBeVisible();
  expect(calls.details).toBe(1);
  expect(calls.search).toBeGreaterThanOrEqual(1);
  expect(calls.search).toBeLessThanOrEqual(2);

  // The selected POI is drawn as a highlighted copy on official Standard.
  // GL builds the copy's tile in a worker, so on a slow CI browser it can
  // land a moment after the card.
  await expect.poll(() => page.evaluate(() => {
    const w = window as unknown as DemoWindow;
    return w.map.queryRenderedFeatures({ target: { featuresetId: 'copies', importId: 'mbx-places-highlight' } } as never).length;
  }), { timeout: 5_000 }).toBe(1);

  // Clicking the open place again makes no requests.
  const before = { ...calls };
  await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(1000);
  expect(calls).toEqual(before);
  await expect(card).toBeVisible();

  // Escape closes the card.
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();

  expect(errors).toEqual([]);
});
