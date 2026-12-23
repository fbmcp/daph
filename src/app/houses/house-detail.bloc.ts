// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Router } from '@angular/router';
import { Bloc } from '../core/bloc/bloc';
import { AnalyticsRepository } from '../data/analytics.repository';
import { houseProblem, HousesRepository } from '../data/houses.repository';
import type { Booking, House, LedgerEntry, MaintenanceTask } from '../data/models/houses';
import { resolveRealEstateRoles } from '../workspaces/real-estate/real-estate-model';
import type { WorkspaceDef } from '../workspaces/shared/workspace-resolver';
import { Editor, EditorEvent, isEditorEvent, reduceEditor } from './editor';
import {
  bookingDraft,
  bookingInput,
  districtField,
  doneInput,
  draftProblem,
  EditorKind,
  entryDraft,
  entryInput,
  houseDraft,
  houseInput,
  taskDraft,
  taskInput,
} from './houses-model';

export interface HouseDetailState {
  ws: WorkspaceDef | null;
  houseId: string;
  editor: Editor | null;
  /** How the bookings tab shows the bookings. */
  bookingsView: 'list' | 'calendar';
  /** The calendar's month ("2026-12"); null: the month of the data clock's today. */
  month: string | null;
  /** The last thing done, or why it failed. */
  message: { kind: 'ok' | 'error'; text: string } | null;
}

export type HouseDetailEvent =
  | { type: 'opened'; ws: WorkspaceDef; houseId: string }
  | {
      type: 'editPressed';
      kind: EditorKind;
      record: House | Booking | MaintenanceTask | LedgerEntry | null;
      /** For a new record: the date it starts on (a booking's check-in), instead of today. */
      on?: string;
    }
  | { type: 'bookingsViewPicked'; view: 'list' | 'calendar' }
  | { type: 'monthPicked'; month: string | null }
  | { type: 'savePressed' }
  | { type: 'deletePressed'; kind: EditorKind; id: string }
  | { type: 'markDonePressed'; task: MaintenanceTask }
  | { type: 'archiveToggled' }
  | { type: 'written'; ok: boolean; text: string; reload: EditorKind[] }
  | EditorEvent;

/** The house's sales market: median prices in its postcode district, from the ingested sales. */
export interface MarketContext {
  district: string;
  sales: number;
  median: number | null;
  /** The median of houses of the same type, when the district has any. */
  typeMedian: number | null;
  typeLabel: string | null;
}

const today = (): string => new Date().toISOString().slice(0, 10);

/** One house: its figures, bookings, maintenance and money, and every form on them. */
@Injectable()
export class HouseDetailBloc extends Bloc<HouseDetailEvent, HouseDetailState> {
  private readonly repo = inject(HousesRepository);
  private readonly analytics = inject(AnalyticsRepository);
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
  readonly bookings = resource({
    params: () => this.id(),
    loader: ({ params }) => this.repo.bookings(params),
  });
  readonly maintenance = resource({
    params: () => this.id(),
    loader: ({ params }) => this.repo.maintenance(params),
  });
  readonly ledger = resource({
    params: () => this.id(),
    loader: ({ params }) => this.repo.ledger(params),
  });

  readonly market = resource({
    params: () => {
      const h = this.house.hasValue() ? this.house.value() : undefined;
      const ws = this.state().ws;
      return h && ws ? { district: h.postcodeDistrict, type: h.type, ws } : undefined;
    },
    loader: ({ params }) => this.loadMarket(params.ws, params.district, params.type),
  });

  constructor() {
    super({
      ws: null,
      houseId: '',
      editor: null,
      bookingsView: 'list',
      month: null,
      message: null,
    });
  }

