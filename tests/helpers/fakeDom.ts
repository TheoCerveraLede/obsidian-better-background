// tests/helpers/fakeDom.ts

export type EventListener = (event: { type: string }) => void;

class FakeClassList {
  private owner: FakeElement;
  private set = new Set<string>();

  constructor(owner: FakeElement) {
    this.owner = owner;
  }

  syncFromString(className: string): void {
    this.set = new Set(className.split(/\s+/).filter(Boolean));
  }

  toString(): string {
    return Array.from(this.set).join(" ");
  }

  add(...tokens: string[]): void {
    for (const token of tokens) {
      if (token) this.set.add(token);
    }
  }

  remove(...tokens: string[]): void {
    for (const token of tokens) {
      this.set.delete(token);
    }
  }

  contains(token: string): boolean {
    return this.set.has(token);
  }
}

class FakeStyle {
  private props = new Map<string, string>();

  setProperty(name: string, value: string): void {
    this.props.set(name, value);
  }

  getPropertyValue(name: string): string {
    return this.props.get(name) ?? "";
  }

  removeProperty(name: string): void {
    this.props.delete(name);
  }
}

export class FakeElement {
  tagName: string;
  id = "";
  ownerDocument: FakeDocument;
  parentElement: FakeElement | null = null;
  children: FakeElement[] = [];
  dataset: Record<string, string> = {};
  classList: FakeClassList;
  style = new FakeStyle();
  cssStyles: Record<string, string> = {};
  textContent: string | null = null;
  clientWidth = 1280;
  clientHeight = 720;
  private listeners = new Map<string, Set<{ cb: EventListener; once: boolean }>>();

  constructor(tagName: string, ownerDocument: FakeDocument) {
    this.tagName = tagName.toUpperCase();
    this.ownerDocument = ownerDocument;
    this.classList = new FakeClassList(this);
  }

  get className(): string {
    return this.classList.toString();
  }

  set className(value: string) {
    this.classList.syncFromString(value);
  }

  get isConnected(): boolean {
    let curr: FakeElement | null = this;
    while (curr) {
      if (curr === this.ownerDocument.documentElement) return true;
      curr = curr.parentElement;
    }
    return false;
  }

  setCssStyles(styles: Record<string, string>): void {
    Object.assign(this.cssStyles, styles);
    for (const [k, v] of Object.entries(styles)) {
      this.style.setProperty(k, v);
    }
  }

  appendChild<T extends FakeElement>(child: T): T {
    if (child.parentElement) {
      child.remove();
    }
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  prepend<T extends FakeElement>(child: T): void {
    if (child.parentElement) {
      child.remove();
    }
    child.parentElement = this;
    this.children.unshift(child);
  }

  insertAdjacentElement(position: "beforebegin", el: FakeElement): FakeElement | null {
    if (position !== "beforebegin" || !this.parentElement) return null;
    if (el.parentElement) el.remove();
    const idx = this.parentElement.children.indexOf(this);
    el.parentElement = this.parentElement;
    this.parentElement.children.splice(idx, 0, el);
    return el;
  }

  remove(): void {
    if (!this.parentElement) return;
    const idx = this.parentElement.children.indexOf(this);
    if (idx !== -1) {
      this.parentElement.children.splice(idx, 1);
    }
    this.parentElement = null;
  }

  addEventListener(type: string, cb: EventListener, options?: { once?: boolean }): void {
    let bucket = this.listeners.get(type);
    if (!bucket) {
      bucket = new Set();
      this.listeners.set(type, bucket);
    }
    bucket.add({ cb, once: Boolean(options?.once) });
  }

  removeEventListener(type: string, cb: EventListener): void {
    const bucket = this.listeners.get(type);
    if (!bucket) return;
    for (const entry of Array.from(bucket)) {
      if (entry.cb === cb) bucket.delete(entry);
    }
  }

  dispatchEvent(type: string): void {
    const bucket = this.listeners.get(type);
    if (!bucket) return;
    for (const entry of Array.from(bucket)) {
      if (entry.once) bucket.delete(entry);
      entry.cb({ type });
    }
  }

  private matchesSimpleSelector(selector: string): boolean {
    const lastOfType = selector.endsWith(":last-of-type");
    const core = lastOfType ? selector.slice(0, -":last-of-type".length) : selector;

    if (core.startsWith("#")) {
      return this.id === core.slice(1);
    }

    const dotIdx = core.indexOf(".");
    if (dotIdx === 0) {
      const cls = core.slice(1);
      return this.classList.contains(cls);
    }
    if (dotIdx > 0) {
      const tag = core.slice(0, dotIdx).toUpperCase();
      const cls = core.slice(dotIdx + 1);
      return this.tagName === tag && this.classList.contains(cls);
    }
    return this.tagName === core.toUpperCase();
  }

  querySelectorAll<T extends FakeElement = FakeElement>(selector: string): T[] {
    const isLastOfType = selector.endsWith(":last-of-type");
    const results: FakeElement[] = [];

    const visit = (node: FakeElement): void => {
      for (const child of node.children) {
        if (child.matchesSimpleSelector(selector)) {
          if (isLastOfType) {
            const siblings = node.children.filter((s) => s.tagName === child.tagName);
            const clsMatch = selector.replace(":last-of-type", "");
            const matchingSiblings = node.children.filter((s) =>
              s.matchesSimpleSelector(clsMatch)
            );
            if (
              matchingSiblings.length > 0 &&
              matchingSiblings[matchingSiblings.length - 1] === child &&
              siblings.length > 0
            ) {
              results.push(child);
            }
          } else {
            results.push(child);
          }
        }
        visit(child);
      }
    };

    visit(this);
    return results as T[];
  }

  querySelector<T extends FakeElement = FakeElement>(selector: string): T | null {
    return this.querySelectorAll<T>(selector)[0] ?? null;
  }
}

export class FakeImageElement extends FakeElement {
  src = "";
  complete = false;
  naturalWidth = 0;
  naturalHeight = 0;
  decoding = "async";

