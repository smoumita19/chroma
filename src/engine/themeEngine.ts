import type { ThemePalette } from '../types/theme';
import { hex, type Rgba } from '../utils/color';
import { flatParent, shadowRootOf, walk } from './domWalker';
import { isInteractive } from './elementClassifier';
import type { ElementEdits } from './elementEdits';
import { ElementPainter } from './elementPainter';
import { MutationHandler } from './mutationHandler';
import { StyleManager } from './styleManager';

const BATCH = 200;
/** First pass may take a little longer so the page does not appear half themed. */
const FIRST_BUDGET_MS = 50;
const BUDGET_MS = 8;
const PAGE_RESCAN_MIN_GAP_MS = 1000;
/** Heavy pages are rescanned less often, so rescans stay a small share of the time. */
const PAGE_RESCAN_MAX_GAP_MS = 5000;
const RESCAN_SHARE = 10;
/** Apps toggle classes on big containers all the time, e.g. while scrolling. */
const BIG_SUBTREE = 200;
const BIG_SUBTREE_DELAY_MS = 400;
/** Changes that never stop must not put this off for ever. */
const BIG_SUBTREE_MAX_DELAY_MS = 2000;
/** Pages that animate colours in scripts would otherwise collect rules forever. */
const TOKEN_LIMIT = 3000;
const HOVER_DEPTH = 8;
const HOVER_SUBTREE_LIMIT = 80;
/** Custom elements may attach their shadow root after insertion, which fires no event. */
const UPGRADE_CHECKS_MS = [300, 1500, 4000];

export interface EngineStats {
  tokens: number;
  painted: number;
  busyMs: number;
  idle: boolean;
}

/** Applies a palette to the current document and keeps it applied. */
export class ThemeEngine {
  private readonly styles: StyleManager;
  private readonly painter: ElementPainter;
  private readonly mutations: MutationHandler;
  private readonly abort = new AbortController();

  private readonly pendingTrees = new Set<Element>();
  private readonly pendingSelf = new Set<Element>();
  private walkers: Iterator<Element>[] = [];
  private frame = 0;
  private readonly timers = new Set<number>();
  private lastPageScan = 0;
  private pageScanQueued = false;
  private firstPass = true;
  private baseIsStale = true;
  private tokenLimit = TOKEN_LIMIT;
  private isCompacting = false;
  private hoverChain: Element[] = [];
  private readonly waiting = new Set<Element>();
  private readonly changedContainers = new Set<Element>();
  private containerTimer = 0;
  private containersSince = 0;
  private rescanCost = 0;
  private stats = { painted: 0, busyMs: 0 };

  constructor(
    palette: ThemePalette,
    private readonly edits: ElementEdits | null = null,
    isTopFrame = window === window.top,
  ) {
    this.styles = new StyleManager(palette, hex('#ffffff'));
    this.painter = new ElementPainter(this.styles, isTopFrame, edits);
    this.mutations = new MutationHandler({
      onTree: (el) => this.queueTree(el),
      onState: (el) => this.queueState(el),
      onPage: () => this.queuePage(),
    });
  }

  start(): void {
    this.styles.attach(document);
    this.mutations.observe(document);
    this.listen();
    if (document.documentElement) {
      this.queueTree(document.documentElement);
      // Paint the canvas straight away so the page never flashes its own colour.
      this.run(FIRST_BUDGET_MS);
    }
  }

  setPalette(palette: ThemePalette): void {
    this.styles.setPalette(palette);
  }

  /** Looks again at elements whose own colours were edited. */
  refresh(elements: readonly Element[]): void {
    for (const el of elements) this.queueTree(el);
  }

  /** Puts the page back exactly as the site made it. */
  stop(): void {
    this.abort.abort();
    this.mutations.disconnect();
    cancelAnimationFrame(this.frame);
    clearTimeout(this.containerTimer);
    for (const timer of this.timers) clearTimeout(timer);
    const roots = this.styles.attachedRoots();
    this.styles.destroy();
    for (const root of roots) {
      for (const el of root.querySelectorAll('*')) this.painter.clean(el);
    }
  }

