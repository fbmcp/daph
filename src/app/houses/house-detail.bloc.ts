// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, linkedSignal, resource } from '@angular/core';
import { Router } from '@angular/router';
import { Bloc } from '../core/bloc/bloc';
import { HomesRepository } from '../data/homes.repository';
import { houseProblem, HousesRepository, StayRef } from '../data/houses.repository';
import type { Page } from '../data/pages';
import type {
  Booking,
  House,
  HouseFact,
  LedgerEntry,
  MaintenanceTask,
  Rent,
  StayContact,
  Tenancy,
} from '../data/models/houses';
import { Editor, EditorEvent, isEditorEvent, reduceEditor } from './editor';
import {
  bookingDraft,
  contactDraft,
  draftProblem,
  entryDraft,
  factDraft,
  houseDraft,
  pricesDraft,
  taskDraft,
  tenancyDraft,
} from './drafts';
import { Draft, EditorKind, placeOptions, PlaceOption } from './fields';
import {
  bookingInput,
  doneInput,
  entryInput,
  factInput,
  houseInput,
  pricesInput,
  taskInput,
  tenancyInput,
} from './inputs';
import { gridRange } from './month-grid';
import { day } from './words';
import { houseMarket, toCompare } from './house-market';

/** The lists that are read in part. */
export type HouseList = 'booking' | 'task' | 'entry';

/** How many rows of a list are read at first. */
export const FIRST_ROWS = 100;

const FIRST: Record<HouseList, number> = {
  booking: FIRST_ROWS,
  task: FIRST_ROWS,
  entry: FIRST_ROWS,
};

export interface HouseDetailState {
  houseId: string;
  editor: Editor | null;
  /** The stay whose details are open. It stays picked while its form is open, so Cancel goes back to it. */
  stayId: string | null;
  /** The calendar tab is open. The tab itself is in the address; the page passes it on. */
  calendarShown: boolean;
  /** The calendar's month ("2026-12"); null: the month of the data clock's today. */
  month: string | null;
  /** How many rows of each list are read. */
  rows: Record<HouseList, number>;
  /** All entries of what guests should know are shown, not only the first. */
  allFacts: boolean;
  /** The last thing done, or why it failed. */
  message: { kind: 'ok' | 'error'; text: string } | null;
}

/** What a form can edit. Prices have no record: they are set for a range. */
export type HouseRecord = House | Booking | Tenancy | MaintenanceTask | LedgerEntry | HouseFact;

export type HouseDetailEvent =
  | { type: 'opened'; houseId: string; calendar: boolean }
  | {
      type: 'editPressed';
      kind: EditorKind;
      record: HouseRecord | null;
      /** For a house: the areas it can be in. */
      places?: readonly PlaceOption[];
      /** For a new record: the date it starts on (a booking's check-in), instead of today. */
      on?: string;
      /** For a new tenancy: the house's monthly rent. */
      usualRent?: number | null;
    }
  | { type: 'staysRetried' }
  | { type: 'factsRetried' }
  | { type: 'factsToggled' }
  | { type: 'morePressed'; list: HouseList }
  | { type: 'monthPicked'; month: string | null }
  | { type: 'stayPicked'; id: string }
  | { type: 'stayClosed' }
  | { type: 'savePressed' }
  | { type: 'deletePressed'; kind: EditorKind; id: string }
  | { type: 'markDonePressed'; task: MaintenanceTask }
  | { type: 'rentPaidPressed'; tenancy: Tenancy; rent: Rent }
  | { type: 'samePersonPressed'; stayId: string }
  | { type: 'otherPersonPressed' }
  | { type: 'personDeleted' }
  | { type: 'archiveToggled' }
  | { type: 'written'; ok: boolean; text: string; reload: EditorKind[] }
  | EditorEvent;

const today = (): string => new Date().toISOString().slice(0, 10);

/** One house: its figures, bookings, tenancies, prices, maintenance and money, and every form on them. */
@Injectable()
export class HouseDetailBloc extends Bloc<HouseDetailEvent, HouseDetailState> {
  private readonly repo = inject(HousesRepository);
  private readonly homes = inject(HomesRepository);
  private readonly router = inject(Router);

