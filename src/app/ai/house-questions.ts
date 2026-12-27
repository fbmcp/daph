// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, Injector, resource } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { ownHousesPortal, PORTAL_CONFIG } from '../core/config';
import { HousesRepository } from '../data/houses.repository';
import { AskPanel } from './ask-panel';
import { AssistService, ScopeContext } from './assist';

/** The unified real-estate vertical preset and own-houses sub-domain. */
export const HOUSES_PRESET = 'real-estate';
export const HOUSES_DOMAIN = 'own-houses' as const;

export function isOwnHousesScope(scope: ScopeContext | null | undefined): boolean {
  return scope?.domain === HOUSES_DOMAIN || scope?.preset === 'houses';
}

const PAGES = /^\/(home|houses|calendar|money|tasks|reviews)([/?#]|$)/;

/** The house a page is about, from its address; null on the pages of all houses. */
export function houseOf(url: string): string | null {
  return /^\/houses\/([0-9a-f-]{36})([/?#]|$)/i.exec(url)?.[1] ?? null;
}

/** Questions about the user's own houses: whether they can be asked, and what the page is about. */
@Injectable({ providedIn: 'root' })
export class HouseQuestions {
  private readonly injector = inject(Injector);
  private readonly router = inject(Router);
  private readonly assist = inject(AssistService);
  private readonly ownHouses = ownHousesPortal(inject(PORTAL_CONFIG));

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  /** The assistant is on and can read the houses (via real-estate MCP CRUD or legacy houses flag). */
  readonly possible = computed(
    () => this.ownHouses && (Boolean(this.assist.hasCrud?.('real-estate')) || this.assist.houses()),
  );

  /** A page of the houses is showing, and its chat can answer. */
  readonly here = computed(() => this.possible() && PAGES.test(this.url()));

  private readonly house = resource({
    params: () => (this.here() && houseOf(this.url())) || undefined,
    loader: ({ params }) => this.injector.get(HousesRepository).house(params),
  });

  /** Sent with each question: on a house's page, "it" is that house. */
  readonly scope = computed<ScopeContext>(() => {
    const id = houseOf(this.url());
    const name = id && this.house.hasValue() ? this.house.value().name + ' ' : '';
    return {
      preset: HOUSES_PRESET,
      domain: HOUSES_DOMAIN,
      workspace: 'Your houses',
      ...(id ? { entity: `${name}(house id ${id})` } : {}),
    };
  });

  /** The name of the house the page is about. */
  readonly houseName = computed(() =>
    houseOf(this.url()) && this.house.hasValue() ? this.house.value().name : null,
  );

  /** Asks in the chat of the page, or of Home when the page has none. */
  async ask(question: string): Promise<void> {
    if (!this.here()) await this.router.navigateByUrl('/home');
    await this.injector.get(AskPanel).ask(question, this.scope());
  }
}
