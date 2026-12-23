// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { datasetOf } from '../core/dataset';
import { RecordsRepository } from '../data/records.repository';
import { RulesRepository } from '../data/rules.repository';
import { words } from '../look/words';
import { WorkflowsRepository } from '../data/workflows.repository';
import {
  AROUND_PAGE,
  aroundWindows,
  lastPages,
  linkableAttrs,
  MAX_COUNTED,
  mergeAround,
  RelatedBy,
  relatedKey,
  rowMs,
  WindowId,
  WINDOWS,
} from './correlate';

export type Row = Awaited<ReturnType<RecordsRepository['row']>>;

export interface RowDrawerState {
  rowId: string;
  /** The row itself, when it was given: nothing is loaded for it. */
  given?: Row;
  window: WindowId;
  /** The picked way to relate lines; kept for the next line that has it. */
  relatedKey: string | null;
}

export type RowDrawerEvent =
  | { type: 'opened'; rowId: string; given?: Row }
  | { type: 'windowPicked'; window: WindowId }
  | { type: 'relatedPicked'; key: string };

@Injectable()
export class RowDrawerBloc extends Bloc<RowDrawerEvent, RowDrawerState> {
  private readonly records = inject(RecordsRepository);
  private readonly rules = inject(RulesRepository);
  private readonly workflowsRepo = inject(WorkflowsRepository);

  private readonly rowId = computed(() => this.state().rowId);
  private readonly given = computed(() => this.state().given);
  readonly window = computed(() => this.state().window);

  constructor() {
    super({ rowId: '', window: '5m', relatedKey: null });
  }

  protected reduce(state: RowDrawerState, event: RowDrawerEvent): RowDrawerState {
    switch (event.type) {
      case 'opened':
        return state.rowId === event.rowId && state.given === event.given
          ? state
          : { ...state, rowId: event.rowId, given: event.given };
      case 'windowPicked':
        return { ...state, window: event.window };
      case 'relatedPicked':
        return { ...state, relatedKey: event.key };
    }
  }

  private readonly workflows = resource({ loader: () => this.workflowsRepo.workflows() });

  /** What a row of this workflow is called, capitalised: "Grade", else "Record". */
  rowName(workflow: string | null | undefined): string {
    const w = (this.workflows.value() ?? []).find((x) => x.id === workflow);
    const one = w ? datasetOf(w).labels?.one : undefined;
    const name = one ?? 'record';
    return name.charAt(0).toUpperCase() + name.slice(1);
  }
  /** What relates lines: the picked way while this line has it, else the source. */
  readonly relatedBy = computed(() => {
    const list = this.relatedChoices();
    const picked = this.state().relatedKey;
    return (list.find((c) => c.key === picked) ?? list[0])?.by ?? null;
  });

  readonly row = resource({
    // Nothing to read until the drawer says which row it shows.
    params: () =>
      this.rowId() || this.given() ? { id: this.rowId(), given: this.given() } : undefined,
    loader: ({ params }) =>
      params.given ? Promise.resolve(params.given) : this.records.row(params.id),
  });

  /** The config of a rule row's rule, for its step order and modes (the row's attributes alone otherwise). */
  readonly ruleDto = resource({
    params: () =>
      this.row.hasValue() && this.row.value().rule && !this.given() ? this.row.value() : undefined,
    loader: async ({ params: r }) =>
      (await this.rules.rules(r.workflow)).find((x) => x.name === r.rule),
  });

  /** What a rule row is an answer to: the rule's question. */
  readonly ruleTitle = computed(() => {
    const rule = this.ruleDto.hasValue() ? this.ruleDto.value() : undefined;
    const name = this.row.hasValue() ? this.row.value().rule : null;
    return rule?.display.question ?? words(name ?? '');
  });

  /** The ways this line links to others: its source, and each attribute that can name the same thing elsewhere. */
  readonly relatedChoices = computed(() => {
    if (this.given() || !this.row.hasValue()) return [];
    const r = this.row.value();
    if (Number.isNaN(rowMs(r))) return []; // No time: no window around it.
    const out: { key: string; label: string; by: RelatedBy }[] = [];
    if (r.terminal) {
      const by: RelatedBy = { kind: 'source', terminal: r.terminal };
      out.push({ key: relatedKey(by), label: `Same source (${r.terminal})`, by });
    }
    // A flow's attributes (outcome, failed step) belong to its rule: they name nothing in other workflows.
    // Masked values are not the real ones: they would match nothing, and filtering on them is refused.
    for (const a of r.rule ? [] : linkableAttrs(r).filter((x) => !r.masked.includes(x.name))) {
      const by: RelatedBy = { kind: 'attr', name: a.name, value: a.value };
      out.push({ key: relatedKey(by), label: `Same ${a.name}: ${a.value}`, by });
    }
    return out;
  });

  /** The lines of every workflow near this one in time, on its source or with its attribute value. */
  readonly related = resource({
    params: () => {
      const by = this.relatedBy();
      if (!by || !this.row.hasValue() || this.given()) return undefined;
      const seconds = WINDOWS.find((w) => w.id === this.window())!.seconds;
      return { row: this.row.value(), by, seconds };
    },
    loader: async ({ params: { row, by, seconds } }) => {
      const w = aroundWindows(rowMs(row), seconds);
      const filter =
        by.kind === 'source'
          ? { Terminal: by.terminal }
          : { Attrs: JSON.stringify({ [by.name]: by.value }) };
      const ask = (win: { From: string; To: string }, page: number) =>
        this.records.rows({ ...filter, ...win, Page: page, PageSize: AROUND_PAGE });
      const [before, afterFirst] = await Promise.all([ask(w.before, 1), ask(w.after, 1)]);
      const afterTotal = Number(afterFirst.total);
      // Newest first: the lines right after this one are on the last pages. A capped total has no last page.
      const capped = afterTotal >= MAX_COUNTED;
      let after = afterFirst.items;
      if (capped) after = [];
      else {
        const pages = lastPages(afterTotal, AROUND_PAGE);
        if (pages[0] !== 1)
          after = (await Promise.all(pages.map((p) => ask(w.after, p)))).flatMap((x) => x.items);
      }
      const lines = mergeAround(row, before.items, after);
      const total = Number(before.total) + afterTotal;
      return {
        lines,
        total,
        capped,
        more: Number(before.total) > AROUND_PAGE || afterTotal > AROUND_PAGE,
        workflows: new Set(lines.map((l) => l.row.workflow)).size,
      };
    },
  });
}