  private readonly id = computed(() => this.state().houseId || undefined);

  readonly house = resource({
    params: () => this.id(),
    loader: ({ params }) => this.repo.house(params),
  });
  readonly summary = resource({
    params: () => this.id(),
    loader: ({ params }) => this.repo.houseSummary(params),
  });
  /** The bookings, the latest first. */
  readonly bookings = this.list('booking', (id, count) => this.repo.bookings(id, count));
  /** The platform's booking that is open, in its form or its details: only its notes change here. */
  readonly platformBooking = computed(() => {
    const { editor: ed, stayId } = this.state();
    const id = ed ? (ed.kind === 'booking' ? ed.id : null) : stayId;
    if (!id) return null;
    const known = [
      ...(this.calendarBookings.hasValue() ? this.calendarBookings.value() : []),
      ...(this.bookings.page()?.items ?? []),
    ];
    return known.find((b) => b.id === id && b.source !== null) ?? null;
  });
  /** The booking or tenancy whose details or form are open. */
  private readonly openStay = computed<StayRef | undefined>(
    () => {
      const { editor: ed, stayId, houseId } = this.state();
      if (ed)
        return (ed.kind === 'booking' || ed.kind === 'tenancy') && ed.id
          ? { kind: ed.kind, houseId, id: ed.id }
          : undefined;
      if (!stayId) return undefined;
      const rented =
        this.tenancies.hasValue() && this.tenancies.value().some((t) => t.id === stayId);
      return { kind: rented ? 'tenancy' : 'booking', houseId, id: stayId };
    },
    { equal: (a, b) => a?.id === b?.id && a?.kind === b?.kind },
  );
  /** Read only while a stay is open. */
  readonly contact = resource({
    params: () => this.openStay(),
    loader: async ({ params }): Promise<StayContact & { id: string }> => {
      const contact = await this.repo.contact(params);
      this.add({ type: 'contactRead', id: params.id, contact });
      return { ...contact, id: params.id };
    },
  });
  readonly tenancies = resource({
    params: () => this.id(),
    loader: ({ params }) => this.repo.tenancies(params),
  });
  /** The data clock's today, once the figures are read. */
  readonly asOf = computed(() =>
    this.summary.hasValue() && this.summary.value() ? this.summary.value()!.asOf : today(),
  );
  /** The calendar knows its month: the data's today is read (or cannot be), or a month was picked. */
  readonly monthKnown = computed(
    () => this.state().month !== null || this.summary.hasValue() || !!this.summary.error(),
  );
  readonly calendarMonth = computed(() => this.state().month ?? this.asOf().slice(0, 7));
  private readonly calendarShown = computed(() => this.state().calendarShown);
  private readonly calendarYear = computed(() => Number(this.calendarMonth().slice(0, 4)));
  /**
   * The bookings around the calendar's month; read only while the calendar is shown. The years before and after are
   * in it: a stay lasts up to a year, so all that shares a night with a stay on screen is there too.
   */
  readonly calendarBookings = resource({
    params: () => {
      const id = this.id();
      const year = this.calendarYear();
      return id && this.calendarShown() && this.monthKnown() ? { id, year } : undefined;
    },
    loader: ({ params: { id, year } }) =>
      this.repo.bookingsBetween(id, `${year - 1}-01-01`, `${year + 2}-01-01`),
  });
  /** What the calendar's nights cost; read only while the calendar is shown. */
  readonly prices = resource({
    // Each value is its own signal, so typing in a form does not read the prices again.
    params: () => {
      const id = this.id();
      const month = this.calendarMonth();
      return id && this.calendarShown() && this.monthKnown() ? { id, month } : undefined;
    },
    loader: ({ params: { id, month } }) => {
      const { from, to } = gridRange(month);
      return this.repo.prices(id, from, to);
    },
  });
  readonly maintenance = this.list('task', (id, count) => this.repo.maintenance(id, count));
  readonly ledger = this.list('entry', (id, count) => this.repo.ledger(id, count));

