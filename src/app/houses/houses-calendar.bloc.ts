// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, linkedSignal, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { houseProblem, HousesRepository, StayRef } from '../data/houses.repository';
import type {
  CalendarHouse,
  CalendarStay,
  Rent,
  StayContact,
  Tenancy,
} from '../data/models/houses';
import { Editor, EditorEvent, isEditorEvent, reduceEditor } from './editor';
import { bookingDraft, contactDraft, draftProblem, tenancyDraft } from './drafts';
import { Draft } from './fields';
import { bookingInput, tenancyInput } from './inputs';
import { addDays, day } from './words';
import { StayRecord } from './stay';

export type CalendarSpan = 'weeks' | 'month';
/** How many days each choice shows, and how far an arrow goes: some days stay in view. */
export const SPANS: Record<CalendarSpan, { days: number; step: number }> = {
  weeks: { days: 14, step: 7 },
  month: { days: 31, step: 28 },
};
/** Days before today that the calendar opens with. */
const DAYS_BEFORE = 3;

export interface HousesCalendarState {
  /** The first day shown; null: a few days before the data clock's today. */
  start: string | null;
  span: CalendarSpan;
  /** The stay whose details are open. It stays picked while its form is open, so Cancel goes back to it. */
  stay: { houseId: string; stay: CalendarStay } | null;
  /** The form of a booking or a tenancy. Its draft also holds the house, as `house`. */
  editor: Editor | null;
  /** The usual rent that was filled in for the picked house; null: none was. */
  filledRent: string | null;
  /** The last thing done, or why it failed. */
  message: { ok: boolean; text: string } | null;
}

export type HousesCalendarEvent =
  | { type: 'moved'; by: 1 | -1 }
  | { type: 'todayPressed' }
  | { type: 'spanPicked'; span: CalendarSpan }
  | { type: 'refreshPressed' }
  | { type: 'stayPicked'; houseId: string; stay: CalendarStay }
  | { type: 'stayClosed' }
  | { type: 'detailsRetried' }
  /** A new record: from a free day of a house, or with the house still to pick. */
  | { type: 'addPressed'; kind: 'booking' | 'tenancy'; houseId: string; on: string }
  | { type: 'editPressed'; houseId: string; record: StayRecord }
  | { type: 'savePressed' }
  | { type: 'deletePressed'; houseId: string; record: StayRecord }
  | { type: 'rentPaidPressed'; tenancy: Tenancy; rent: Rent }
  | { type: 'samePersonPressed'; stayId: string }
  | { type: 'otherPersonPressed' }
  | { type: 'personDeleted' }
  | { type: 'usualRentRead'; houseId: string; rent: string }
  | { type: 'written'; ok: boolean; text: string }
  | EditorEvent;

const today = (): string => new Date().toISOString().slice(0, 10);

/** Some days of all the user's houses, the details of one stay, and the forms of bookings and tenancies. */
@Injectable()
export class HousesCalendarBloc extends Bloc<HousesCalendarEvent, HousesCalendarState> {
  private readonly repo = inject(HousesRepository);

  private readonly summary = resource({ loader: () => this.repo.summary() });
  /** The houses' figures, which say their currency. */
  readonly figures = computed(() => (this.summary.hasValue() ? this.summary.value().houses : []));
  readonly today = computed(() => {
    if (this.summary.hasValue()) return this.summary.value().asOf;
    return this.summary.error() ? today() : null;
  });
  readonly days = computed(() => SPANS[this.state().span].days);
  readonly start = computed(() => {
    const t = this.today();
    return this.state().start ?? (t && addDays(t, -DAYS_BEFORE));
  });

