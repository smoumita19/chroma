import type { Rgba } from '../utils/color';

/**
 * Tokens describe a page in terms of its ORIGINAL colours. Elements are marked
 * with token ids; the stylesheet decides what each token looks like. Switching
 * themes therefore never needs to look at the page again.
 */

export type SurfaceRole =
  | 'canvas' // what is behind the whole page
  | 'generic'
  | 'card'
  | 'sidebar'
  | 'header'
  | 'input'
  | 'button'
  | 'overlay' // modal scrims and badges drawn over pictures: kept as they are
  | 'media' // video players: kept as they are
  | 'custom' // colour chosen by the user for this element: kept exactly
  | 'image'; // has a background photo: kept, and text on it is kept too

export type TextRole =
  | 'text'
  | 'link'
  | 'code' // syntax highlighting keeps its hues
  | 'field' // form fields, which also get a placeholder colour
  | 'disabled'
  | 'icon' // glyph that follows the text colour
  | 'custom' // inherits a colour the user chose
  | 'artwork'; // SVG shape with its own colour

export interface SurfaceToken {
  readonly kind: 'surface';
  readonly id: string;
  readonly color: Rgba;
  readonly role: SurfaceRole;
  /** Fills a big part of the screen, so its colour is branding, not status. */
  readonly large: boolean;
  /** Markup says the colour carries meaning (error, success, ...). */
  readonly status: boolean;
  readonly parent: SurfaceToken | null;
  /** Original gradient, when the surface is painted by one. */
  readonly gradient: string | null;
}

export interface TextToken {
  readonly kind: 'text';
  readonly id: string;
  readonly color: Rgba;
  readonly role: TextRole;
  readonly status: boolean;
  readonly surface: SurfaceToken;
  /** CSS properties this token paints. */
  readonly target: 'color' | 'fill' | 'stroke' | 'mask';
}

export interface BorderToken {
  readonly kind: 'border';
  readonly id: string;
  /** top, right, bottom, left; null = not visible, leave alone */
  readonly colors: readonly (Rgba | null)[];
  readonly surface: SurfaceToken;
}

/** A box-shadow that contains at least one hard line, such as a ring. */
export interface ShadowToken {
  readonly kind: 'shadow';
  readonly id: string;
  readonly value: string;
  readonly surface: SurfaceToken;
}

export type Token = SurfaceToken | TextToken | BorderToken | ShadowToken;

const colorKey = (c: Rgba | null): string =>
  c ? [c.r, c.g, c.b, c.a].map((v) => Math.round(v * 255)).join('.') : '-';

type Unregistered<T extends Token> = Omit<T, 'id' | 'kind'>;

/** Interns tokens so that equal descriptions share one id and one CSS rule. */
export class TokenRegistry {
  private readonly tokens = new Map<string, Token>();
  private counter = 0;

  constructor(private readonly onAdd: (token: Token) => void = () => {}) {}

  surface(t: Unregistered<SurfaceToken>): SurfaceToken {
    // An opaque surface looks the same whatever is behind it.
    const needsParent = t.color.a < 1 || t.role === 'image';
    const parent = needsParent ? t.parent : null;
    const key = `s|${colorKey(t.color)}|${t.role}|${+t.large}${+t.status}|${parent?.id ?? ''}|${t.gradient ?? ''}`;
    return this.intern(key, (id) => ({ ...t, parent, kind: 'surface', id }));
  }

  text(t: Unregistered<TextToken>): TextToken {
    const key = `t|${colorKey(t.color)}|${t.role}|${+t.status}|${t.surface.id}|${t.target}`;
    return this.intern(key, (id) => ({ ...t, kind: 'text', id }));
  }

  border(t: Unregistered<BorderToken>): BorderToken {
    const key = `b|${t.colors.map(colorKey).join(',')}|${t.surface.id}`;
    return this.intern(key, (id) => ({ ...t, kind: 'border', id }));
  }

  shadow(t: Unregistered<ShadowToken>): ShadowToken {
    return this.intern(`r|${t.value}|${t.surface.id}`, (id) => ({ ...t, kind: 'shadow', id }));
  }

  /** Forgets all tokens. Ids are never reused, so rules already written stay valid. */
  clear(): void {
    this.tokens.clear();
  }

  all(): IterableIterator<Token> {
    return this.tokens.values();
  }

  get size(): number {
    return this.tokens.size;
  }

  private intern<T extends Token>(key: string, create: (id: string) => T): T {
    const existing = this.tokens.get(key);
    if (existing) return existing as T;
    const token = create(`${key[0]}${(this.counter++).toString(36)}`);
    this.tokens.set(key, token);
    this.onAdd(token);
    return token;
  }
}