  /** What the owner wrote for guests and tenants. */
  readonly facts = resource({
    params: () => this.id(),
    loader: ({ params }) => this.repo.facts(params),
  });

  private readonly cities = resource({ loader: () => this.homes.cities() });
  /** The areas a house can be in; empty when no city's sales or rents are read. */
  readonly places = computed(() => placeOptions(this.cities.hasValue() ? this.cities.value() : []));

  /** The house against similar homes; null when nothing similar was sold or rented. */
  readonly market = resource({
    params: () => {
      const h = this.house.hasValue() ? this.house.value() : undefined;
      const home = h && this.places().some((p) => p.id === h.placeId) ? toCompare(h) : null;
      return h && home ? { h, home } : undefined;
    },
    loader: async ({ params: { h, home } }) => houseMarket(h, home, await this.homes.compare(home)),
  });

  constructor() {
    super({
      houseId: '',
      editor: null,
      stayId: null,
      calendarShown: false,
      month: null,
      rows: FIRST,
      allFacts: false,
      message: null,
    });
  }

  /** The first rows of one of the house's lists. While more are read, the ones before stay. */
  private list<T>(kind: HouseList, read: (houseId: string, count: number) => Promise<Page<T>>) {
    const count = computed(() => this.state().rows[kind]);
    const ref = resource({
      params: () => {
        const id = this.id();
        return id ? { id, count: count() } : undefined;
      },
      loader: ({ params }) => read(params.id, params.count),
    });
    const page = linkedSignal<{ id?: string; page: Page<T> | null }, Page<T> | null>({
      source: () => ({ id: this.id(), page: ref.hasValue() ? (ref.value() ?? null) : null }),
      computation: (now, before) =>
        now.page ?? (before && before.source.id === now.id ? before.value : null),
    });
    return {
      page: page.asReadonly(),
      loading: ref.isLoading,
      error: ref.error,
      reload: () => ref.reload(),
    };
  }

  protected reduce(state: HouseDetailState, event: HouseDetailEvent): HouseDetailState {
    if (isEditorEvent(event)) {
      const editor = reduceEditor(state.editor, event);
      return editor === state.editor ? state : { ...state, editor };
    }
    switch (event.type) {
      case 'opened':
        if (event.houseId !== state.houseId)
          return {
            ...state,
            houseId: event.houseId,
            calendarShown: event.calendar,
            stayId: null,
            message: null,
            month: null,
            rows: FIRST,
            allFacts: false,
          };
        return event.calendar === state.calendarShown
          ? state
          : { ...state, calendarShown: event.calendar };
      case 'editPressed':
        return {
          ...state,
          message: null,
          editor: {
            kind: event.kind,
            id: event.record?.id ?? null,
            draft: { ...draftOf(event), ...this.knownContact(event.record?.id) },
            problem: null,
            saving: false,
          },
        };
      case 'stayPicked':
        return { ...state, stayId: event.id, message: null };
      case 'stayClosed':
        return state.stayId === null ? state : { ...state, stayId: null };
      case 'morePressed':
        return {
          ...state,
          rows: { ...state.rows, [event.list]: state.rows[event.list] * 2 },
        };
      case 'factsToggled':
        return { ...state, allFacts: !state.allFacts };
      case 'monthPicked':
        return event.month === state.month ? state : { ...state, month: event.month };
      case 'deletePressed':
        // A form left open over the record being deleted would save to nothing.
        return {
          ...state,
          editor: state.editor?.id === event.id ? null : state.editor,
          stayId: state.stayId === event.id ? null : state.stayId,
        };
      case 'written':
        return { ...state, message: { kind: event.ok ? 'ok' : 'error', text: event.text } };
      default:
        return state;
    }
  }

