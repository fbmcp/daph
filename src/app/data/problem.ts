// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { REFUSED_HEADER } from '../core/request-signing';

/** The HTTP status of a failed call; 0 when it did not answer. */
export const httpStatus = (e: unknown): number => (e instanceof HttpErrorResponse ? e.status : 0);

/** Why a request was refused: its field errors, else its detail or title. */
export function problemText(e: unknown): string {
  const body = (e as { error?: unknown } | null)?.error as {
    errors?: Record<string, string[]>;
    detail?: string;
    title?: string;
  } | null;
  if (body?.errors)
    return Object.entries(body.errors)
      .map(([k, v]) => `${k}: ${v.join(', ')}`)
      .join('; ');
  return body?.detail ?? body?.title ?? 'invalid';
}

/** The refused fields of a form with what is wrong with each; empty when the refusal names none. */
export function problemFields(e: unknown): Record<string, string> {
  const errors = (e as { error?: { errors?: Record<string, string[]> } } | null)?.error?.errors;
  return Object.fromEntries(Object.entries(errors ?? {}).map(([k, v]) => [k, v.join(' ')]));
}

/** The sentence of the gateway or the proxy when there is too much to do; null for any other error. */
export function tooMuch(e: unknown): string | null {
  const why = e instanceof HttpErrorResponse ? e.headers.get(REFUSED_HEADER) : null;
  return why === 'busy' || why === 'too-many' ? problemText(e) : null;
}

/**
 * A message for the user about a failed call: the text for its status from `byStatus`, else the refused fields, else
 * `fallback`. Errors that are not HTTP errors (a fetch that failed) give their own message.
 */
export function problemMessage(
  e: unknown,
  fallback: string,
  byStatus: Record<number, string> = {},
): string {
  const status = httpStatus(e);
  const wait = tooMuch(e);
  if (wait) return wait;
  if (byStatus[status]) return byStatus[status];
  if (status === 400) return problemText(e);
  if (status === 0 && e instanceof Error && e.message) return e.message;
  return status ? `${fallback} (HTTP ${status})` : fallback;
}
