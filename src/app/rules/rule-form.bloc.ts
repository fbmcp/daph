// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import type { JsonObject } from '../data/models/workflows';
import type { RulePreview } from '../data/models/rules';
import type { SandboxRunResponse } from '../data/models/sandbox';
import { problemMessage } from '../data/problem';
import { RulesRepository } from '../data/rules.repository';
import { SandboxRepository } from '../data/sandbox.repository';
import { WorkflowsRepository } from '../data/workflows.repository';
import { dataName } from '../look/look';
import { SandboxService } from '../sandbox/sandbox-service';
import { needsMachineName } from '../sandbox/sandbox-model';
import {
  caseLength,
  impactText,
  lengthText,
  ruleAnswer,
  timeText,
} from '../workspaces/shared/rule-view';
import type { WorkspaceDef } from '../workspaces/shared/workspace-resolver';
import {
  canHold,
  draftOf,
  fieldsOf,
  isPercent,
  missing,
  newDraft,
  type RuleDraft,
  type RuleKind,
  withRule,
} from './rule-draft';
import { RuleEditor, type RuleTask } from './rule-editor';

/** What a rule found before it is saved. */
export interface Found {
  sentence: string;
  cases: { start: string; group: string; length: string; impact: string }[];
}

export type RuleFormEvent =
  | { type: 'opened'; workspace: WorkspaceDef; task: RuleTask }
  | { type: 'kindPicked'; kind: RuleKind }
  | { type: 'workflowPicked'; workflow: string }
  | { type: 'changed'; patch: Partial<RuleDraft> }
  | { type: 'configLoaded'; workflow: string; config: JsonObject }
  | { type: 'filePicked'; file: File | null }
  | { type: 'machineTyped'; name: string }
  | { type: 'previewPressed' }
  | { type: 'previewed'; found: Found }
  | { type: 'savePressed' }
  | { type: 'saved' }
  | { type: 'deletePressed' }
  | { type: 'deleteConfirmed' }
  | { type: 'failed'; text: string }
  | { type: 'closed' };

export interface RuleFormState {
  workspace: WorkspaceDef | null;
  draft: RuleDraft | null;
  /** The rule to edit, until its config is read. */
  edit: { workflow: string; name: string } | null;
  config: { workflow: string; config: JsonObject } | null;
  file: File | null;
  machine: string;
  busy: 'preview' | 'save' | 'delete' | null;
  found: Found | null;
  error: string | null;
  asksDelete: boolean;
  /** Saved, with something left to say. */
  saved: boolean;
}

const EMPTY: RuleFormState = {
  workspace: null,
  draft: null,
  edit: null,
  config: null,
  file: null,
  machine: '',
  busy: null,
  found: null,
  error: null,
  asksDelete: false,
  saved: false,
};

const sets = (ws: WorkspaceDef | null) =>
  ws ? [...ws.workflows, ...ws.ruleSets].map((w) => w.dto) : [];

/** The rule form: fields and limits from lists, a preview, and the save. Nothing is stored before "Save". */
@Injectable()
export class RuleFormBloc extends Bloc<RuleFormEvent, RuleFormState> {
  private readonly editor = inject(RuleEditor);
  private readonly rules = inject(RulesRepository);
  private readonly workflows = inject(WorkflowsRepository);
  private readonly sandboxRuns = inject(SandboxRepository);
  private readonly sandbox = inject(SandboxService);

  readonly draft = computed(() => this.state().draft);
  readonly editing = computed(() => !!this.state().draft?.name);
  readonly loading = computed(() => !!this.state().edit);
  private readonly workflow = computed(
    () => this.state().edit?.workflow ?? this.state().draft?.workflow ?? '',
  );
  readonly configRead = resource({
    params: () => this.workflow() || undefined,
    loader: async ({ params: workflow }) => {
      const { config } = await this.workflows.revision(workflow);
      this.add({ type: 'configLoaded', workflow, config });
      return true;
    },
  });
  readonly config = computed(() => {
    const c = this.state().config;
    return c?.workflow === this.workflow() ? c.config : null;
  });
  readonly fields = computed(() => {
    const c = this.config();
    return c ? fieldsOf(c) : null;
  });

