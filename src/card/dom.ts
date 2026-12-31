// Tiny DOM helpers. Text is always added as text nodes; only static SVG strings use innerHTML.

type Attrs = Record<string, unknown> | null | undefined;
type Kid = Node | string | number | null | undefined | false | Kid[];

export function h(tag: string, attrs?: Attrs, ...kids: Kid[]): HTMLElement {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = String(v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v as EventListener);
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of (kids as unknown[]).flat(Infinity) as (Node | string | number | null | undefined | false)[]) {
    if (kid == null || kid === false) continue;
    node.append(kid instanceof Node ? kid : String(kid));
  }
  return node;
}

export function row(icon: string | null, content: Kid): HTMLElement {
  const iconEl = h('span', { class: 'mbx-poi-icon' });
  if (icon) iconEl.innerHTML = icon; // static SVG strings only
  return h('li', null, iconEl, h('span', null, content));
}

export function humanize(s: unknown): string {
  if (!s) return '';
  const t = String(s).replace(/_/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function safeUrl(u: unknown): string | null {
  try {
    const url = new URL(String(u));
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch { return null; }
}

export const ICONS = {
  address: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5a4.5 4.5 0 0 0-4.5 4.5c0 3.2 4.5 8.5 4.5 8.5s4.5-5.3 4.5-8.5A4.5 4.5 0 0 0 8 1.5Zm0 6.2a1.7 1.7 0 1 1 0-3.4 1.7 1.7 0 0 1 0 3.4Z"/></svg>',
  phone: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.6 1.8 6.4 4c.3.4.3 1-.1 1.4l-.9.9a8 8 0 0 0 4.3 4.3l.9-.9c.4-.4 1-.4 1.4-.1l2.2 1.8c.4.3.5 1 .1 1.4l-1 1c-.6.6-1.5.8-2.3.5A12.4 12.4 0 0 1 1.7 5.1c-.3-.8-.1-1.7.5-2.3l1-1c.4-.4 1-.3 1.4 0Z"/></svg>',
  web: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm4.9 6h-2.2a10 10 0 0 0-1-4.2 5 5 0 0 1 3.2 4.2ZM8 3.1c.6.8 1.1 2.4 1.2 4.4H6.8C6.9 5.5 7.4 3.9 8 3.1Zm-1.7.2a10 10 0 0 0-1 4.2H3.1a5 5 0 0 1 3.2-4.2ZM3.1 8.5h2.2a10 10 0 0 0 1 4.2 5 5 0 0 1-3.2-4.2ZM8 12.9c-.6-.8-1.1-2.4-1.2-4.4h2.4c-.1 2-.6 3.6-1.2 4.4Zm1.7-.2a10 10 0 0 0 1-4.2h2.2a5 5 0 0 1-3.2 4.2Z"/></svg>',
  close: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.2 3.1 8 6.9l3.8-3.8 1.1 1.1L9.1 8l3.8 3.8-1.1 1.1L8 9.1l-3.8 3.8-1.1-1.1L6.9 8 3.1 4.2z"/></svg>',
};