  protected override handle(event: HouseDetailEvent, state: HouseDetailState): void {
    switch (event.type) {
      case 'savePressed':
        void this.save(state);
        break;
      case 'deletePressed':
        void this.remove(state, event.kind, event.id);
        break;
      case 'markDonePressed':
        void this.write(
          () =>
            this.repo.saveMaintenance(state.houseId, event.task.id, doneInput(event.task, today())),
          (saved) =>
            saved.next
              ? `“${event.task.title}” is done. The next one is due ${saved.next.dueDate}.`
              : `“${event.task.title}” is done.`,
          ['task', 'entry'],
        );
        break;
      case 'rentPaidPressed':
        void this.write(
          () => this.repo.payRent(state.houseId, event.tenancy.id, event.rent.dueOn, today()),
          () =>
            `The rent of ${day(event.rent.dueOn)} from ${event.tenancy.tenantName} is paid. It is under Financials.`,
          ['tenancy', 'entry'],
        );
        break;
      case 'archiveToggled': {
        const h = this.house.hasValue() ? this.house.value() : undefined;
        if (h)
          void this.write(
            () =>
              this.repo.saveHouse(h.id, { ...houseInput(houseDraft(h)), archived: !h.archived }),
            () =>
              h.archived
                ? 'The house is active again.'
                : 'The house is archived: it is left out of the totals.',
            ['house'],
          );
        break;
      }
      case 'samePersonPressed':
        void this.person((stay) => this.repo.samePerson(stay, event.stayId));
        break;
      case 'otherPersonPressed':
        void this.person((stay) => this.repo.otherPerson(stay));
        break;
      case 'personDeleted':
        this.add({ type: 'stayClosed' });
        this.add({
          type: 'written',
          ok: true,
          text: 'Their details are deleted.',
          reload: ['booking', 'tenancy', 'entry'],
        });
        break;
      case 'staysRetried':
        this.bookings.reload();
        this.calendarBookings.reload();
        this.tenancies.reload();
        break;
      case 'factsRetried':
        this.facts.reload();
        break;
      case 'written':
        this.reload(event.reload);
        break;
    }
  }

  private async save(state: HouseDetailState): Promise<void> {
    const ed = state.editor;
    if (!ed || ed.saving) return;
    const problem = draftProblem(ed.kind, ed.draft, this.places());
    if (problem) return this.add({ type: 'saveFailed', problem });
    this.add({ type: 'saveStarted' });
    const houseId = state.houseId;
    try {
      let text: string;
      let reload: EditorKind[];
      switch (ed.kind) {
        case 'house':
          await this.repo.saveHouse(houseId, houseInput(ed.draft, this.places()));
          [text, reload] = ['The house is saved.', ['house']];
          break;
        case 'booking':
          await this.repo.saveBooking(houseId, ed.id, bookingInput(ed.draft));
          [text, reload] = ['The booking is saved.', ['booking']];
          break;
        case 'tenancy':
          await this.repo.saveTenancy(houseId, ed.id, tenancyInput(ed.draft));
          [text, reload] = ['The tenancy is saved.', ['tenancy']];
          break;
        case 'prices':
          await this.repo.savePrices(houseId, pricesInput(ed.draft));
          [text, reload] = ['The prices are saved.', ['prices']];
          break;
        case 'task': {
          const saved = await this.repo.saveMaintenance(houseId, ed.id, taskInput(ed.draft));
          text = saved.next
            ? `The task is saved. The next one is due ${saved.next.dueDate}.`
            : 'The task is saved.';
          reload = ['task', 'entry'];
          break;
        }
        case 'entry':
          await this.repo.saveLedgerEntry(houseId, ed.id, entryInput(ed.draft));
          [text, reload] = ['The entry is saved.', ['entry', 'tenancy']];
          break;
        case 'fact':
          await this.repo.saveFact(houseId, ed.id, factInput(ed.draft));
          [text, reload] = ['The entry is saved.', ['fact']];
          break;
      }
      this.add({ type: 'stayClosed' });
      this.add({ type: 'editorClosed' });
      this.add({ type: 'written', ok: true, text, reload });
    } catch (e) {
      this.add({ type: 'saveFailed', problem: houseProblem(e, 'It could not be saved') });
    }
  }

