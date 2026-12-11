// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { addView, asView, WorkflowViews } from '../core/workflow-views';
import type { PinOption } from '../dashboards/spec';

export interface SaveViewState {
  /** What can be saved; each must be a tile of one workflow. */
  options: readonly PinOption[];
  open: boolean;
  pick: number;
  saving: boolean;
  message: { text: string; error: boolean } | null;
  /** Counts the accepted saves, so one is sent once. */
  attempt: number;
}

export type SaveViewEvent =
  | { type: 'inputsChanged'; options: readonly PinOption[] }
  | { type: 'buttonPressed' }
  | { type: 'closed' }
  | { type: 'optionPicked'; index: number }
  | { type: 'savePressed' }
  | { type: 'saved'; text: string }
  | { type: 'failed'; text: string };

/** The options that can be views, with their workflow and view. */
const usableOf = (options: readonly PinOption[]) =>
  options.flatMap((o) => {
    const wf = o.spec.workflow;
    const view = wf ? asView(o.spec, wf) : 'This chart has no single workflow.';
    return wf && typeof view !== 'string' ? [{ label: o.label, workflow: wf, view }] : [];
  });

const startSave = (state: SaveViewState): SaveViewState =>
  state.saving || !usableOf(state.options)[state.pick]
    ? state
    : { ...state, open: false, saving: true, message: null, attempt: state.attempt + 1 };

@Injectable()
export class SaveViewBloc extends Bloc<SaveViewEvent, SaveViewState> {
  private readonly views = inject(WorkflowViews);

  private readonly options = computed(() => this.state().options);
  readonly usable = computed(() => usableOf(this.options()));
  /** Why nothing can be saved, or null. */
  readonly reason = computed(() => {
    if (this.usable().length) return null;
    const o = this.options()[0];
    if (!o) return 'Nothing to save';
    const r = o.spec.workflow ? asView(o.spec, o.spec.workflow) : null;
    return typeof r === 'string' ? r : 'A view belongs to one workflow; pick one.';
  });
  private sent = 0;

  constructor() {
    super({ options: [], open: false, pick: 0, saving: false, message: null, attempt: 0 });
  }

  protected reduce(state: SaveViewState, event: SaveViewEvent): SaveViewState {
    switch (event.type) {
      case 'inputsChanged':
        return event.options === state.options ? state : { ...state, options: event.options };
      case 'buttonPressed':
        // With one thing to save, the button saves it at once.
        return usableOf(state.options).length === 1
          ? startSave({ ...state, pick: 0, message: null })
          : { ...state, pick: 0, message: null, open: !state.open };
      case 'closed':
        return state.open ? { ...state, open: false } : state;
      case 'optionPicked':
        return { ...state, pick: event.index };
      case 'savePressed':
        return startSave(state);
      case 'saved':
        return { ...state, saving: false, message: { text: event.text, error: false } };
      case 'failed':
        return { ...state, saving: false, message: { text: event.text, error: true } };
    }
  }

  protected override handle(event: SaveViewEvent, state: SaveViewState): void {
    if (state.attempt !== this.sent) void this.save(state);
  }

  private async save(state: SaveViewState): Promise<void> {
    this.sent = state.attempt;
    const o = usableOf(state.options)[state.pick]!;
    try {
      const revision = await this.views.change(o.workflow, addView(o.view));
      this.add({
        type: 'saved',
        text: `Saved as a view of ${o.workflow} (revision ${revision}).`,
      });
    } catch (e) {
      this.add({ type: 'failed', text: (e as Error).message });
    }
  }
}