  /** The kinds this workspace has data for. */
  readonly kinds = computed(() =>
    (['condition', 'event'] as const).filter((k) => this.dataFor(k).length > 0),
  );
  readonly dataOptions = computed(() => {
    const all = sets(this.state().workspace);
    return this.dataFor(this.draft()?.kind ?? 'condition').map((w) => ({
      id: w.id,
      name: dataName(w, all),
    }));
  });
  readonly problem = computed(() => {
    const d = this.draft();
    return d ? missing(d) : null;
  });
  readonly percent = computed(() => {
    const d = this.draft();
    const ds = this.fields()?.dataset;
    return !!d && isPercent(d, d.compareTo, ds);
  });
  readonly endPercent = computed(() => {
    const d = this.draft();
    const ds = this.fields()?.dataset;
    return !!d && isPercent(d, d.endCompareTo, ds);
  });
  readonly sandboxReady = this.sandbox.runnable;
  readonly asksMachine = computed(() => {
    const c = this.config();
    return !!c && needsMachineName(c as unknown as Record<string, unknown>);
  });
  readonly canPreview = computed(() => {
    const s = this.state();
    if (s.busy || !this.config() || this.problem()) return false;
    return s.draft?.kind === 'condition'
      ? true
      : !!s.file && this.sandboxReady() && (!this.asksMachine() || !!s.machine.trim());
  });

  constructor() {
    super(EMPTY);
  }

  protected reduce(state: RuleFormState, event: RuleFormEvent): RuleFormState {
    switch (event.type) {
      case 'opened': {
        const fresh = { ...EMPTY, workspace: event.workspace, edit: event.task.edit ?? null };
        if (event.task.edit) return fresh;
        const all = sets(event.workspace);
        const kind = all.some((w) => canHold('condition', w)) ? 'condition' : 'event';
        const first = all.find((w) => canHold(kind, w))?.id ?? '';
        return { ...fresh, draft: event.task.draft ?? newDraft(kind, first) };
      }
      case 'configLoaded': {
        const next = { ...state, config: { workflow: event.workflow, config: event.config } };
        if (state.edit?.workflow !== event.workflow) return next;
        const draft = draftOf(event.config, event.workflow, state.edit.name);
        return draft
          ? { ...next, draft, edit: null }
          : { ...next, edit: null, error: 'This rule is no longer in the workflow.' };
      }
      case 'kindPicked': {
        const d = state.draft;
        if (!d || d.name || d.kind === event.kind) return state;
        const all = sets(state.workspace).filter((w) => canHold(event.kind, w));
        const workflow = all.some((w) => w.id === d.workflow) ? d.workflow : (all[0]?.id ?? '');
        // What is written stays; what is picked belongs to the other kind.
        const { question, description, caseOne, caseMany } = d;
        const draft = {
          ...newDraft(event.kind, workflow),
          question,
          description,
          caseOne,
          caseMany,
        };
        return { ...state, draft, found: null, error: null };
      }
      case 'workflowPicked': {
        const d = state.draft;
        if (!d || d.name) return state;
        const { question, description, caseOne, caseMany } = d;
        const draft = {
          ...newDraft(d.kind, event.workflow),
          question,
          description,
          caseOne,
          caseMany,
        };
        return { ...state, draft, found: null, error: null };
      }
      case 'changed': {
        if (!state.draft) return state;
        const patch = { ...event.patch };
        if (patch.compareTo) patch.endCompareTo = patch.compareTo;
        return { ...state, draft: { ...state.draft, ...patch }, found: null, error: null };
      }
      case 'filePicked':
        return { ...state, file: event.file, found: null, error: null };
      case 'machineTyped':
        return { ...state, machine: event.name };
      case 'previewPressed':
        return { ...state, busy: 'preview', found: null, error: null };
      case 'previewed':
        return { ...state, busy: null, found: event.found };
      case 'savePressed':
        return { ...state, busy: 'save', error: null };
      case 'saved':
        return { ...state, busy: null, saved: true };
      case 'deletePressed':
        return { ...state, asksDelete: !state.asksDelete };
      case 'deleteConfirmed':
        return { ...state, busy: 'delete', error: null };
      case 'failed':
        return { ...state, busy: null, error: event.text };
      case 'closed':
        return EMPTY;
    }
  }

  protected override handle(event: RuleFormEvent, state: RuleFormState): void {
    if (event.type === 'opened') void this.sandbox.check();
    else if (event.type === 'previewPressed') void this.preview(state);
    else if (event.type === 'savePressed') void this.save(state);
    else if (event.type === 'deleteConfirmed') void this.remove(state);
    else if (event.type === 'closed') this.editor.close();
  }