  protected reduce(state: HouseDetailState, event: HouseDetailEvent): HouseDetailState {
    if (isEditorEvent(event)) {
      const editor = reduceEditor(state.editor, event);
      return editor === state.editor ? state : { ...state, editor };
    }
    switch (event.type) {
      case 'opened':
        return event.ws === state.ws && event.houseId === state.houseId
          ? state
          : {
              ...state,
              ws: event.ws,
              houseId: event.houseId,
              message: event.houseId === state.houseId ? state.message : null,
              month: event.houseId === state.houseId ? state.month : null,
            };
      case 'editPressed':
        return {
          ...state,
          message: null,
          editor: {
            kind: event.kind,
            id: event.record?.id ?? null,
            draft: draftOf(event.kind, event.record, event.on),
            problem: null,
            saving: false,
          },
        };
      case 'bookingsViewPicked':
        return event.view === state.bookingsView ? state : { ...state, bookingsView: event.view };
      case 'monthPicked':
        return event.month === state.month ? state : { ...state, month: event.month };
      case 'deletePressed':
        // A form left open over the record being deleted would save to nothing.
        return state.editor?.id === event.id ? { ...state, editor: null } : state;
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
      case 'written':
        this.reload(event.reload);
        break;
    }
  }

  private async save(state: HouseDetailState): Promise<void> {
    const ed = state.editor;
    if (!ed || ed.saving) return;
    const problem = draftProblem(ed.kind, ed.draft);
    if (problem) return this.add({ type: 'saveFailed', problem });
    this.add({ type: 'saveStarted' });
    const houseId = state.houseId;
    try {
      let text: string;
      let reload: EditorKind[];
      switch (ed.kind) {
        case 'house':
          await this.repo.saveHouse(houseId, houseInput(ed.draft));
          [text, reload] = ['The house is saved.', ['house']];
          break;
        case 'booking':
          await this.repo.saveBooking(houseId, ed.id, bookingInput(ed.draft));
          [text, reload] = ['The booking is saved.', ['booking']];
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
          [text, reload] = ['The entry is saved.', ['entry']];
          break;
      }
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
        void this.router.navigate(['/w', state.ws?.slug ?? 'real-estate', 'houses']);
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
    const calls: Record<Exclude<EditorKind, 'house'>, () => Promise<void>> = {
      booking: () => this.repo.deleteBooking(houseId, id),
      task: () => this.repo.deleteMaintenance(houseId, id),
      entry: () => this.repo.deleteLedgerEntry(houseId, id),
    };
    await this.write(calls[kind], () => 'Deleted.', kind === 'task' ? ['task', 'entry'] : [kind]);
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

  /** Every change moves the figures, so the summary always reloads with the list that changed. */
  private reload(kinds: EditorKind[]): void {
    if (!kinds.length) return;
    this.summary.reload();
    if (kinds.includes('house')) this.house.reload();
    if (kinds.includes('booking')) this.bookings.reload();
    if (kinds.includes('task')) this.maintenance.reload();
    if (kinds.includes('entry')) this.ledger.reload();
  }

  private async loadMarket(
    ws: WorkspaceDef,
    district: string,
    type: string,
  ): Promise<MarketContext | null> {
    const roles = resolveRealEstateRoles(ws);
    const field = districtField(roles.geography);
    if (!roles.sales || !field || !district) return null;
    const r = await this.analytics.query({
      workflow: roles.sales.dto.id,
      filters: [{ field, op: 'eq', value: district }],
      groupBy: [{ field: roles.propertyTypeField }],
      metrics: [{ agg: 'p50', field: roles.priceField, alias: 'p50' }],
      pageSize: 20,
    });
    const norm = (s: string | null) => (s ?? '').toLowerCase().replace(/[^a-z]/g, '');
    const same = r.rows.find((row) => norm(row.keys[0] ?? null) === norm(type));
    return {
      district,
      sales: r.rows.reduce((n, row) => n + row.count, 0),
      median: r.overall['p50'] ?? null,
      typeMedian: same?.values['p50'] ?? null,
      typeLabel: same?.keys[0] ?? null,
    };
  }
}

function draftOf(
  kind: EditorKind,
  record: House | Booking | MaintenanceTask | LedgerEntry | null,
  on?: string,
) {
  const t = on ?? today();
  switch (kind) {
    case 'house':
      return houseDraft(record as House | null);
    case 'booking':
      return bookingDraft(record as Booking | null, t);
    case 'task':
      return taskDraft(record as MaintenanceTask | null, t);
    case 'entry':
      return entryDraft(record as LedgerEntry | null, t);
  }
}
