import type { CSSProperties } from 'react';
import { ColorMapper } from '../engine/colorMapper';
import { TokenRegistry, type SurfaceRole, type SurfaceToken, type TextRole } from '../engine/tokens';
import type { ThemePalette } from '../types/theme';
import { hex, parseCssColor, toCss } from '../utils/color';

/**
 * Colours of a small made-up website, run through the real engine. The preview
 * therefore shows what pages will look like, contrast corrections included.
 */
export function sampleColors(palette: ThemePalette): CSSProperties {
  const registry = new TokenRegistry();
  const mapper = new ColorMapper(palette, hex('#ffffff'), parseCssColor);

  const surface = (color: string, role: SurfaceRole = 'generic', status = false) =>
    registry.surface({ color: hex(color), role, large: false, status, parent: null, gradient: null });
  const bg = (token: SurfaceToken) => toCss(mapper.surface(token));
  const text = (color: string, on: SurfaceToken, role: TextRole = 'text') =>
    toCss(mapper.text(registry.text({ color: hex(color), role, status: false, surface: on, target: 'color' })) ?? hex(color));
  const line = (color: string, on: SurfaceToken) =>
    toCss(mapper.border(registry.border({ colors: [hex(color)], surface: on }))[0] ?? hex(color));

  const ink = '#1f2328';
  const grey = '#6a737d';
  const page = surface('#ffffff', 'canvas');
  const header = surface('#ffffff', 'header');
  const side = surface('#f6f8fa', 'sidebar');
  const card = surface('#ffffff', 'card');
  const input = surface('#ffffff', 'input');
  const primary = surface('#0969da', 'button');
  const secondary = surface('#f3f4f6', 'button');
  const tag = surface('#ddf4ff');
  const meter = surface('#0969da');
  const track = surface('#e6e8eb');
  const error = surface('#ffebe9', 'generic', true);

  return {
    '--s-page': bg(page), '--s-page-text': text(ink, page), '--s-page-muted': text(grey, page),
    '--s-link': text('#0969da', page, 'link'),
    '--s-header': bg(header), '--s-header-text': text(ink, header), '--s-line': line('#d8dee4', page),
    '--s-side': bg(side), '--s-side-text': text(ink, side), '--s-side-muted': text(grey, side),
    '--s-card': bg(card), '--s-card-text': text(ink, card), '--s-card-muted': text(grey, card),
    '--s-input': bg(input), '--s-input-text': toCss(mapper.placeholder(input)),
    '--s-primary': bg(primary), '--s-primary-text': text('#ffffff', primary),
    '--s-secondary': bg(secondary), '--s-secondary-text': text(ink, secondary),
    '--s-tag': bg(tag), '--s-tag-text': text('#0969da', tag),
    '--s-meter': bg(meter), '--s-track': bg(track),
    '--s-error': bg(error), '--s-error-text': text('#b42318', error),
  } as CSSProperties;
}