  private async remove(state: HouseDetailState, kind: EditorKind, id: string): Promise<void> {
    const houseId = state.houseId;
    if (kind === 'house') {
      try {
        await this.repo.deleteHouse(houseId);
        void this.router.navigate(['/houses']);
      } catch (e) {
        this.add({
          type: 'written',
          ok: false,
          text: houseProblem(e, 'The house could not be deleted'),
          reload: [],
        });
      }
      return;
    }
    if (kind === 'prices') return;
    const calls: Record<Exclude<EditorKind, 'house' | 'prices'>, () => Promise<void>> = {
      tenancy: () => this.repo.deleteTenancy(houseId, id),
      booking: () => this.repo.deleteBooking(houseId, id),
      task: () => this.repo.deleteMaintenance(houseId, id),
      entry: () => this.repo.deleteLedgerEntry(houseId, id),
      fact: () => this.repo.deleteFact(houseId, id),
    };
    // A finished task and a paid rent are ledger entries too, so each moves the other's list.
    const also: Partial<Record<EditorKind, EditorKind[]>> = {
      task: ['task', 'entry'],
      tenancy: ['tenancy', 'entry'],
      entry: ['entry', 'tenancy'],
    };
    await this.write(calls[kind], () => 'Deleted.', also[kind] ?? [kind]);
  }

  /** The contact fields of a stay's form, when they are read already. */
  private knownContact(id: string | undefined): Draft {
    const c = this.contact.hasValue() ? this.contact.value() : null;
    return contactDraft(c && c.id === id ? c : null);
  }

  /** The answer has the other stays as they are now. */
  private async person(call: (stay: StayRef) => Promise<StayContact>): Promise<void> {
    const stay = this.openStay();
    if (!stay) return;
    try {
      const contact = await call(stay);
      if (this.openStay()?.id === stay.id) this.contact.set({ ...contact, id: stay.id });
    } catch (e) {
      this.add({
        type: 'written',
        ok: false,
        text: houseProblem(e, 'It could not be saved'),
        reload: [],
      });
    }
  }

  private async write<T>(
    call: () => Promise<T>,
    text: (r: T) => string,
    reload: EditorKind[],
  ): Promise<void> {
    try {
      const r = await call();
      this.add({ type: 'written', ok: true, text: text(r), reload });
    } catch (e) {
      this.add({
        type: 'written',
        ok: false,
        text: houseProblem(e, 'It could not be saved'),
        reload: [],
      });
    }
  }

  /** Every change moves the figures, except what guests should know, so the summary reloads with the list that changed. */
  private reload(kinds: EditorKind[]): void {
    if (kinds.some((k) => k !== 'fact')) this.summary.reload();
    if (kinds.includes('fact')) this.facts.reload();
    if (kinds.includes('house')) this.house.reload();
    if (kinds.includes('booking')) {
      this.bookings.reload();
      this.calendarBookings.reload();
    }
    if (kinds.includes('tenancy')) this.tenancies.reload();
    // The house says the usual price.
    if (kinds.includes('prices') || kinds.includes('house')) this.prices.reload();
    if (kinds.includes('task')) this.maintenance.reload();
    if (kinds.includes('entry')) this.ledger.reload();
  }
}

function draftOf(e: Extract<HouseDetailEvent, { type: 'editPressed' }>) {
  const t = e.on ?? today();
  switch (e.kind) {
    case 'house':
      return houseDraft(e.record as House | null, e.places);
    case 'booking':
      return bookingDraft(e.record as Booking | null, t);
    case 'tenancy':
      return tenancyDraft(e.record as Tenancy | null, t, e.usualRent);
    case 'prices':
      return pricesDraft(t);
    case 'task':
      return taskDraft(e.record as MaintenanceTask | null, t);
    case 'entry':
      return entryDraft(e.record as LedgerEntry | null, t);
    case 'fact':
      return factDraft(e.record as HouseFact | null);
  }
}
