// The demo's side panel: what the plugin is, a hello world to copy, and a slot
// for the demo controls. On narrow screens it opens from an "About" button.

const REPO = 'https://github.com/willwhite/mapbox-gl-places';

const INSTALL = 'npm install mapbox-gl mapbox-gl-places';

const HELLO = `import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import MapboxPlaces from 'mapbox-gl-places';

const map = new mapboxgl.Map({
  container: 'map',
  accessToken: 'YOUR_PUBLIC_TOKEN',
  style: 'mapbox://styles/mapbox/standard',
});

map.addControl(new MapboxPlaces());`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

/** A code block with a header: what it is, and a copy button. */
function code(text: string, label: string, title: string): HTMLElement {
  const copy = el('button', { type: 'button', className: 'demo-copy', textContent: 'Copy' });
  copy.setAttribute('aria-label', `Copy ${label}`);
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(text);
      copy.textContent = 'Copied';
    } catch {
      copy.textContent = 'Select and copy';
    }
    setTimeout(() => { copy.textContent = 'Copy'; }, 1500);
  };
  const head = el('div', { className: 'demo-code-head' }, el('span', { textContent: title }), copy);
  return el('div', { className: 'demo-code' }, head, el('pre', {}, el('code', { textContent: text })));
}

const link = (text: string, href: string) => el('a', { href, textContent: text, target: '_blank', rel: 'noopener' });

/**
 * Adds the side panel to the page and returns the element the demo controls
 * go in. Call before creating the map, so the map is sized next to it.
 */
export function aboutPanel(): HTMLElement {
  const controls = el('div', { className: 'demo-controls' });

  const close = el('button', { type: 'button', className: 'demo-close', textContent: '×' });
  close.setAttribute('aria-label', 'Close about');

  const side = el('aside', { className: 'demo-side', id: 'demo-about' },
    el('div', { className: 'demo-head' },
      el('h1', { textContent: 'mapbox-gl-places' }),
      close),
    el('p', { className: 'demo-lead', textContent: 'Click a place on the map to open its card.' }),
    el('p', {}, 'A plugin for Mapbox GL JS that adds place cards to ',
      link('Mapbox Standard', 'https://docs.mapbox.com/map-styles/standard/guides/'),
      ' maps, with details from the Mapbox Places API: address, phone, website, hours and photos.'),
    el('p', { className: 'demo-note', textContent: 'Unofficial: a personal project, not a Mapbox product.' }),

    el('h2', { textContent: 'Set it up' }),
    code(INSTALL, 'the install command', 'Terminal'),
    code(HELLO, 'the example', 'JavaScript'),
    el('p', { className: 'demo-small' },
      'Use a public token. Each card makes billable Search Box and Places requests with it. See ',
      link('billing and options', `${REPO}#billing-and-token-scopes`), '.'),

    el('h2', { textContent: 'Try it' }),
    controls,

    el('p', { className: 'demo-links' }, link('GitHub', REPO), ' · ', link('README', `${REPO}#readme`)),
  );

  const open = el('button', { type: 'button', className: 'demo-open', textContent: 'About' });
  open.setAttribute('aria-controls', 'demo-about');
  open.setAttribute('aria-expanded', 'false');
  const setOpen = (on: boolean) => {
    document.body.classList.toggle('demo-about-open', on);
    open.setAttribute('aria-expanded', String(on));
    (on ? close : open).focus();
  };
  open.onclick = () => setOpen(true);
  close.onclick = () => setOpen(false);
  side.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('demo-about-open')) setOpen(false); });

  document.body.prepend(side, open);
  return controls;
}