  constructor(ownerDocument: FakeDocument) {
    super("img", ownerDocument);
  }

  simulateLoad(width = 1920, height = 1080): void {
    this.complete = true;
    this.naturalWidth = width;
    this.naturalHeight = height;
    this.dispatchEvent("load");
  }

  simulateError(): void {
    this.complete = true;
    this.naturalWidth = 0;
    this.naturalHeight = 0;
    this.dispatchEvent("error");
  }
}

export class FakeVideoElement extends FakeElement {
  private _src = "";
  autoplay = true;
  loop = true;
  muted = true;
  playsInline = true;
  playbackRate = 1;
  videoWidth = 0;
  videoHeight = 0;
  paused = true;
  error: { code: number } | null = null;
  readyState = 0;
  networkState = 0;
  playCount = 0;
  pauseCount = 0;
  removedSrc = false;

  constructor(ownerDocument: FakeDocument) {
    super("video", ownerDocument);
  }

  get src(): string {
    return this._src;
  }

  set src(val: string) {
    this._src = val;
  }

  removeAttribute(attr: string): void {
    if (attr === "src") {
      this._src = "";
      this.removedSrc = true;
    }
  }

  async play(): Promise<void> {
    this.paused = false;
    this.playCount += 1;
  }

  pause(): void {
    this.paused = true;
    this.pauseCount += 1;
  }

  simulateLoadedMetadata(width = 1920, height = 1080): void {
    this.videoWidth = width;
    this.videoHeight = height;
    this.readyState = 4;
    this.networkState = 1;
    this.dispatchEvent("loadedmetadata");
  }

  simulateError(): void {
    this.error = { code: 4 };
    this.readyState = 0;
    this.networkState = 3;
    this.dispatchEvent("error");
  }
}

export class FakeStyleElement extends FakeElement {
  constructor(ownerDocument: FakeDocument) {
    super("style", ownerDocument);
  }
}

export class FakeDocument {
  defaultView: FakeWindow;
  documentElement: FakeElement;
  head: FakeElement;
  body: FakeElement;
  hidden = false;
  private listeners = new Map<string, Set<EventListener>>();

  constructor(win: FakeWindow) {
    this.defaultView = win;
    this.documentElement = new FakeElement("html", this);
    this.head = new FakeElement("head", this);
    this.body = new FakeElement("body", this);
    this.documentElement.appendChild(this.head);
    this.documentElement.appendChild(this.body);

    const appContainer = new FakeElement("div", this);
    appContainer.className = "app-container";
    this.body.appendChild(appContainer);
  }

  createElement(tag: string): FakeElement {
    const lower = tag.toLowerCase();
    if (lower === "img") return new FakeImageElement(this);
    if (lower === "video") return new FakeVideoElement(this);
    if (lower === "style") return new FakeStyleElement(this);
    return new FakeElement(lower, this);
  }

  getElementById(id: string): FakeElement | null {
    return this.documentElement.querySelector(`#${id}`);
  }

  querySelector<T extends FakeElement = FakeElement>(selector: string): T | null {
    return this.documentElement.querySelector<T>(selector);
  }

  querySelectorAll<T extends FakeElement = FakeElement>(selector: string): T[] {
    return this.documentElement.querySelectorAll<T>(selector);
  }

  addEventListener(type: string, cb: EventListener): void {
    let bucket = this.listeners.get(type);
    if (!bucket) {
      bucket = new Set();
      this.listeners.set(type, bucket);
    }
    bucket.add(cb);
  }

