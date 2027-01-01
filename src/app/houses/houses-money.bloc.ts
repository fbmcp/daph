// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, linkedSignal, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { houseProblem, HousesRepository } from '../data/houses.repository';
import type { LedgerEntry } from '../data/models/houses';
import type { CurrencyMoney } from '../data/models/portfolio';
import { Editor, EditorEvent, isEditorEvent, reduceEditor } from './editor';
import { draftProblem, entryDraft } from './drafts';
import { entryInput } from './inputs';
import { day } from './words';
import { MoneyPeriod, OpenRent, openRents, periodRange } from './money';

export interface HousesMoneyState {
  period: MoneyPeriod;
  /** Null: the currency of most houses. */
  currency: string | null;
  /** Every entry of the period is listed, not only the first ones. */
  allEntries: boolean;
  /** Its draft also holds the house, as `house`. */
  editor: Editor | null;
  /** The last thing done, or why it failed. */
  message: { ok: boolean; text: string } | null;
}

export type HousesMoneyEvent =
  | { type: 'periodPicked'; period: MoneyPeriod }
  | { type: 'currencyPicked'; currency: string }
  | { type: 'allEntriesPressed' }
  | { type: 'addPressed'; houseId: string }
  | { type: 'editPressed'; entry: LedgerEntry }
  | { type: 'savePressed' }
  | { type: 'deletePressed'; houseId: string; id: string }
  | { type: 'rentPaidPressed'; rent: OpenRent }
  | { type: 'refreshPressed' }
  | { type: 'written'; ok: boolean; text: string }
  | EditorEvent;

/** The money of one period. */
interface Books {
  range: { from: string; to: string };
  money: CurrencyMoney[];
  entries: LedgerEntry[];
}

const today = (): string => new Date().toISOString().slice(0, 10);

/** The money of all houses: the rents to collect, a period's income and costs, and the form on an entry. */
@Injectable()
export class HousesMoneyBloc extends Bloc<HousesMoneyEvent, HousesMoneyState> {
  private readonly repo = inject(HousesRepository);

  /** The houses' names and currencies, and the data clock's today. */
  readonly summary = resource({ loader: () => this.repo.summary() });
  readonly asOf = computed(() => (this.summary.hasValue() ? this.summary.value().asOf : undefined));
  readonly houses = computed(
    () =>
      new Map((this.summary.hasValue() ? this.summary.value().houses : []).map((h) => [h.id, h])),
  );

  readonly tenancies = resource({
    params: () => this.asOf(),
    loader: () => this.repo.allTenancies(),
  });
  readonly rents = computed(() =>
    this.tenancies.hasValue() ? openRents(this.tenancies.value(), this.houses()) : [],
  );

  // Its own signal, so typing in the form does not read the books again.
  private readonly period = computed(() => this.state().period);
  readonly books = resource({
    params: () => {
      const asOf = this.asOf();
      return asOf ? periodRange(this.period(), asOf) : undefined;
    },
    loader: async ({ params: range }): Promise<Books> => {
      const [money, entries] = await Promise.all([
        this.repo.money(range.from, range.to),
        this.repo.allLedger(range.from, range.to),
      ]);
      return { range, money, entries };
    },
  });
  /** The books on screen: the last ones stay until the next period's are read, so the page does not jump. */
  readonly shown = linkedSignal<Books | null, Books | null>({
    source: () => (this.books.hasValue() ? this.books.value() : null),
    computation: (now, before) => now ?? before?.value ?? null,
  });
  /** The money in the picked currency. */
  readonly money = computed(() => {
    const all = this.shown()?.money ?? [];
    return all.find((m) => m.currency === this.state().currency) ?? all[0] ?? null;
  });
  readonly entries = computed(() => {
    const currency = this.money()?.currency;
    return (this.shown()?.entries ?? []).filter(
      (e) => this.houses().get(e.houseId)?.currency === currency,
    );
  });

  constructor() {
    super({ period: 'year', currency: null, allEntries: false, editor: null, message: null });
  }

  protected reduce(state: HousesMoneyState, event: HousesMoneyEvent): HousesMoneyState {
    if (isEditorEvent(event)) {
      const editor = reduceEditor(state.editor, event);
      return editor === state.editor ? state : { ...state, editor };
    }
    switch (event.type) {
      case 'periodPicked':
        return { ...state, period: event.period, allEntries: false };
      case 'currencyPicked':
        return { ...state, currency: event.currency, allEntries: false };
      case 'allEntriesPressed':
        return { ...state, allEntries: true };
      case 'addPressed':
      case 'editPressed': {
        const entry = event.type === 'editPressed' ? event.entry : null;
        const house = event.type === 'editPressed' ? event.entry.houseId : event.houseId;
        return {
          ...state,
          message: null,
          editor: {
            kind: 'entry',
            id: entry?.id ?? null,
            draft: { ...entryDraft(entry, today()), house },
            problem: null,
            saving: false,
          },
        };
      }
      case 'deletePressed':
        return { ...state, editor: null };
      case 'written':
        return { ...state, message: { ok: event.ok, text: event.text } };
      default:
        return state;
    }
  }

  protected override handle(event: HousesMoneyEvent, state: HousesMoneyState): void {
    switch (event.type) {
      case 'savePressed':
        void this.save(state.editor);
        break;
      case 'deletePressed':
        void this.write(async () => {
          await this.repo.deleteLedgerEntry(event.houseId, event.id);
          return 'The entry is deleted.';
        });
        break;
      case 'rentPaidPressed': {
        const { tenancy, rent } = event.rent;
        void this.write(async () => {
          await this.repo.payRent(tenancy.houseId, tenancy.id, rent.dueOn, today());
          return `The rent of ${day(rent.dueOn)} from ${tenancy.tenantName} is paid.`;
        });
        break;
      }
      case 'written':
        // A deleted entry can be a rent, which is then unpaid again.
        if (event.ok) this.reload();
        break;
      case 'refreshPressed':
        this.summary.reload();
        this.reload();
        break;
    }
  }

  private reload(): void {
    this.tenancies.reload();
    this.books.reload();
  }

  private async save(ed: Editor | null): Promise<void> {
    if (!ed || ed.saving) return;
    const houseId = String(ed.draft['house']);
    const problem = houseId ? draftProblem('entry', ed.draft) : 'Pick a house.';
    if (problem) return this.add({ type: 'saveFailed', problem });
    this.add({ type: 'saveStarted' });
    try {
      await this.repo.saveLedgerEntry(houseId, ed.id, entryInput(ed.draft));
      this.add({ type: 'editorClosed' });
      this.add({ type: 'written', ok: true, text: 'The entry is saved.' });
    } catch (e) {
      this.add({ type: 'saveFailed', problem: houseProblem(e, 'The entry could not be saved') });
    }
  }

  private async write(call: () => Promise<string>): Promise<void> {
    try {
      this.add({ type: 'written', ok: true, text: await call() });
    } catch (e) {
      this.add({ type: 'written', ok: false, text: houseProblem(e, 'It could not be saved') });
    }
  }
}
