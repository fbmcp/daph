// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { Api } from '../api/generated/api';
import { getSavedFilters, storeSavedFilters } from '../api/generated/functions';
import { SavedFilter, SavedFiltersDto } from '../api/generated/models';

/**
 * The user's saved filters, kept in fbmcp-c (`/saved-filters`, one list per user). Loaded once for the whole app. Each
 * change is a PUT of the whole list with If-Match; when another tab saved first (412), the list is read again and the
 * change applied to it. Same shape as the workflow groups.
 */
@Injectable({ providedIn: 'root' })
export class SavedFilterStore {
  private readonly api = inject(Api);

  readonly filters = signal<SavedFilter[]>([]);
  readonly error = signal<string | null>(null);
  readonly saving = signal(false);

  private eTag: string | null = null;
  private loading: Promise<void> | null = null;

  load(): Promise<void> {
    this.loading ??= this.read().catch((e) => {
      this.loading = null;
      this.error.set(message(e));
    });
    return this.loading;
  }

  /** Saves the list `change` makes of the current one. True when saved. On 412 the list is read again and `change` runs once more. */
  async save(change: (filters: SavedFilter[]) => SavedFilter[]): Promise<boolean> {
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.load();
      if (this.eTag === null) {
        this.error.set('Could not read your saved filters. Try again.');
        return false;
      }
      for (let attempt = 0; ; attempt++) {
        try {
          const dto: SavedFiltersDto = await this.api.invoke(storeSavedFilters, {
            'If-Match': this.eTag ?? undefined,
            body: { filters: change(this.filters()) },
          });
          this.filters.set(dto.filters);
          this.eTag = dto.eTag;
          return true;
        } catch (e) {
          if (attempt === 0 && e instanceof HttpErrorResponse && e.status === 412) {
            await this.read();
            continue;
          }
          throw e;
        }
      }
    } catch (e) {
      this.error.set(message(e));
      return false;
    } finally {
      this.saving.set(false);
    }
  }

  private async read(): Promise<void> {
    const dto = await this.api.invoke(getSavedFilters);
    this.filters.set(dto.filters);
    this.eTag = dto.eTag;
  }
}

function message(e: unknown): string {
  if (e instanceof HttpErrorResponse) {
    if (e.status === 412) return 'Your saved filters changed in another tab. Try again.';
    const errors = (e.error as { errors?: Record<string, string[]> } | null)?.errors;
    const first = errors && Object.entries(errors)[0];
    if (first) return `${first[0]}: ${first[1][0]}`;
    return `fbmcp-c answered with HTTP ${e.status}.`;
  }
  return 'Something went wrong.';
}