  private readonly window = computed(
    () => {
      const start = this.start();
      return start ? { start, days: this.days() } : undefined;
    },
    { equal: (a, b) => a?.start === b?.start && a?.days === b?.days },
  );
  readonly houses = resource({
    params: () => this.window(),
    // From the day before: who leaves on the first day is still drawn on it.
    loader: async ({ params: { start, days } }) => ({
      start,
      days,
      houses: await this.repo.calendar(addDays(start, -1), addDays(start, days)),
    }),
  });
  /** What is drawn: while other days are read, still the ones before. */
  readonly shown = linkedSignal<CalendarDays | null, CalendarDays | null>({
    source: () => (this.houses.hasValue() ? this.houses.value() : null),
    computation: (now, before) => now ?? before?.value ?? null,
  });

  private readonly picked = computed(() => this.state().stay ?? undefined);
  /** All of the picked stay; null when it is no longer there. */
  readonly details = resource({
    params: () => this.picked(),
    loader: async ({ params: { houseId, stay } }): Promise<StayRecord | null> => {
      if (stay.kind === 'tenancy') {
        const tenancy = (await this.repo.tenancies(houseId)).find((t) => t.id === stay.id);
        return tenancy ? { kind: 'tenancy', tenancy } : null;
      }
      const near = await this.repo.bookingsBetween(houseId, stay.from, stay.to ?? stay.from);
      const booking = near.find((b) => b.id === stay.id);
      return booking ? { kind: 'booking', booking } : null;
    },
  });
  /** The stay whose details or form are open. */
  private readonly openStay = computed<StayRef | undefined>(
    () => {
      const p = this.picked();
      return p && { kind: p.stay.kind, houseId: p.houseId, id: p.stay.id };
    },
    { equal: (a, b) => a?.id === b?.id },
  );
  readonly contact = resource({
    params: () => this.openStay(),
    loader: async ({ params }): Promise<StayContact & { id: string }> => {
      const contact = await this.repo.contact(params);
      this.add({ type: 'contactRead', id: params.id, contact });
      return { ...contact, id: params.id };
    },
  });

  constructor() {
    super({
      start: null,
      span: 'weeks',
      stay: null,
      editor: null,
      filledRent: null,
      message: null,
    });
  }

  protected reduce(state: HousesCalendarState, event: HousesCalendarEvent): HousesCalendarState {
    if (isEditorEvent(event)) {
      const editor = reduceEditor(state.editor, event);
      if (editor === state.editor) return state;
      // Another house: the rent of the one before goes, unless the user typed it.
      if (
        event.type === 'fieldChanged' &&
        event.key === 'house' &&
        editor &&
        state.filledRent !== null &&
        editor.draft['monthlyRent'] === state.filledRent
      )
        return {
          ...state,
          filledRent: null,
          editor: { ...editor, draft: { ...editor.draft, monthlyRent: '' } },
        };
      return { ...state, editor };
    }
    switch (event.type) {
      case 'moved': {
        const start = this.start();
        return start
          ? { ...state, start: addDays(start, event.by * SPANS[state.span].step) }
          : state;
      }
      case 'todayPressed':
        return { ...state, start: null };
      case 'spanPicked':
        return { ...state, span: event.span };
      case 'stayPicked':
        return { ...state, stay: { houseId: event.houseId, stay: event.stay }, message: null };
      case 'stayClosed':
        return state.stay ? { ...state, stay: null } : state;
      case 'addPressed':
        return {
          ...state,
          stay: null,
          message: null,
          filledRent: null,
          editor: {
            kind: event.kind,
            id: null,
            draft: {
              ...(event.kind === 'booking'
                ? bookingDraft(null, event.on)
                : tenancyDraft(null, event.on)),
              house: event.houseId,
            },
            problem: null,
            saving: false,
          },
        };
      case 'editPressed': {
        const r = event.record;
        const [id, draft] =
          r.kind === 'booking'
            ? [r.booking.id, bookingDraft(r.booking, today())]
            : [r.tenancy.id, tenancyDraft(r.tenancy, today())];
        return {
          ...state,
          message: null,
          filledRent: null,
          editor: {
            kind: r.kind,
            id,
            draft: { ...draft, ...this.knownContact(id), house: event.houseId },
            problem: null,
            saving: false,
          },
        };
      }
      case 'usualRentRead': {
        const ed = state.editor;
        // Not over a rent that was typed, nor for a house that is no longer the picked one.
        return ed?.kind === 'tenancy' &&
          !ed.id &&
          ed.draft['house'] === event.houseId &&
          ed.draft['monthlyRent'] === ''
          ? {
              ...state,
              filledRent: event.rent,
              editor: { ...ed, draft: { ...ed.draft, monthlyRent: event.rent } },
            }
          : state;
      }
      case 'deletePressed':
        return { ...state, editor: null, stay: null, message: null };
      case 'written':
        return { ...state, message: { ok: event.ok, text: event.text } };
      default:
        return state;
    }
  }

