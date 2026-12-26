// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

/**
 * Customer branding, read from the `brand` section of the loaded configuration.
 * Whoever installs the portal sets it in the delivered portal, with no rebuild.
 * Every key is optional; an empty section looks exactly like daph.
 */
export interface BrandConfig {
  /** The portal's name: the top bar wordmark, the browser tab and the screen-reader label, in place of "daph". */
  name: string;
  /** Image that replaces the daph mark and wordmark in the top bar (light theme, and dark if `logoDark` is empty). */
  logo: string;
  /** Image for the dark theme. */
  logoDark: string;
  /** Browser tab icon. */
  favicon: string;
  /** The interface highlight color: primary buttons, picked toggles, the user's chat messages, progress bars. */
  accent: string;
  /** The accent in the dark theme. Empty: `accent` in both themes. */
  accentDark: string;
  /** Replacement for Outfit, the interface font. */
  font: BrandFont | null;
  /** Replacement for JetBrains Mono, the font for data (values, names, ids, times). */
  monoFont: BrandFont | null;
}

export interface BrandFont {
  /** The font's family name, e.g. "Inter". */
  family: string;
  /** The font's source in the delivered portal: woff2, woff or ttf. */
  src: string;
  /** Or a stylesheet that declares the font, e.g. a Google Fonts link. */
  css: string;
}

export type BrandPresetId = 'prehead' | 'closr' | 'stayd' | 'nautes' | 'scholasticos';

/** Built-in default brand settings for each vertical deployment. */
export const BRAND_PRESETS: Readonly<Record<BrandPresetId, Readonly<BrandConfig>>> = {
  prehead: {
    name: 'prehead',
    logo: 'brands/prehead/logo.svg',
    logoDark: 'brands/prehead/logo-dark.svg',
    favicon: 'brands/prehead/favicon.svg',
    accent: '#b45309',
    accentDark: '#f59e0b',
    font: null,
    monoFont: null,
  },
  closr: {
    name: 'closr',
    logo: 'brands/closr/logo.svg',
    logoDark: 'brands/closr/logo-dark.svg',
    favicon: 'brands/closr/favicon.svg',
    accent: '#166534',
    accentDark: '#4ade80',
    font: null,
    monoFont: null,
  },
  stayd: {
    name: 'stayd',
    logo: 'brands/stayd/logo.svg',
    logoDark: 'brands/stayd/logo-dark.svg',
    favicon: 'brands/stayd/favicon.svg',
    accent: '#0f766e',
    accentDark: '#2dd4bf',
    font: null,
    monoFont: null,
  },
  nautes: {
    name: 'nautes',
    logo: 'brands/nautes/logo.svg',
    logoDark: 'brands/nautes/logo-dark.svg',
    favicon: 'brands/nautes/favicon.svg',
    accent: '#1d4ed8',
    accentDark: '#60a5fa',
    font: null,
    monoFont: null,
  },
  scholasticos: {
    name: 'scholasticOS',
    logo: 'brands/scholasticos/logo.svg',
    logoDark: 'brands/scholasticos/logo-dark.svg',
    favicon: 'brands/scholasticos/favicon.svg',
    accent: '#4f46e5',
    accentDark: '#818cf8',
    font: null,
    monoFont: null,
  },
};

const BRAND_PRESET_ALIASES: Readonly<Record<string, BrandPresetId>> = {
  prehead: 'prehead',
  monitoring: 'prehead',
  closr: 'closr',
  'real-estate': 'closr',
  real_estate: 'closr',
  realestate: 'closr',
  stayd: 'stayd',
  hotels: 'stayd',
  hotel: 'stayd',
  nautes: 'nautes',
  financials: 'nautes',
  financial: 'nautes',
  scholasticos: 'scholasticos',
  scholastic: 'scholasticos',
  schools: 'scholasticos',
  school: 'scholasticos',
};

/** Resolves a vertical brand name or domain alias (case-insensitive) to its built-in default preset. */
export function resolveBrandPreset(name: unknown): BrandConfig | null {
  const key = str(name).toLowerCase();
  if (!key) return null;
  const id = BRAND_PRESET_ALIASES[key];
  return id ? { ...BRAND_PRESETS[id] } : null;
}

const UI_FALLBACK = "system-ui, -apple-system, 'Segoe UI', sans-serif";
const MONO_FALLBACK = 'ui-monospace, SFMono-Regular, Menlo, monospace';

/**
 * Reads the `brand` section leniently: accepts a preset name string or an object with optional `preset` and field
 * overrides. Anything missing or of the wrong type falls back to the preset default or remains empty.
 */
export function readBrand(raw: unknown): BrandConfig {
  if (typeof raw === 'string') {
    return (
      resolveBrandPreset(raw) ?? {
        name: '',
        logo: '',
        logoDark: '',
        favicon: '',
        accent: '',
        accentDark: '',
        font: null,
        monoFont: null,
      }
    );
  }
  const b = isObject(raw) ? raw : {};
  const preset = resolveBrandPreset(b['preset']);
  return {
    name: str(b['name']) || preset?.name || '',
    logo: str(b['logo']) || preset?.logo || '',
    logoDark: str(b['logoDark']) || preset?.logoDark || '',
    favicon: str(b['favicon']) || preset?.favicon || '',
    accent: str(b['accent']) || preset?.accent || '',
    accentDark: str(b['accentDark']) || preset?.accentDark || '',
    font: readFont(b['font']) ?? preset?.font ?? null,
    monoFont: readFont(b['monoFont']) ?? preset?.monoFont ?? null,
  };
}

