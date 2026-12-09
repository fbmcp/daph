// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import {
  carriedParams,
  filterFromParams,
  filterToParams,
  GlobalFilter,
  isEmptyFilter,
} from './global-filter';

/** The pages the top bar filters. Dashboards keep their own bar, and Settings has none. */
export const FILTERED_PAGES = ['overview', 'explore', 'fleet', 'subject'];

/**
 * The filter of the top bar, read from the URL (so a link, Back and a reload all keep it). The pages read `filter()`;
 * the bar and saved filters write it with `set()`. Links between the filtered pages add `carry()`.
 */
@Injectable({ providedIn: 'root' })
export class FilterState {
  private readonly router = inject(Router);

  private readonly url = signal(this.router.url);

  /** The first part of the path: `explore`, `settings`… */
  readonly page = computed(() => this.url().split(/[?#]/)[0].split('/')[1] ?? '');
  readonly filtered = computed(() => FILTERED_PAGES.includes(this.page()));
  readonly filter = computed<GlobalFilter>(() =>
    this.filtered()
      ? filterFromParams(this.router.parseUrl(this.url()).queryParams)
      : { workflows: [], where: [] },
  );
  readonly empty = computed(() => isEmptyFilter(this.filter()));
  /** The query parameters a link to another filtered page adds; none off the filtered pages, so Dashboards stay apart. */
  readonly carry = computed(() => (this.filtered() ? carriedParams(this.filter()) : {}));

  constructor() {
    this.router.events.subscribe((e) => {
      if (e instanceof NavigationEnd) this.url.set(e.urlAfterRedirects);
    });
  }

  /** Query parameters for a link: the filter plus the link's own. */
  link(extra: Record<string, string | null | undefined> = {}): Record<string, string | null | undefined> {
    return { ...this.carry(), ...extra };
  }

  /** Makes `f` the filter: sets or clears each of its keys and keeps the page's others. */
  set(f: GlobalFilter): void {
    void this.router.navigate([], { queryParams: filterToParams(f), queryParamsHandling: 'merge' });
  }

  clear(): void {
    this.set({ workflows: [], where: [] });
  }
}
