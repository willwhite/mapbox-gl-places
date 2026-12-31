import css from './styles.css?inline';
import { h } from './dom.ts';

const STYLE_ID = 'mbx-places-css';

/** Adds the card CSS once per document. Override the --mbx-places-* variables to theme. */
export function injectStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  document.head.appendChild(h('style', { id: STYLE_ID }, css));
}
