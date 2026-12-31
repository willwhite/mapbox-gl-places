// Clicks a known POI in Helsinki on official Standard and checks the card,
// the highlight and the requests the plugin makes.
import { expect, test, type Page } from '@playwright/test';

// Places that Search Box and Places both know, checked by hand. Label
// collision differs between GL versions and window sizes, so the test clicks
// whichever is drawn.
const POIS = ['Hotel Finn', 'Belge Bar & Bistro'];
const AT = '#map=16/60.16839/24.93864';

/** The fragment parameter the permalink writes. */
const placeIn = (href: string) => new URLSearchParams(new URL(href).hash.slice(1)).get('place');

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

  // The card is in the URL, for the permalink, until it closes.
  await expect.poll(() => placeIn(page.url())).toBeTruthy();
  expect(page.url()).toContain('#map=');

  // Escape closes the card.
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  expect(placeIn(page.url())).toBeNull();
  expect(page.url()).toContain('#map=');

  expect(errors).toEqual([]);
});

test('a link with place= in the fragment opens the card and highlights the POI', async ({ page, context }) => {
  // Get a link the way a visitor would: click a POI and copy the URL.
  await page.goto(`/${AT}`);
  const point = await findPoi(page, POIS);
  await page.mouse.click(point.x, point.y);
  await expect(page.getByRole('dialog').getByRole('heading')).toContainText(point.name.split(' ')[0], { timeout: 15_000 });
  // The heading shows the tile's name at once; the id lands when details do.
  await expect.poll(() => placeIn(page.url()), { timeout: 15_000 }).toBeTruthy();
  const link = page.url();

  const other = await context.newPage();
  const errors: string[] = [];
  other.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  other.on('pageerror', (e) => errors.push(e.message));
  const calls = { search: 0, details: 0 };
  other.on('request', (r) => {
    if (r.url().includes('/search/searchbox/v1/forward')) calls.search++;
    if (r.url().includes('/places/v1/details/retrieve/')) calls.details++;
  });
  // The place overrules the view in the hash: open it zoomed out, about
  // 750 m west, where the place would be off the map.
  const url = new URL(link);
  url.hash = `#map=14/60.16839/24.925&place=${placeIn(link)}`;
  await other.goto(url.href);

  const card = other.getByRole('dialog');
  await expect(card.getByRole('heading')).toContainText(point.name.split(' ')[0], { timeout: 15_000 });
  await expect.poll(() => other.evaluate(() => {
    const w = window as unknown as DemoWindow;
    return w.map.queryRenderedFeatures({ target: { featuresetId: 'copies', importId: 'mbx-places-highlight' } } as never).length;
  }), { timeout: 10_000 }).toBe(1);
  expect(calls).toEqual({ search: 0, details: 1 });
  // The map moved to show it, at the plugin's zoom.
  const view = await other.evaluate(() => {
    const m = (window as unknown as DemoWindow).map;
    return { zoom: m.getZoom(), lng: m.getCenter().lng };
  });
  expect(view.zoom).toBe(17);
  expect(view.lng).toBeGreaterThan(24.935);

  // Clicking the highlighted POI doesn't open it again. The original is
  // hidden under its copy, so click where the copy is drawn.
  const copy = await other.evaluate(() => {
    const w = window as unknown as DemoWindow;
    const [f] = w.map.queryRenderedFeatures({ target: { featuresetId: 'copies', importId: 'mbx-places-highlight' } } as never);
    const p = w.map.project((f.geometry as GeoJSON.Point).coordinates as [number, number]);
    const box = w.map.getCanvas().getBoundingClientRect();
    return { x: box.left + p.x, y: box.top + p.y };
  });
  await other.mouse.click(copy.x, copy.y);
  await other.waitForTimeout(1000);
  expect(calls).toEqual({ search: 0, details: 1 });

  expect(errors).toEqual([]);
});
