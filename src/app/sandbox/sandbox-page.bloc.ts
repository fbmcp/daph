// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import type { ConfigChange } from '../data/models/fleet';
import type { Row } from '../data/models/records';
import type { SandboxRunResponse } from '../data/models/sandbox';
import { Bloc } from '../core/bloc/bloc';
import { httpStatus, problemText } from '../data/problem';
import { SandboxRepository } from '../data/sandbox.repository';
import { WorkflowsRepository } from '../data/workflows.repository';
import { configParseError } from '../settings/config-editor';
import {
  configDiff,
  filterLines,
  headline,
  inputProblem,
  isWorkflowId,
  limitNote,
  needsMachineName,
  resultRows,
  stoppedText,
  terminalLines,
  truncatedNote,
  VerdictFilter,
  versionWarning,
  withId,
} from './sandbox-model';
import { SandboxHandoff, SandboxService } from './sandbox-service';

export type Tab = 'files' | 'lines' | 'matches' | 'rules' | 'summary';
export type SaveAs = 'revision' | 'new';

/** The workflow a config came from: saving makes its next revision. */
export interface Base {
  workflowId: string;
  revision: number | string;
  eTag: string;
  text: string;
}

const LINES_SHOWN = 500;

export interface SandboxState {
  text: string;
  base: Base | null;
  inputMode: 'paste' | 'upload';
  pasted: string;
  fileName: string;
  file: File | null;
  machineName: string;
  running: boolean;
  result: SandboxRunResponse | null;
  notice: { kind: 'ok' | 'error'; text: string; link?: string[] } | null;
  saving: { as: SaveAs; name: string; busy: boolean } | null;
  tab: Tab;
  verdict: VerdictFilter;
  lineText: string;
  rule: string | undefined;
  openRow: Row | null;
}

/** The fields a view may set directly: what is typed and what is picked. */
type Edit = Partial<
  Pick<
    SandboxState,
    | 'text'
    | 'inputMode'
    | 'pasted'
    | 'fileName'
    | 'file'
    | 'machineName'
    | 'tab'
    | 'verdict'
    | 'lineText'
    | 'rule'
    | 'openRow'
  >
>;

export type SandboxEvent =
  | { type: 'opened'; handoff: SandboxHandoff | null }
  | { type: 'edited'; edit: Edit }
  | { type: 'startPicked'; workflowId: string }
  | { type: 'started'; base: Base }
  | { type: 'runPressed' }
  | { type: 'ran'; result: SandboxRunResponse }
  | { type: 'discarded' }
  | { type: 'saveOpened' }
  | { type: 'saveClosed' }
  | { type: 'saveAsPicked'; as: SaveAs }
  | { type: 'nameTyped'; name: string }
  | { type: 'savePressed' }
  | { type: 'saved'; base: Base }
  | { type: 'noticed'; text: string };

const NOTHING_RUN = { result: null, notice: null };

@Injectable()
export class SandboxPageBloc extends Bloc<SandboxEvent, SandboxState> {
  private readonly repo = inject(SandboxRepository);
  private readonly workflowsRepo = inject(WorkflowsRepository);
  private readonly sandbox = inject(SandboxService);

  readonly workflows = resource({ loader: () => this.workflowsRepo.workflows(true) });

  readonly text = computed(() => this.state().text);
  readonly base = computed(() => this.state().base);
  readonly inputMode = computed(() => this.state().inputMode);
  readonly pasted = computed(() => this.state().pasted);
  readonly fileName = computed(() => this.state().fileName);
  readonly file = computed(() => this.state().file);
  readonly machineName = computed(() => this.state().machineName);
  readonly running = computed(() => this.state().running);
  readonly result = computed(() => this.state().result);
  readonly notice = computed(() => this.state().notice);
  readonly saving = computed(() => this.state().saving);
  readonly tab = computed(() => this.state().tab);
  readonly verdict = computed(() => this.state().verdict);
  readonly lineText = computed(() => this.state().lineText);
  readonly rule = computed(() => this.state().rule);
  readonly openRow = computed(() => this.state().openRow);

  readonly parseError = computed(() => configParseError(this.text()));
  private readonly config = computed(() =>
    this.parseError() ? null : (JSON.parse(this.text() || '{}') as Record<string, unknown>),
  );
  readonly askMachine = computed(() => needsMachineName(this.config()));

  /** Config edits, input or a result that a navigation would lose. */
  readonly dirty = computed(
    () =>
      this.text() !== (this.base()?.text ?? '{}') ||
      this.pasted() !== '' ||
      this.file() !== null ||
      this.result() !== null,
  );

