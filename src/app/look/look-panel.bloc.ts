// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable } from '@angular/core';
import type { Params } from '@angular/router';
import { Bloc } from '../core/bloc/bloc';
import { datasetOf, isDated } from '../core/dataset';
import { Access } from '../core/access';
import { encodeQueryFilters } from '../graphs/query-model';
import { draftFromLook } from '../rules/rule-draft';
import { RuleEditor } from '../rules/rule-editor';
import { DrillContext } from '../workspaces/shared/drill-context';
import type { WorkspaceDef } from '../workspaces/shared/workspace-resolver';
import { dataName, Starter, starters } from './look';
import { LookCloser } from './look-closer';
import { fieldWords } from './words';

export type LookPanelEvent =
  | { type: 'opened'; workspace: WorkspaceDef }
  | { type: 'dataPicked'; workflows: string }
  | { type: 'starterPicked'; starter: Starter }
  | { type: 'questionChanged'; patch: Params }
  | { type: 'searchTyped'; text: string }
  | { type: 'rowOpened'; row: string }
  | { type: 'rowClosed' }
  | { type: 'rulePressed' }
  | { type: 'closed' };

export interface LookPanelState {
  workspace: WorkspaceDef | null;
}

/** The Look closer panel: which data, which question, and the records behind the answer. The URL holds all of it. */
@Injectable()
export class LookPanelBloc extends Bloc<LookPanelEvent, LookPanelState> {
  private readonly closer = inject(LookCloser);
  private readonly drill = inject(DrillContext);
  private readonly ruleEditor = inject(RuleEditor);
  private readonly access = inject(Access);

  readonly dtos = computed(() => this.state().workspace?.workflows.map((w) => w.dto) ?? []);
  /** The open look, with only workflows this workspace has. */
  readonly look = computed(() => {
    const look = this.closer.look();
    const known = new Set(this.dtos().map((w) => w.id));
    const workflows = look?.workflows.filter((w) => known.has(w)) ?? [];
    const first = this.dtos()[0]?.id;
    if (!look || (!workflows.length && !first)) return null;
    return { ...look, workflows: workflows.length ? workflows : [first!] };
  });
  readonly workflow = computed(() => this.look()?.workflows[0] ?? '');
  private readonly dataset = computed(() =>
    datasetOf(this.dtos().find((w) => w.id === this.workflow())),
  );
  /** The rows have a time, so they can be drawn over it even when the whole history is shown. */
  readonly dated = computed(() => isDated(this.dataset()));
  /** Log rows come by the million: a broad question on them asks first. */
  readonly careful = computed(() => this.state().workspace?.preset === 'monitoring');

  /** The question can become a rule: one kind of data, with times, and someone who may add rules. */
  readonly canRule = computed(
    () =>
      this.access.may('workflows.manage') && this.dated() && this.look()?.workflows.length === 1,
  );

  readonly picked = computed(() => this.look()?.workflows.join(',') ?? '');
  /** What can be asked: each workflow's data, and the several a chart was drawn from. */
  readonly dataOptions = computed(() => {
    const all = this.dtos();
    const one = all.map((w) => ({ id: w.id, name: dataName(w, all) }));
    const picked = this.look()?.workflows ?? [];
    return picked.length > 1
      ? [{ id: picked.join(','), name: `${picked.length} kinds together` }, ...one]
      : one;
  });
  readonly title = computed(() => {
    const all = this.dtos();
    const picked = this.look()?.workflows ?? [];
    const w = all.find((x) => x.id === picked[0]);
    return picked.length === 1 && w ? dataName(w, all) : `${picked.length} kinds together`;
  });
  readonly starters = computed(() => starters(this.dtos()));
  readonly filters = computed(() => this.look()?.filters ?? []);
  readonly filterParam = computed(() => encodeQueryFilters(this.filters()));

  readonly bounds = computed(() =>
    this.drill.bounds(this.state().workspace?.defaultRange ?? 'all'),
  );
  readonly untimed = computed(() => this.bounds().range === 'all' && !this.bounds().custom);
  readonly fromSec = computed(() => seconds(this.bounds().fromIso));
  readonly toSec = computed(() => seconds(this.bounds().toIso));

  readonly search = computed(() => this.param('lq') ?? '');
  readonly row = computed(() => this.param('lrow'));
  /** Filters on another workflow's fields: the list of records cannot follow them, so it is not shown. */
  readonly linked = computed(() => {
    const own = this.workflow();
    return this.filters()
      .filter((f) => f.workflow && f.workflow !== own)
      .map((f) => fieldWords(f.field));
  });
  readonly rowWorkflows = computed(() => this.look()?.workflows.join(',') ?? '');

  constructor() {
    super({ workspace: null });
  }

  protected reduce(state: LookPanelState, event: LookPanelEvent): LookPanelState {
    return event.type === 'opened' && event.workspace !== state.workspace
      ? { workspace: event.workspace }
      : state;
  }

  protected override handle(event: LookPanelEvent): void {
    switch (event.type) {
      case 'dataPicked':
        this.closer.open({ workflows: event.workflows.split(','), filters: [] });
        break;
      case 'starterPicked':
        this.closer.open(event.starter.look);
        break;
      case 'questionChanged':
        this.closer.patch({ ...event.patch, lrow: null });
        break;
      case 'searchTyped':
        this.closer.patch({ lq: event.text.trim() || null }, true);
        break;
      case 'rowOpened':
        this.closer.patch({ lrow: event.row });
        break;
      case 'rowClosed':
        this.closer.patch({ lrow: null });
        break;
      case 'rulePressed': {
        const look = this.look();
        if (look) this.ruleEditor.open({ draft: draftFromLook(look, this.dataset()) });
        break;
      }
      case 'closed':
        this.closer.close();
        break;
    }
  }

  private param(name: string): string | undefined {
    const value = this.drill.params()[name];
    return typeof value === 'string' && value.trim() ? value.trim() : undefined;
  }
}

const seconds = (iso: string | undefined) => (iso ? Math.floor(Date.parse(iso) / 1000) : 0);