  private dataFor(kind: RuleKind) {
    return sets(this.state().workspace).filter((w) => canHold(kind, w));
  }

  private async preview({ draft, file, machine }: RuleFormState): Promise<void> {
    const config = this.config();
    if (!draft || !config) return;
    try {
      const next = withRule(config, draft);
      const found =
        draft.kind === 'condition'
          ? fromData(await this.rules.previewRule(draft.workflow, ruleOf(next)))
          : fromFile(
              await this.sandboxRuns.run({
                config: JSON.stringify(next.config),
                machineName: this.asksMachine() ? machine.trim() : null,
                file,
              }),
              next.name,
              draft,
            );
      // An answer to a rule that was changed meanwhile is dropped.
      if (this.state().draft === draft) this.add({ type: 'previewed', found });
      else if (this.state().busy === 'preview') this.add({ type: 'failed', text: 'Changed.' });
    } catch (e) {
      this.add({ type: 'failed', text: problemMessage(e, 'The rule could not be tried.') });
    }
  }

  private async save({ draft }: RuleFormState): Promise<void> {
    if (!draft) return;
    try {
      await this.editor.save(draft);
      // A rule about a value answers at once; one about events waits for files.
      this.add({ type: draft.kind === 'condition' ? 'closed' : 'saved' });
    } catch (e) {
      this.add({ type: 'failed', text: e instanceof Error ? e.message : String(e) });
    }
  }

  private async remove({ draft }: RuleFormState): Promise<void> {
    if (!draft?.name) return;
    try {
      await this.editor.remove(draft.workflow, draft.name);
      this.add({ type: 'closed' });
    } catch (e) {
      this.add({ type: 'failed', text: e instanceof Error ? e.message : String(e) });
    }
  }
}

/** The rule itself, as the preview takes it. */
function ruleOf(next: { config: JsonObject; name: string }): JsonObject {
  const rules = (next.config as unknown as { rules: { conditions: { name: string }[] } }).rules;
  return rules.conditions.find((r) => r.name === next.name) as unknown as JsonObject;
}

const SHOWN = 5;

function fromData({ rule, result }: RulePreview): Found {
  const impact = rule.display.impact;
  return {
    sentence: ruleAnswer(rule, result),
    cases: result.items.slice(0, SHOWN).map((c) => ({
      start: timeText(c.start, rule),
      group: c.group ?? '',
      length: caseLength(c, rule),
      impact: impact ? `${impact.label} ${impactText(c.impact, impact.unit)}` : '',
    })),
  };
}

/** What a run on a sample file says about one rule. */
export function fromFile(r: SandboxRunResponse, name: string, d: RuleDraft): Found {
  const errors = (r.issues ?? []).filter((i) => i.severity.toLowerCase() === 'error');
  if (errors.length) throw new Error(errors.map((i) => i.message).join('; '));
  if (!r.run?.rules) throw new Error(r.run?.error ?? r.message ?? 'The file could not be read.');
  const rows = r.run.rules.summary.filter((s) => s.rule === name);
  const per = new Map<string, { n: number; max: number }>();
  for (const s of rows) {
    const at = per.get(s.outcome) ?? { n: 0, max: 0 };
    per.set(s.outcome, {
      n: at.n + Number(s.count),
      max: Math.max(at.max, Number(s.durMaxMs ?? 0)),
    });
  }
  const many = d.caseMany.trim() || 'cases';
  const words: Record<string, string> = {
    completed: d.completedLabel.trim() || 'ended',
    timeout: d.lateLabel.trim() || 'did not end in time',
    abandoned: 'started again before ending',
    failed: 'broken off',
    open: 'still going when the file ends',
  };
  const total = [...per.values()].reduce((n, o) => n + o.n, 0);
  if (!total) return { sentence: `No ${many} in this file.`, cases: [] };
  const parts = [...per].map(([o, x]) => `${x.n} ${(words[o] ?? o).toLowerCase()}`);
  const max = per.get('completed')?.max ?? 0;
  return {
    sentence:
      `${total} ${total === 1 ? d.caseOne.trim() || 'case' : many} in this file: ${parts.join(', ')}.` +
      (max ? ` The longest took ${lengthText(max)}.` : ''),
    cases: [],
  };
}