  readonly maxBytes = computed(() => Number(this.sandbox.status()?.maxUploadBytes ?? 5242880));
  readonly maxText = computed(() => sizeText(this.maxBytes()));
  readonly inputNote = computed(() =>
    inputProblem(
      { file: this.inputMode() === 'upload' ? this.file() : null, text: this.pasted() },
      this.maxBytes(),
    ),
  );
  readonly canRun = computed(
    () =>
      this.sandbox.runnable() &&
      !this.running() &&
      !this.parseError() &&
      this.inputNote() === null &&
      (!this.askMachine() || this.machineName().trim() !== ''),
  );

  readonly versionNote = computed(() => {
    const s = this.sandbox.status();
    return s ? versionWarning(s.engineVersion, s.agentVersions) : null;
  });

  readonly issues = computed(() => this.result()?.issues ?? []);
  readonly stopped = computed(() => {
    const r = this.result();
    return r ? stoppedText(r) : null;
  });
  readonly terminals = computed(() => terminalLines(this.result()?.run?.terminals ?? []));
  readonly limit = computed(() => {
    const r = this.result();
    return r ? limitNote(r) : null;
  });
  readonly head = computed(() => {
    const r = this.result();
    return r ? headline(r) : '';
  });
  readonly rows = computed(() => resultRows(this.result() ?? {}));
  readonly rowsNote = computed(() =>
    truncatedNote(this.rows().rows.length, this.result()?.rowsTotal, 'matched rows'),
  );
  readonly flowsNote = computed(() =>
    truncatedNote(this.rows().ruleRows.length, this.result()?.ruleRowsTotal, 'flows'),
  );

  readonly verdicts = computed(() => {
    const l = this.result()?.lines;
    const n = (v: unknown) => Number(v ?? 0);
    return [
      { id: 'all' as const, label: 'All', count: n(l?.total) },
      { id: 'matched' as const, label: 'Matched', count: n(l?.matched) },
      { id: 'stepOnly' as const, label: 'Rule step only', count: n(l?.stepOnly) },
      { id: 'notMatched' as const, label: 'Not matched', count: n(l?.notMatched) },
      { id: 'malformed' as const, label: 'Malformed', count: n(l?.malformed) },
    ];
  });
  private readonly filteredLines = computed(() =>
    filterLines(this.result()?.lines?.lines ?? [], this.verdict(), this.lineText()),
  );
  readonly shownLines = computed(() => this.filteredLines().slice(0, LINES_SHOWN));
  readonly moreLines = computed(() => this.filteredLines().length - LINES_SHOWN);

  readonly ruleFlows = computed(() => {
    const r = this.rule();
    const all = this.rows().ruleRows;
    return r ? all.filter((x) => x.rule === r) : all;
  });

  readonly summaryKeys = computed(() => {
    const keys = new Set<string>();
    for (const s of this.result()?.run?.summary ?? [])
      Object.keys(s.group).forEach((k) => keys.add(k));
    return [...keys];
  });

  readonly changes = computed<ConfigChange[]>(() => {
    const b = this.base();
    const c = this.config();
    if (!b || !c) return [];
    return configDiff(JSON.parse(b.text), c);
  });

  readonly canSave = computed(() => {
    const s = this.saving();
    if (!s || this.parseError()) return false;
    return s.as === 'new' ? isWorkflowId(s.name) : this.changes().length > 0;
  });

  constructor() {
    super({
      text: '{}',
      base: null,
      inputMode: 'paste',
      pasted: '',
      fileName: 'paste.log',
      file: null,
      machineName: '',
      running: false,
      result: null,
      notice: null,
      saving: null,
      tab: 'lines',
      verdict: 'all',
      lineText: '',
      rule: undefined,
      openRow: null,
    });
  }

  protected reduce(state: SandboxState, event: SandboxEvent): SandboxState {
    switch (event.type) {
      case 'opened': {
        const h = event.handoff;
        if (!h) return state;
        const base = {
          workflowId: h.workflowId,
          revision: h.revision,
          eTag: h.eTag,
          text: h.savedText,
        };
        return { ...state, base, text: h.text };
      }
      case 'edited':
        return { ...state, ...event.edit };
      case 'startPicked':
        return state;
      case 'savePressed':
        return state.saving ? { ...state, saving: { ...state.saving, busy: true } } : state;
      case 'started':
        return { ...state, ...NOTHING_RUN, base: event.base, text: event.base.text };
      case 'runPressed':
        return { ...state, running: true, notice: null, openRow: null };
      case 'ran': {
        const r = event.result;
        const tab =
          r.status === 'ok' ? ((r.lines?.lines?.length ?? 0) > 0 ? 'lines' : 'files') : state.tab;
        return { ...state, running: false, result: r, rule: undefined, tab };
      }
      case 'discarded':
        return {
          ...state,
          ...NOTHING_RUN,
          text: state.base?.text ?? '{}',
          pasted: '',
          file: null,
          machineName: '',
          saving: null,
          openRow: null,
        };
      case 'saveOpened': {
        const id = idOf(state.text);
        const b = state.base;
        return {
          ...state,
          saving: { as: b ? 'revision' : 'new', name: b ? '' : id, busy: false },
        };
      }
      case 'saveClosed':
        return { ...state, saving: null };
      case 'saveAsPicked':
        return state.saving ? { ...state, saving: { ...state.saving, as: event.as } } : state;
      case 'nameTyped':
        return state.saving
          ? { ...state, saving: { ...state.saving, name: event.name.trim() } }
          : state;
      case 'saved': {
        const b = event.base;
        const text = `Saved as revision ${b.revision} of ${b.workflowId}. Agents pick it up on their next sync.`;
        const link = ['/settings/workflows', b.workflowId];
        return {
          ...state,
          base: b,
          text: b.text,
          saving: null,
          notice: { kind: 'ok', text, link },
        };
      }
      case 'noticed':
        return {
          ...state,
          running: false,
          saving: state.saving ? { ...state.saving, busy: false } : null,
          notice: { kind: 'error', text: event.text },
        };
    }
  }