function readFont(raw: unknown): BrandFont | null {
  if (!isObject(raw)) return null;
  const family = str(raw['family']);
  return family ? { family, src: str(raw['src']), css: str(raw['css']) } : null;
}

/**
 * The CSS that applies the brand: font faces and token overrides.
 * `accentText` and `accentDarkText` are the text colors that read on each accent (see `textOn`).
 * Colors must already be checked as valid CSS colors; this only escapes strings.
 */
export function brandCss(
  b: BrandConfig,
  colors: { accent: string; accentText: string; accentDark: string; accentDarkText: string },
): string {
  const out: string[] = [];
  const root: string[] = [];
  for (const [font, token, fallback] of [
    [b.font, '--ub-font', UI_FALLBACK],
    [b.monoFont, '--ub-mono', MONO_FALLBACK],
  ] as const) {
    if (!font) continue;
    const family = cssString(font.family);
    if (font.src) {
      out.push(
        `@font-face { font-family: ${family}; src: url(${cssString(font.src)}); ` +
          `font-weight: 100 900; font-style: normal; font-display: swap; }`,
      );
    }
    root.push(`${token}: ${family}, ${fallback};`);
  }
  if (colors.accent) {
    root.push(`--accent: ${colors.accent};`, `--accent-fg: ${colors.accentText};`);
  }
  // `html:root` outranks the theme rules, whatever order the stylesheets load in.
  if (root.length) out.push(`html:root { ${root.join(' ')} }`);
  if (colors.accentDark) {
    const dark = `--accent: ${colors.accentDark}; --accent-fg: ${colors.accentDarkText};`;
    out.push(
      `@media (prefers-color-scheme: dark) { html:root:not([data-theme='light']) { ${dark} } }`,
      `html:root[data-theme='dark'] { ${dark} }`,
    );
  }
  return out.join('\n');
}

/** Near-black or near-white, whichever reads better on a `#rrggbb` background (WCAG relative luminance). */
export function textOn(hex: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex);
  if (!m) return '#fafafa';
  const [r, g, b] = [m[1], m[2], m[3]].map((h) => {
    const c = parseInt(h!, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const l = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  // Contrast against white is (1.05)/(l+0.05); against near-black it is (l+0.05)/(0.05). Equal at l ≈ 0.179.
  return l > 0.179 ? '#0a0a0a' : '#fafafa';
}

/** A CSS string literal, safe inside a declaration or `url()`. */
export function cssString(s: string): string {
  return `"${s.replace(/[\\"]/g, '\\$&').replace(/[\n\r\f]/g, ' ')}"`;
}

/**
 * Applies the brand to the page before Angular starts: styles, fonts, title and favicon.
 * Waits briefly for the brand fonts, so the first render and the charts measure with them.
 * A broken brand never stops the portal; problems go to the console.
 */
export async function applyBrand(b: BrandConfig, doc: Document = document): Promise<void> {
  doc.title = portalName(b);
  if (b.favicon) {
    const link = doc.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (link) {
      link.removeAttribute('type');
      link.href = b.favicon;
    }
  }

  const accent = color(b.accent, 'accent');
  const accentDark = color(b.accentDark, 'accentDark') || accent;
  const css = brandCss(b, {
    accent,
    accentText: accent ? textOn(toHex(accent)) : '',
    // Always set for the dark theme too, or its own default accent (white) would win there.
    accentDark,
    accentDarkText: accentDark ? textOn(toHex(accentDark)) : '',
  });

  const fonts = [b.font, b.monoFont].filter((f): f is BrandFont => f !== null);
  for (const f of fonts) {
    if (f.css) {
      const link = doc.createElement('link');
      link.rel = 'stylesheet';
      link.href = f.css;
      link.dataset['brand'] = '';
      doc.head.append(link);
    }
  }
  if (css) {
    const style = doc.createElement('style');
    style.dataset['brand'] = '';
    style.textContent = css;
    doc.head.append(style);
  }
  if (fonts.length && doc.fonts) {
    const loads = fonts.map((f) =>
      doc.fonts.load(`16px ${cssString(f.family)}`).then((faces) => {
        if (!faces.length) console.warn(`config.json brand: font "${f.family}" did not load.`);
      }),
    );
    // Never hold the portal back for long: a slow font swaps in when it arrives.
    await Promise.race([Promise.allSettled(loads), new Promise((r) => setTimeout(r, 1500))]);
  }
}

/** The color if the browser accepts it, else empty with a console warning. */
function color(value: string, key: string): string {
  if (!value) return '';
  if (CSS.supports('color', value)) return value;
  console.warn(`config.json brand.${key}: "${value}" is not a CSS color; using the default.`);
  return '';
}

/** Any CSS color as `#rrggbb`, by letting a canvas normalise it. Colors a canvas cannot express come back as given. */
function toHex(value: string): string {
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return value;
  ctx.fillStyle = '#000000';
  ctx.fillStyle = value;
  return String(ctx.fillStyle);
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

/** The portal's name for the interface: the brand's name, or "daph" without one. */
export function portalName(b: BrandConfig): string {
  return b.name || 'daph';
}

/** A route title with the brand's name in place of "daph": "Graphs · daph" becomes "Graphs · Acme Ops". */
export function brandTitle(title: string, name: string): string {
  return name ? title.replace(/daph$/, name) : title;
}
