// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import type { Workflow } from '../data/models/workflows';
import { Bloc } from '../core/bloc/bloc';
import { datasetOf, linkedBy, plural } from '../core/dataset';
import { AnalyticsRepository } from '../data/analytics.repository';
import {
  Answer,
  answer,
  chunkColumns,
  Column,
  columnsOf,
  MAX_JOIN_COLUMNS,
  toRequest,
} from './compare';

/** One candidate for "look at", already compared against the chosen grouping. */
export interface Option {
  column: Column;
  answer: Answer;
}

export interface CompareState {
  /** The subject field the workflows share. */
  field: string;
  workflows: readonly Workflow[];
  x: string;
  y: string;
  /** The group whose subjects are shown. */
  open: string | null;
  onlyRelated: boolean;
}

export type CompareEvent =
  | { type: 'inputsChanged'; field: string; workflows: readonly Workflow[] }
  | { type: 'groupingPicked'; column: string }
  | { type: 'measurePicked'; column: string }
  | { type: 'onlyRelatedSet'; onlyRelated: boolean }
  | { type: 'groupToggled'; label: string }
  | { type: 'screened' };

@Injectable()
export class ComparePanelBloc extends Bloc<CompareEvent, CompareState> {
  private readonly repo = inject(AnalyticsRepository);

  // Narrow, so that a pick or a toggled row does not make the columns anew and compare everything again.
  private readonly field = computed(() => this.state().field);
  private readonly workflows = computed(() => this.state().workflows);
  private readonly x = computed(() => this.state().x);
  private readonly y = computed(() => this.state().y);
  readonly open = computed(() => this.state().open);
  readonly onlyRelated = computed(() => this.state().onlyRelated);

  private readonly linked = computed(() => linkedBy(this.workflows(), this.field()));
  private readonly subjectLabel = computed(() => {
    const l = this.linked()[0];
    return (
      (l ? datasetOf(this.workflows().find((w) => w.id === l.id)).subject?.label : 'subject') ??
      'subject'
    );
  });
  readonly singular = computed(() => this.subjectLabel().toLowerCase());
  readonly many = computed(() => plural(this.subjectLabel()).toLowerCase());

  /** Everything the linked workflows can say about one subject. */
  readonly columns = computed<Column[]>(() =>
    this.linked().flatMap((l) => {
      const w = this.workflows().find((x) => x.id === l.id);
      return w ? columnsOf(l.id, datasetOf(w), { one: l.one, many: l.many }) : [];
    }),
  );
  readonly numeric = computed(() => this.columns().filter((c) => c.numeric));

  readonly xCol = computed(() => {
    const cs = this.columns();
    const picked = cs.find((c) => c.name === this.x());
    if (picked) return picked;
    const firstMeasure = cs.find((c) => c.kind === 'mean');
    return firstMeasure ?? cs[0];
  });

  /** Every number that could be looked at for the chosen grouping. */
  private readonly candidates = computed(() => {
    const xc = this.xCol();
    return this.numeric().filter((c) => c.name !== xc?.name);
  });

  /** Every candidate compared against the grouping, related ones first, strongest first. */
  readonly screen = resource({
    params: () => {
      const x = this.xCol();
      const candidates = this.candidates();
      return x && candidates.length
        ? { x, candidates, field: this.field(), many: this.many() }
        : undefined;
    },
    loader: async ({ params }): Promise<Option[]> => {
      const batches = chunkColumns(params.candidates, MAX_JOIN_COLUMNS - 1);
      const dtos = await Promise.all(
        batches.map((batch) => this.repo.join({ columns: [params.x, ...batch].map(toRequest) })),
      );
      const options: Option[] = [];
      batches.forEach((batch, i) => {
        for (const column of batch) {
          options.push({ column, answer: answer(dtos[i].items, params.x, column, params.many) });
        }
      });
      this.add({ type: 'screened' });
      const related = options
        .filter((o) => o.answer.relevance.related)
        .sort((a, b) => b.answer.relevance.score - a.answer.relevance.score);
      return [...related, ...options.filter((o) => !o.answer.relevance.related)];
    },
  });

  readonly relatedOptions = computed(() =>
    (this.screen.value() ?? []).filter((o) => o.answer.relevance.related),
  );
  readonly unrelatedOptions = computed(() =>
    (this.screen.value() ?? []).filter((o) => !o.answer.relevance.related),
  );
  readonly visibleOptions = computed(() =>
    this.onlyRelated() ? this.relatedOptions() : (this.screen.value() ?? []),
  );

  /** The pick if it is still on offer, else the strongest related field, else a sensible start. */
  private readonly selectedOption = computed<Option | null>(() => {
    if (this.screen.isLoading()) return null;
    const visible = this.visibleOptions();
    const picked = visible.find((o) => o.column.name === this.y());
    if (picked) return picked;
    if (this.onlyRelated()) return visible[0] ?? null;
    return (
      this.relatedOptions()[0] ??
      visible.find(
        (o) => o.column.kind === 'count' && o.column.workflow !== this.xCol()?.workflow,
      ) ??
      visible[0] ??
      null
    );
  });
  readonly yCol = computed(() => this.selectedOption()?.column);
  readonly currentAnswer = computed(() => this.selectedOption()?.answer ?? null);

  constructor() {
    super({ field: '', workflows: [], x: '', y: '', open: null, onlyRelated: true });
  }

  protected reduce(state: CompareState, event: CompareEvent): CompareState {
    switch (event.type) {
      case 'inputsChanged':
        return { ...state, field: event.field, workflows: event.workflows };
      case 'groupingPicked':
        return { ...state, x: event.column };
      case 'measurePicked':
        return { ...state, y: event.column };
      case 'onlyRelatedSet':
        return { ...state, onlyRelated: event.onlyRelated };
      case 'groupToggled':
        return { ...state, open: state.open === event.label ? null : event.label };
      case 'screened':
        return state.open === null ? state : { ...state, open: null };
    }
  }
}
