/** A tiny typed event emitter. */
export class Evented<Events extends Record<string, unknown>> {
  private listeners: { [K in keyof Events]?: Set<(e: Events[K]) => void> } = {};

  on<K extends keyof Events>(type: K, fn: (e: Events[K]) => void): this {
    (this.listeners[type] ??= new Set()).add(fn);
    return this;
  }

  off<K extends keyof Events>(type: K, fn: (e: Events[K]) => void): this {
    this.listeners[type]?.delete(fn);
    return this;
  }

  once<K extends keyof Events>(type: K, fn: (e: Events[K]) => void): this {
    const wrap = (e: Events[K]) => { this.off(type, wrap); fn(e); };
    return this.on(type, wrap);
  }

  protected fire<K extends keyof Events>(type: K, e: Events[K]): void {
    for (const fn of [...(this.listeners[type] ?? [])]) {
      try { fn(e); } catch (err) { console.error(err); }
    }
  }
}