  protected override handle(event: HousesCalendarEvent, state: HousesCalendarState): void {
    switch (event.type) {
      case 'refreshPressed':
        this.houses.reload();
        break;
      case 'detailsRetried':
        this.details.reload();
        break;
      case 'addPressed':
        if (event.kind === 'tenancy') void this.readRent(event.houseId);
        break;
      case 'fieldChanged':
        if (event.key === 'house' && state.editor?.kind === 'tenancy')
          void this.readRent(String(event.value));
        break;
      case 'savePressed':
        void this.save(state.editor);
        break;
      case 'deletePressed': {
        const { houseId, record: r } = event;
        void this.write(async () => {
          if (r.kind === 'booking') {
            await this.repo.deleteBooking(houseId, r.booking.id);
            return 'The booking is deleted.';
          }
          await this.repo.deleteTenancy(houseId, r.tenancy.id);
          return 'The tenancy is deleted.';
        });
        break;
      }
      case 'rentPaidPressed': {
        const { tenancy: t, rent } = event;
        void this.write(async () => {
          await this.repo.payRent(t.houseId, t.id, rent.dueOn, today());
          return `The rent of ${day(rent.dueOn)} from ${t.tenantName} is paid.`;
        });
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
        this.add({ type: 'written', ok: true, text: 'Their details are deleted.' });
        break;
      case 'written':
        if (!event.ok) break;
        this.houses.reload();
        if (state.stay) this.details.reload();
        break;
    }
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
      this.add({ type: 'written', ok: false, text: houseProblem(e, 'It could not be saved') });
    }
  }

  /** The house's monthly rent, for a new tenancy. Without it the field stays empty. */
  private async readRent(houseId: string): Promise<void> {
    if (!houseId) return;
    try {
      const { monthlyRent } = await this.repo.house(houseId);
      if (monthlyRent !== null)
        this.add({ type: 'usualRentRead', houseId, rent: String(monthlyRent) });
    } catch {
      // The user types it.
    }
  }

  private async save(ed: Editor | null): Promise<void> {
    if (!ed || ed.saving) return;
    const houseId = String(ed.draft['house']);
    const problem = houseId ? draftProblem(ed.kind, ed.draft) : 'Pick a house.';
    if (problem) return this.add({ type: 'saveFailed', problem });
    this.add({ type: 'saveStarted' });
    try {
      if (ed.kind === 'booking')
        await this.repo.saveBooking(houseId, ed.id, bookingInput(ed.draft));
      else await this.repo.saveTenancy(houseId, ed.id, tenancyInput(ed.draft));
      this.add({ type: 'stayClosed' });
      this.add({ type: 'editorClosed' });
      this.add({
        type: 'written',
        ok: true,
        text: ed.kind === 'booking' ? 'The booking is saved.' : 'The tenancy is saved.',
      });
    } catch (e) {
      this.add({ type: 'saveFailed', problem: houseProblem(e, 'It could not be saved') });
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

export interface CalendarDays {
  start: string;
  days: number;
  houses: CalendarHouse[];
}
