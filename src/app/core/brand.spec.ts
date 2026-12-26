// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import {
  BRAND_PRESETS,
  brandCss,
  brandTitle,
  cssString,
  portalName,
  readBrand,
  resolveBrandPreset,
  textOn,
} from './brand';

const noColors = { accent: '', accentText: '', accentDark: '', accentDarkText: '' };

describe('readBrand', () => {
  it('leaves everything empty when the section is missing or malformed', () => {
    for (const raw of [undefined, null, 'green', [1], {}]) {
      expect(readBrand(raw)).toEqual({
        name: '',
        logo: '',
        logoDark: '',
        favicon: '',
        accent: '',
        accentDark: '',
        font: null,
        monoFont: null,
      });
    }
  });

  it('reads the keys, trims them and ignores a font without a family', () => {
    const b = readBrand({
      name: ' Acme ',
      logo: 'brand/logo.svg',
      accent: '#16a34a',
      accentDark: 42,
      font: { family: 'Inter', src: 'brand/Inter.woff2' },
      monoFont: { src: 'brand/mono.woff2' },
    });
    expect(b.name).toBe('Acme');
    expect(b.logo).toBe('brand/logo.svg');
    expect(b.accent).toBe('#16a34a');
    expect(b.accentDark).toBe('');
    expect(b.font).toEqual({ family: 'Inter', src: 'brand/Inter.woff2', css: '' });
    expect(b.monoFont).toBeNull();
  });

  it('resolves all five built-in vertical presets by brand name and domain alias', () => {
    const cases: [string, keyof typeof BRAND_PRESETS, string][] = [
      ['prehead', 'prehead', 'prehead'],
      ['monitoring', 'prehead', 'prehead'],
      ['closr', 'closr', 'closr'],
      ['real-estate', 'closr', 'closr'],
      ['stayd', 'stayd', 'stayd'],
      ['hotels', 'stayd', 'stayd'],
      ['nautes', 'nautes', 'nautes'],
      ['financials', 'nautes', 'nautes'],
      ['scholasticOS', 'scholasticos', 'scholasticOS'],
      ['schools', 'scholasticos', 'scholasticOS'],
    ];
    for (const [input, key, expectedName] of cases) {
      expect(resolveBrandPreset(input)).toEqual(BRAND_PRESETS[key]);
      expect(readBrand(input)).toEqual(BRAND_PRESETS[key]);
      expect(readBrand({ preset: ` ${input.toUpperCase()} ` }).name).toBe(expectedName);
    }
  });

  it('allows explicit fields to override a built-in preset while preserving unspecified defaults', () => {
    const b = readBrand({
      preset: 'closr',
      name: 'My Agency',
      accent: '#000000',
    });
    expect(b.name).toBe('My Agency');
    expect(b.accent).toBe('#000000');
    expect(b.accentDark).toBe(BRAND_PRESETS.closr.accentDark);
    expect(b.logo).toBe('brands/closr/logo.svg');
    expect(b.logoDark).toBe('brands/closr/logo-dark.svg');
    expect(b.favicon).toBe('brands/closr/favicon.svg');
  });

  it('ignores an unknown preset while keeping explicit fields', () => {
    const b = readBrand({ preset: 'unknown-vertical', name: 'Custom' });
    expect(b.name).toBe('Custom');
    expect(b.logo).toBe('');
    expect(b.accent).toBe('');
  });
});

describe('brandCss', () => {
  it('is empty for an empty brand, so the portal looks like daph', () => {
    expect(brandCss(readBrand({}), noColors)).toBe('');
  });

  it('sets the accent in both themes, above the theme rules of styles.css', () => {
    const css = brandCss(readBrand({ accent: '#16a34a' }), {
      accent: '#16a34a',
      accentText: '#fafafa',
      accentDark: '#16a34a',
      accentDarkText: '#fafafa',
    });
    expect(css).toContain('html:root { --accent: #16a34a; --accent-fg: #fafafa; }');
    expect(css).toContain("html:root:not([data-theme='light'])");
    expect(css).toContain("html:root[data-theme='dark'] { --accent: #16a34a;");
  });

  it('declares a font file and puts the family in front of the fallbacks', () => {
    const css = brandCss(
      readBrand({
        font: { family: 'Inter', src: 'brand/Inter.woff2' },
        monoFont: { family: 'IBM Plex Mono', css: 'https://fonts.example/plex.css' },
      }),
      noColors,
    );
    expect(css).toContain('@font-face { font-family: "Inter"; src: url("brand/Inter.woff2");');
    expect(css).toContain('--ub-font: "Inter", system-ui');
    expect(css).toContain('--ub-mono: "IBM Plex Mono", ui-monospace');
    // A stylesheet font is linked by applyBrand, not declared here.
    expect(css).not.toContain('plex.css');
  });
});

describe('textOn', () => {
  it('picks white text on dark accents and black text on light ones', () => {
    expect(textOn('#0a0a0a')).toBe('#fafafa');
    expect(textOn('#166534')).toBe('#fafafa');
    expect(textOn('#4ade80')).toBe('#0a0a0a');
    expect(textOn('#fde047')).toBe('#0a0a0a');
  });
});

describe('cssString', () => {
  it('cannot break out of the declaration', () => {
    expect(cssString('a"; } body { x: "')).toBe('"a\\"; } body { x: \\""');
    expect(cssString('a\\b\nc')).toBe('"a\\\\b c"');
  });
});

describe('brandTitle', () => {
  it('puts the brand name in place of daph, and keeps daph without one', () => {
    expect(brandTitle('Graphs · daph', 'Acme Ops')).toBe('Graphs · Acme Ops');
    expect(brandTitle('Graphs · daph', '')).toBe('Graphs · daph');
  });
});

describe('portalName', () => {
  it('is the brand name, or daph without one', () => {
    expect(portalName(readBrand({ name: 'Acme Ops' }))).toBe('Acme Ops');
    expect(portalName(readBrand({}))).toBe('daph');
  });
});