  removeEventListener(type: string, cb: EventListener): void {
    this.listeners.get(type)?.delete(cb);
  }

  dispatchEvent(type: string): void {
    const bucket = this.listeners.get(type);
    if (!bucket) return;
    for (const cb of Array.from(bucket)) {
      cb({ type });
    }
  }
}

interface ScheduledTimer {
  id: number;
  at: number;
  intervalMs: number | null;
  cb: () => void;
}

export class FakeWindow {
  document: FakeDocument;
  innerWidth = 1280;
  innerHeight = 720;
  closed = false;
  nowMs = 0;

  private nextTimerId = 1;
  private timers = new Map<number, ScheduledTimer>();
  private nextRafId = 1;
  private rafQueue = new Map<number, (ts: number) => void>();
  private listeners = new Map<string, Set<EventListener>>();

  constructor() {
    this.document = new FakeDocument(this);
  }

  get pendingRafCount(): number {
    return this.rafQueue.size;
  }

  get pendingTimerCount(): number {
    return this.timers.size;
  }

  setTimeout = (cb: () => void, ms = 0): number => {
    const id = this.nextTimerId++;
    this.timers.set(id, {
      id,
      at: this.nowMs + Math.max(0, ms),
      intervalMs: null,
      cb,
    });
    return id;
  };

  clearTimeout = (id: number): void => {
    this.timers.delete(id);
  };

  setInterval = (cb: () => void, ms = 0): number => {
    const id = this.nextTimerId++;
    const step = Math.max(1, ms);
    this.timers.set(id, {
      id,
      at: this.nowMs + step,
      intervalMs: step,
      cb,
    });
    return id;
  };

  clearInterval = (id: number): void => {
    this.timers.delete(id);
  };

  requestAnimationFrame = (cb: (ts: number) => void): number => {
    const id = this.nextRafId++;
    this.rafQueue.set(id, cb);
    return id;
  };

  cancelAnimationFrame = (id: number): void => {
    this.rafQueue.delete(id);
  };

  addEventListener(type: string, cb: EventListener): void {
    let bucket = this.listeners.get(type);
    if (!bucket) {
      bucket = new Set();
      this.listeners.set(type, bucket);
    }
    bucket.add(cb);
  }

  removeEventListener(type: string, cb: EventListener): void {
    this.listeners.get(type)?.delete(cb);
  }

  dispatchEvent(type: string): void {
    const bucket = this.listeners.get(type);
    if (!bucket) return;
    for (const cb of Array.from(bucket)) {
      cb({ type });
    }
  }

  flushRaf(): number {
    if (this.document.hidden) return 0;
    const entries = Array.from(this.rafQueue.entries());
    this.rafQueue.clear();
    for (const [, cb] of entries) {
      cb(this.nowMs);
    }
    return entries.length;
  }

  async advanceTime(ms: number): Promise<void> {
    await flushMicrotasks();
    const target = this.nowMs + ms;
    while (true) {
      let next: ScheduledTimer | null = null;
      for (const t of this.timers.values()) {
        if (t.at <= target && (!next || t.at < next.at)) {
          next = t;
        }
      }
      if (!next) break;
      this.nowMs = next.at;
      if (next.intervalMs !== null) {
        next.at = this.nowMs + next.intervalMs;
      } else {
        this.timers.delete(next.id);
      }
      next.cb();
      await flushMicrotasks();
      if (!this.document.hidden && this.rafQueue.size > 0) {
        this.flushRaf();
        await flushMicrotasks();
      }
    }
    this.nowMs = target;
    await flushMicrotasks();
  }
}

export async function flushMicrotasks(rounds = 6): Promise<void> {
  for (let i = 0; i < rounds; i++) {
    await Promise.resolve();
  }
}

export function installGlobalDom(win: FakeWindow): () => void {
  const g = globalThis as Record<string, unknown>;
  const prevWindow = g.window;
  const prevDocument = g.document;
  const prevImg = g.HTMLImageElement;
  const prevVideo = g.HTMLVideoElement;

  g.window = win;
  g.document = win.document;
  g.HTMLImageElement = FakeImageElement;
  g.HTMLVideoElement = FakeVideoElement;

  return () => {
    if (prevWindow === undefined) delete g.window;
    else g.window = prevWindow;

    if (prevDocument === undefined) delete g.document;
    else g.document = prevDocument;

    if (prevImg === undefined) delete g.HTMLImageElement;
    else g.HTMLImageElement = prevImg;

    if (prevVideo === undefined) delete g.HTMLVideoElement;
    else g.HTMLVideoElement = prevVideo;
  };
}
