// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Router } from '@angular/router';
import { Access } from '../core/access';
import { Bloc } from '../core/bloc/bloc';
import { HomesRepository } from '../data/homes.repository';
import { houseProblem, HousesRepository } from '../data/houses.repository';
import { Editor, EditorEvent, isEditorEvent, reduceEditor } from './editor';
import { houseMarket, marketHint, toCompare } from './house-market';
import { draftProblem, houseDraft } from './drafts';
import { PlaceOption, placeOptions, placePicked } from './fields';
import { houseInput } from './inputs';

export interface MyHousesState {
  /** The currency the money figures are in; null: the one of most houses. */
  currency: string | null;
  editor: Editor | null;
}

export type MyHousesEvent =
  /** The page was opened to add a house (`?add=1`). */
  | { type: 'addLinked' }
  | { type: 'currencyPicked'; currency: string }
  /** The area field is left: a known area says the city and the currency. */
  | { type: 'placeTyped'; places: readonly PlaceOption[] }
  | { type: 'addPressed' }
  | { type: 'savePressed' }
  | { type: 'refreshPressed' }
  | EditorEvent;

/** My houses: the portfolio's figures and timeline, each house's card, and adding a house. */
@Injectable()
export class MyHousesBloc extends Bloc<MyHousesEvent, MyHousesState> {
  private readonly repo = inject(HousesRepository);
  private readonly router = inject(Router);
  private readonly access = inject(Access);

  private readonly homes = inject(HomesRepository);

  readonly summary = resource({
    params: () => ({ currency: this.state().currency }),
    loader: ({ params }) => this.repo.summary(params.currency),
  });
  readonly archived = resource({ loader: () => this.repo.houses(true) });

  private readonly cities = resource({
    // Someone who only helps with the houses of others sees no market until they have a house of their own.
    params: () => this.access.may('data.read') || undefined,
    loader: () => this.homes.cities(),
  });
  /** The areas a house can be in; empty when no city's sales or rents are read. */
  readonly places = computed(() => placeOptions(this.cities.hasValue() ? this.cities.value() : []));

  /** What a new house's money is in until its area says otherwise: as the other houses, or the first city's. */
  readonly homeCurrency = computed(
    () =>
      (this.summary.hasValue() ? this.summary.value().currency : null) ??
      this.places()[0]?.currency ??
      'EUR',
  );

  /** One line per house on how it stands in its market, by the house's id. */
  readonly hints = resource({
    params: () => {
      const known = new Set(this.places().map((p) => p.id));
      const ids = this.summary.hasValue()
        ? this.summary.value().houses.filter((h) => h.placeId && known.has(h.placeId))
        : [];
      return ids.length ? ids.map((h) => h.id).join() : undefined;
    },
    loader: async () => {
      const lines = await Promise.all(
        (await this.repo.houses(false)).map(async (h) => {
          const home = toCompare(h);
          if (!home) return null;
          try {
            const line = marketHint(houseMarket(h, home, await this.homes.compare(home)));
            return line ? ([h.id, line] as const) : null;
          } catch {
            // A card without its market line is still a card.
            return null;
          }
        }),
      );
      return new Map(lines.filter((l) => l !== null));
    },
  });

  constructor() {
    super({ currency: null, editor: null });
  }

  protected reduce(state: MyHousesState, event: MyHousesEvent): MyHousesState {
    if (isEditorEvent(event)) {
      const editor = reduceEditor(state.editor, event);
      return editor === state.editor ? state : { ...state, editor };
    }
    switch (event.type) {
      case 'currencyPicked':
        return { ...state, currency: event.currency };
      case 'placeTyped':
        return state.editor
          ? {
              ...state,
              editor: { ...state.editor, draft: placePicked(state.editor.draft, event.places) },
            }
          : state;
      case 'addLinked':
      case 'addPressed':
        return {
          ...state,
          editor: {
            kind: 'house',
            id: null,
            draft: houseDraft(null, [], this.homeCurrency()),
            problem: null,
            saving: false,
          },
        };
      default:
        return state;
    }
  }

  protected override handle(event: MyHousesEvent, state: MyHousesState): void {
    if (event.type === 'fieldChanged' && event.key === 'place')
      this.add({ type: 'placeTyped', places: this.places() });
    // The address forgets it, so a reload or Back does not open the form again.
    if (event.type === 'addLinked') void this.router.navigate(['/houses'], { replaceUrl: true });
    if (event.type === 'savePressed') void this.save(state);
    if (event.type === 'refreshPressed') {
      void this.repo.summary(state.currency, true).then(() => this.summary.reload());
      this.archived.reload();
    }
  }

  private async save(state: MyHousesState): Promise<void> {
    const ed = state.editor;
    if (!ed || ed.saving) return;
    const problem = draftProblem('house', ed.draft, this.places());
    if (problem) return this.add({ type: 'saveFailed', problem });
    this.add({ type: 'saveStarted' });
    try {
      const house = await this.repo.saveHouse(null, houseInput(ed.draft, this.places()));
      // The first house makes its owner a full user. If that does not show now, it does at the next sign-in.
      if (!this.access.may('data.read')) await this.access.renew().catch(() => undefined);
      this.add({ type: 'editorClosed' });
      void this.router.navigate(['/houses', house.id]);
    } catch (e) {
      this.add({ type: 'saveFailed', problem: houseProblem(e, 'The house could not be saved') });
    }
  }
}
