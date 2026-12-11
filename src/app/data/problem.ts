// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';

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
  if (byStatus[status]) return byStatus[status];
  if (status === 400) return problemText(e);
  if (status === 0 && e instanceof Error && e.message) return e.message;
  return status ? `${fallback} (HTTP ${status})` : fallback;
}
