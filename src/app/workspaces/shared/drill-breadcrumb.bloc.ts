// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Bloc } from '../../core/bloc/bloc';
import { DrillContext, DrillRange } from './drill-context';

/** Dates as typed, kept while they do not make a range yet. */
export interface BreadcrumbState {
  draft: { from: string; to: string } | null;
}

export type BreadcrumbEvent =
  | { type: 'draftDropped' }
  | { type: 'rangePicked'; range: DrillRange }
  | { type: 'datesCleared' }
  /** The two date inputs after one changed; `edited` is the one the user changed. */
  | { type: 'datesEdited'; from: string; to: string; edited: 'from' | 'to' }
  | { type: 'entityPicked'; entity?: string }
  | { type: 'workflowRemoved'; workflow: string }
  | { type: 'workflowsCleared' }
  | { type: 'filterRemoved'; index: number }
  | { type: 'focusCleared' }
  | { type: 'compareToggled' }
  | { type: 'resetPressed' };

/** The whole days of two date inputs as ISO times, the end day included; null while they are not dates. */
export function dayRange(from: string, to: string, edited: 'from' | 'to') {
  let a = from || to;
  let b = to || from;
  if (a > b) {
    if (edited === 'from') b = a;
    else a = b;
  }
  const start = Date.parse(`${a}T00:00:00.000Z`);
  const end = Date.parse(`${b}T00:00:00.000Z`);
  return Number.isFinite(start) && Number.isFinite(end)
    ? { from: new Date(start).toISOString(), to: new Date(end + 86_400_000).toISOString() }
    : null;
}

@Injectable()
export class DrillBreadcrumbBloc extends Bloc<BreadcrumbEvent, BreadcrumbState> {
  private readonly drill = inject(DrillContext);
  readonly url = this.drill.state;

  constructor() {
    super({ draft: null });
  }

  bounds(defaultRange: DrillRange) {
    return this.drill.bounds(defaultRange);
  }

  protected reduce(state: BreadcrumbState, event: BreadcrumbEvent): BreadcrumbState {
    const draft =
      event.type === 'datesEdited' &&
      (event.from || event.to) &&
      !dayRange(event.from, event.to, event.edited)
        ? { from: event.from || event.to, to: event.to || event.from }
        : null;
    // The chips leave the dates as typed; everything that sets the time drops them.
    const keeps = ['entityPicked', 'workflowRemoved', 'filterRemoved', 'focusCleared'];
    if (keeps.includes(event.type) || (draft === null && state.draft === null)) return state;
    return { draft };
  }

  protected override handle(event: BreadcrumbEvent): void {
    switch (event.type) {
      case 'rangePicked':
        this.drill.setRange(event.range);
        break;
      case 'datesCleared':
        this.drill.clearZoom();
        break;
      case 'datesEdited': {
        if (!event.from && !event.to) this.drill.clearZoom();
        else {
          const range = dayRange(event.from, event.to, event.edited);
          if (range) this.drill.zoom(range.from, range.to);
        }
        break;
      }
      case 'entityPicked':
        this.drill.setEntity(event.entity);
        break;
      case 'workflowRemoved':
        this.drill.toggleWorkflow(event.workflow);
        break;
      case 'workflowsCleared':
        this.drill.setWorkflows([]);
        break;
      case 'filterRemoved':
        this.drill.removeFilter(event.index);
        break;
      case 'focusCleared':
        this.drill.setFocus(undefined);
        break;
      case 'compareToggled':
        this.drill.toggleCompare();
        break;
      case 'resetPressed':
        this.drill.reset();
        break;
    }
  }
}