  getStats(): EngineStats {
    const idle = !this.walkers.length && !this.pendingTrees.size && !this.pendingSelf.size;
    return { tokens: this.styles.registry.size, ...this.stats, idle };
  }

  private listen(): void {
    const options = { capture: true, passive: true, signal: this.abort.signal } as const;
    const on = (type: string, fn: (event: Event) => void) => document.addEventListener(type, fn, options);

    on('pointerover', (event) => this.onHover(event));
    for (const type of ['focusin', 'focusout', 'pointerdown', 'pointerup', 'change']) {
      on(type, (event) => this.onInteraction(event));
    }
    on('transitionend', (event) => {
      const { propertyName, target } = event as TransitionEvent;
      if (/color|fill|stroke/.test(propertyName) && target instanceof Element) this.queueSelf(target);
    });
    on('load', (event) => {
      if (event.target instanceof HTMLLinkElement) this.queuePage();
    });
    on('loadeddata', (event) => {
      if (event.target instanceof HTMLVideoElement) this.claimVideo(event.target);
    });
    window.addEventListener('load', () => this.refreshBase(), { signal: this.abort.signal });
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.queuePage(), {
      signal: this.abort.signal,
    });
  }

  // --- Queueing -----------------------------------------------------------

  private queueTree(el: Element): void {
    if (document.head?.contains(el)) return; // never rendered
    this.pendingTrees.add(el);
    this.schedule();
  }

  private queueSelf(el: Element): void {
    this.pendingSelf.add(el);
    this.schedule();
  }

  /**
   * Small elements are measured again as a whole. For big ones the element itself
   * goes first, and its contents follow at once only if that changed something they
   * inherit; otherwise they wait until the changes stop.
   */
  private queueState(el: Element): void {
    if (el.getElementsByTagName('*').length <= BIG_SUBTREE) return this.queueTree(el);
    this.queueSelf(el);
    const now = performance.now();
    if (!this.changedContainers.size) this.containersSince = now;
    this.changedContainers.add(el);
    const latest = this.containersSince + BIG_SUBTREE_MAX_DELAY_MS - now;
    clearTimeout(this.containerTimer);
    this.containerTimer = window.setTimeout(() => {
      for (const container of this.changedContainers) if (container.isConnected) this.queueTree(container);
      this.changedContainers.clear();
    }, Math.max(0, Math.min(BIG_SUBTREE_DELAY_MS, latest)));
  }

  /** Full rescans are throttled: some pages inject styles continuously. */
  private queuePage(): void {
    if (this.pageScanQueued) return;
    this.pageScanQueued = true;
    const gap = Math.min(PAGE_RESCAN_MAX_GAP_MS, Math.max(PAGE_RESCAN_MIN_GAP_MS, this.rescanCost * RESCAN_SHARE));
    const wait = Math.max(0, this.lastPageScan + gap - performance.now());
    const scan = () => {
      this.pageScanQueued = false;
      this.lastPageScan = performance.now();
      this.rescanCost = 0;
      this.baseIsStale = true;
      this.walkers = [];
      this.pendingTrees.clear();
      if (document.documentElement) this.queueTree(document.documentElement);
    };
    if (wait === 0) scan();
    else this.later(scan, wait);
  }

  private later(fn: () => void, ms: number): void {
    const timer = window.setTimeout(() => {
      this.timers.delete(timer);
      fn();
    }, ms);
    this.timers.add(timer);
  }

  private schedule(): void {
    if (!this.frame) {
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        this.run(this.firstPass ? FIRST_BUDGET_MS : BUDGET_MS);
      });
    }
  }

  // --- Processing ---------------------------------------------------------

  private run(budget: number): void {
    const started = performance.now();
    this.styles.verifyAttached();
    this.edits?.attach();
    this.paintSelf();
    this.takeTrees();

    let batch = this.nextBatch();
    while (batch.length) {
      this.painter.paint(batch);
      this.stats.painted += batch.length;
      if (performance.now() - started > budget) break;
      batch = this.nextBatch();
    }

    if (this.baseIsStale && !this.walkers.length) this.refreshBase();
    const spent = performance.now() - started;
    this.stats.busyMs += spent;
    this.rescanCost += spent;

    if (this.walkers.length || this.pendingTrees.size || this.pendingSelf.size) this.schedule();
    else {
      if (document.readyState !== 'loading') this.firstPass = false;
      this.compact();
    }
  }

  /**
   * Once too many tokens have piled up, forgets them all and looks at the page
   * again. Old rules stay in place until that is done, so nothing flickers.
   */
  private compact(): void {
    if (this.isCompacting) {
      this.isCompacting = false;
      this.styles.prune();
      // A page that really uses this many colours must not be compacted in a loop.
      this.tokenLimit = Math.max(TOKEN_LIMIT, this.styles.registry.size * 2);
    } else if (this.styles.registry.size > this.tokenLimit) {
      this.isCompacting = true;
      this.styles.registry.clear();
      if (document.documentElement) this.queueTree(document.documentElement);
    }
  }

  private nextBatch(): Element[] {
    const batch: Element[] = [];
    while (this.walkers.length && batch.length < BATCH) {
      const next = this.walkers[0]!.next();
      if (next.done) {
        this.walkers.shift();
        continue;
      }
      const el = next.value;
      if (!el.isConnected) continue;
      if (el.localName.includes('-') && !el.shadowRoot && el.matches(':not(:defined)')) this.awaitUpgrade(el);
      batch.push(el);
    }
    // Overlapping walkers may yield an element twice; keep the first occurrence.
    return [...new Set(batch)];
  }

  private takeTrees(): void {
    if (!this.pendingTrees.size) return;
    const roots = [...this.pendingTrees].filter((el) => el.isConnected && !this.hasPendingAncestor(el));
    this.pendingTrees.clear();
    for (const root of roots) {
      this.walkers.push(walk(root, (shadow) => this.adopt(shadow)));
      this.findVideos(root);
    }
  }

  private hasPendingAncestor(el: Element): boolean {
    if (this.pendingTrees.size === 1) return false;
    for (let p = flatParent(el); p; p = flatParent(p)) if (this.pendingTrees.has(p)) return true;
    return false;
  }

  /** Re-measures single elements, and their children only if the result changed. */
  private paintSelf(): void {
    if (!this.pendingSelf.size) return;
    const known = [...this.pendingSelf].filter((el) => el.isConnected && this.painter.record(el));
    this.pendingSelf.clear();
    known.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    this.stats.painted += known.length;
    for (const el of this.painter.paint(known)) {
      for (const child of el.children) this.pendingTrees.add(child);
      for (const child of shadowRootOf(el)?.children ?? []) this.pendingTrees.add(child);
    }
  }

  private adopt(shadow: ShadowRoot): void {
    this.styles.attach(shadow);
    this.mutations.observe(shadow);
  }

  private awaitUpgrade(el: Element): void {
    if (!this.waiting.size) {
      for (const ms of UPGRADE_CHECKS_MS) this.later(() => this.checkUpgrades(ms === UPGRADE_CHECKS_MS.at(-1)), ms);
    }
    this.waiting.add(el);
  }

  private checkUpgrades(isLast: boolean): void {
    for (const el of this.waiting) {
      if (el.matches(':defined')) {
        this.waiting.delete(el);
        this.queueTree(el);
      }
    }
    if (isLast) this.waiting.clear();
  }

  // --- Video players ------------------------------------------------------

  private findVideos(root: Element): void {
    if (root instanceof HTMLVideoElement) this.claimVideo(root);
    for (const video of root.querySelectorAll('video')) this.claimVideo(video);
  }

  /** Finds the player around a video: the outermost ancestor of about the same size. */
  private claimVideo(video: HTMLVideoElement): void {
    const size = video.getBoundingClientRect();
    const area = size.width * size.height;
    if (area < 20_000) return;
    let player: Element | null = null;
    let candidate = video.parentElement;
    for (let i = 0; candidate && candidate !== document.body && i < 6; i++, candidate = candidate.parentElement) {
      const box = candidate.getBoundingClientRect();
      if (box.width * box.height > area * 1.35) break;
      if (box.width * box.height >= area * 0.7) player = candidate;
    }
    if (player && this.painter.markMedia(player)) this.queueTree(player);
  }

  // --- Interaction states -------------------------------------------------

  /** :hover rules change colours without touching the DOM, so re-measure what it affects. */
  private onHover(event: Event): void {
    const target = event.composedPath()[0];
    if (!(target instanceof Element)) return;
    const chain: Element[] = [];
    for (let el: Element | null = target; el && chain.length < HOVER_DEPTH; el = flatParent(el)) chain.push(el);
    const old = new Set(this.hoverChain);
    const now = new Set(chain);
    for (const el of [...old].filter((e) => !now.has(e))) this.refreshState(el);
    for (const el of chain) if (!old.has(el)) this.refreshState(el);
    this.hoverChain = chain;
  }

  private onInteraction(event: Event): void {
    const target = event.composedPath()[0];
    if (!(target instanceof Element)) return;
    // Labels and custom checkboxes style siblings of the real control.
    if (event.type === 'change' && target.parentElement) this.refreshState(target.parentElement, true);
    for (let el: Element | null = target, i = 0; el && i < 4; el = flatParent(el), i++) this.refreshState(el);
  }

  private refreshState(el: Element, force = false): void {
    if (!this.painter.record(el)) return;
    const small = force || isInteractive(el);
    if (small && el.getElementsByTagName('*').length <= HOVER_SUBTREE_LIMIT) this.queueTree(el);
    else this.queueSelf(el);
  }

  // --- Base colour --------------------------------------------------------

  /**
   * The base is the colour the page is mostly made of. Apps often put it on a
   * full-size wrapper instead of <body>, so look at what is on screen.
   */
  private refreshBase(): void {
    if (!document.body) return;
    this.baseIsStale = false;
    const votes = new Map<string, { color: Rgba; count: number }>();
    for (const [x, y] of [[0.5, 0.5], [0.25, 0.5], [0.75, 0.3], [0.5, 0.85], [0.5, 0.2]] as const) {
      const color = this.baseAt(innerWidth * x, innerHeight * y);
      if (!color) continue;
      const key = `${color.r},${color.g},${color.b}`;
      const vote = votes.get(key) ?? { color, count: 0 };
      vote.count++;
      votes.set(key, vote);
    }
    const winner = [...votes.values()].sort((a, b) => b.count - a.count)[0];
    if (winner) this.styles.setBase(winner.color);
  }

  private baseAt(x: number, y: number): Rgba | null {
    for (let el = document.elementFromPoint(x, y); el; el = flatParent(el)) {
      const surface = this.painter.record(el)?.surface;
      if (!surface || surface.color.a < 1) continue;
      if (surface.role === 'canvas') return surface.color;
      if (surface.role === 'image' || surface.role === 'media' || surface.role === 'overlay' || surface.role === 'custom') continue;
      if (el === document.body) return surface.color;
      // `surface` may belong to an ancestor; only the element that paints it has the marker.
      if (!this.painter.record(el)!.attrs.some((a) => a.endsWith(`-${surface.id}`))) continue;
      const box = el.getBoundingClientRect();
      if (box.width >= innerWidth * 0.7 && box.height >= innerHeight * 0.7) return surface.color;
    }
    return null;
  }
}
