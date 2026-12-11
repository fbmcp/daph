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