  override add(event: SandboxEvent): void {
    if (event.type === 'runPressed' && !this.canRun()) return;
    if (event.type === 'savePressed' && (!this.canSave() || this.state().saving?.busy)) return;
    super.add(event);
  }

  protected override handle(event: SandboxEvent): void {
    if (event.type === 'opened') void this.sandbox.check(true);
    else if (event.type === 'startPicked') void this.startFrom(event.workflowId);
    else if (event.type === 'runPressed') void this.run();
    else if (event.type === 'savePressed') void this.save();
  }

  /** Loads another workflow's latest config as the starting point. */
  private async startFrom(workflowId: string): Promise<void> {
    try {
      const rev = await this.workflowsRepo.revision(workflowId);
      const text = JSON.stringify(rev.config, null, 2);
      const base = { workflowId, revision: rev.revision, eTag: rev.eTag, text };
      this.add({ type: 'started', base });
    } catch {
      this.add({ type: 'noticed', text: 'The workflow could not be loaded.' });
    }
  }

  private async run(): Promise<void> {
    const { inputMode, text, machineName, fileName, pasted, file } = this.state();
    const upload = inputMode === 'upload';
    try {
      const result = await this.repo.run({
        config: text,
        machineName: this.askMachine() ? machineName.trim() : null,
        fileName: upload ? null : fileName.trim() || null,
        text: upload ? null : pasted,
        file: upload ? file : null,
      });
      this.add({ type: 'ran', result });
    } catch (e) {
      this.add({ type: 'noticed', text: runError(e) });
      if (httpStatus(e) === 503) void this.sandbox.check(true);
    }
  }

  private async save(): Promise<void> {
    const { saving: s, base: b } = this.state();
    const config = this.config();
    if (!s || !config) return;
    const workflowId = s.as === 'new' ? s.name : b!.workflowId;
    try {
      // A revision only on top of the one loaded; a new workflow only if the id is free.
      const rev = await this.workflowsRepo.storeConfig(
        workflowId,
        withId(config, workflowId),
        s.as === 'new' ? null : b!.eTag,
      );
      const text = JSON.stringify(rev.config, null, 2);
      this.add({
        type: 'saved',
        base: { workflowId, revision: rev.revision, eTag: rev.eTag, text },
      });
    } catch (e) {
      const status = httpStatus(e);
      this.add({
        type: 'noticed',
        text:
          status === 412
            ? s.as === 'new'
              ? `A workflow named ${workflowId} exists already. Pick another id, or start from it.`
              : `${workflowId} changed since you loaded it. Copy your edits, start from it again, and reapply them.`
            : status === 400
              ? 'The config was refused: ' + problemText(e)
              : status === 403
                ? 'Your role cannot change workflows (operator needed).'
                : 'The config could not be saved.',
      });
    }
  }
}

function runError(e: unknown): string {
  const detail = (e as { error?: { detail?: string } | null }).error?.detail;
  switch (httpStatus(e)) {
    case 400:
      return 'The request was refused: ' + problemText(e);
    case 403:
      return 'The sandbox is for operators. Your role cannot run it.';
    case 413:
      return detail ? `Too large: ${detail}.` : 'The input is too large.';
    case 429:
      return detail ? `Slow down: ${detail}.` : 'Too many runs; wait a minute.';
    case 503:
      return detail ? `The sandbox cannot run: ${detail}.` : 'The sandbox cannot run now.';
    default:
      return 'The run could not be started.';
  }
}

export function sizeText(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** The id a config names itself by; empty when the text is not a config. */
function idOf(text: string): string {
  return configParseError(text) ? '' : ((JSON.parse(text || '{}') as { id?: string }).id ?? '');
}
