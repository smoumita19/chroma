import type { Page } from '@playwright/test';

export interface AuditResult {
  checked: number;
  failures: { text: string; ratio: number; color: string; background: string; tag: string }[];
}

/**
 * Independent readability check: walks visible text and measures its real
 * contrast against the composited backgrounds. Shares no code with the engine.
 * Text over pictures is skipped because its background cannot be computed.
 */
export const auditContrast = (page: Page, minimum = 4.5): Promise<AuditResult> =>
  page.evaluate((min) => {
    const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    const rgba = (css: string): number[] => {
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = css;
      canvas.fillRect(0, 0, 1, 1);
      const d = canvas.getImageData(0, 0, 1, 1).data;
      return [d[0]!, d[1]!, d[2]!, d[3]! / 255];
    };
    const over = (t: number[], b: number[]) => [0, 1, 2].map((i) => t[i]! * t[3]! + b[i]! * (1 - t[3]!)).concat(1);
    const lum = (c: number[]) => {
      const [r, g, b] = c.slice(0, 3).map((v) => {
        const s = v / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const failures: AuditResult['failures'] = [];
    let checked = 0;

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node && checked < 4000; node = walker.nextNode()) {
      const text = node.textContent!.trim();
      const el = node.parentElement;
      if (!text || !el || /^(script|style|noscript)$/i.test(el.tagName) || el.closest('svg')) continue;
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const box = el.getBoundingClientRect();
      if (box.width < 2 || box.height < 2 || box.bottom < 0 || box.right < 0 || box.left > innerWidth) continue;
      const style = getComputedStyle(el);
      if (rgba(style.color)[3] === 0 || el.closest('[disabled],[aria-disabled=true]')) continue;

      const layers: number[][] = [];
      let picture = false;
      for (let a: Element | null = el; a; a = a.parentElement ?? (a.getRootNode() as ShadowRoot).host ?? null) {
        const s = getComputedStyle(a);
        if (s.backgroundImage !== 'none') { picture = true; break; }
        const color = rgba(s.backgroundColor);
        if (color[3]! > 0) layers.push(color);
        if (color[3]! >= 1) break;
      }
      if (picture) continue;
      const bg = layers.reverse().reduce((b, t) => over(t, b), [255, 255, 255, 1]);
      const fg = over(rgba(style.color), bg);
      const [x, y] = [lum(fg), lum(bg)];
      const ratio = (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
      checked++;
      if (ratio < min - 0.05) {
        failures.push({
          text: text.slice(0, 40), ratio: +ratio.toFixed(2), color: style.color,
          background: bg.map(Math.round).join(','), tag: `${el.tagName}.${el.getAttribute('class') ?? ''}`.slice(0, 80),
        });
      }
    }
    return { checked, failures };
  }, minimum);
