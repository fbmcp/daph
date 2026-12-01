// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { token } from '../core/theme';

const SERIES = ['--s1', '--s2', '--s3', '--s4', '--s5', '--s6', '--s7', '--s8'];

/** The CSS token name for series i (e.g. `--s1`). One series alone uses the text color. */
export function seriesToken(i: number, count: number): string {
  if (count === 1) return '--fg';
  return SERIES[i % SERIES.length];
}

/** The color of series i: the theme's series tokens in order. One series alone is drawn in the text color. */
export function seriesColor(i: number, count: number): string {
  return token(seriesToken(i, count));
}

/** The color of the "everything else" series. */
export function otherColor(): string {
  return token('--s-other');
}

/** The CSS variable for series i, for legends drawn in HTML. */
export function seriesVar(i: number, count: number): string {
  return `var(${seriesToken(i, count)})`;
}
