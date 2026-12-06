// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { json } from '@codemirror/lang-json';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { Api } from '../api/generated/api';
import {
  diffWorkflowRevisions,
  getWorkflow,
  listWorkflowRevisions,
  storeWorkflowConfig,
} from '../api/generated/functions';
import { ConfigChange, JsonObject, RevisionDto } from '../api/generated/models';
import { relativeTime } from './format';
import { SegPill } from '../ui/seg-pill';
import { ConfigForm } from './config-form';
import { Schema } from './config-schema';
import { WorkflowThresholds } from './workflow-thresholds';

/** A workflow's config as JSON: edit, save as a new revision, and compare with earlier ones. */
@Component({
  selector: 'app-workflow-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, WorkflowThresholds, ConfigForm, SegPill],
  template: `
    <a routerLink="/settings/workflows" class="back muted">← Workflows</a>
    <div class="head">
      <div>
        <h2 class="mono">{{ workflowId() }}</h2>
        @if (current(); as c) {
          <p class="muted meta">
            Revision <span class="mono">{{ c.revision }}</span> ·
            {{ c.source === 'agent' ? 'from agent' : 'by' }}
            <span class="mono">{{ c.source === 'agent' ? c.agentId : c.updatedBy }}</span> ·
            <span class="mono">{{ ago(c.updatedAt) }}</span>
          </p>
        }
      </div>
      <div class="actions">
        @if (dirty()) {
          <button class="btn ghost" (click)="revert()">Discard</button>
        }
        <button
          class="btn primary"
          [disabled]="!dirty() || !!parseError() || saving()"
          (click)="save()"
        >
          {{ saving() ? 'Saving…' : 'Save revision' }}
        </button>
      </div>
    </div>

    @if (message(); as m) {
      <div class="note fade-in" [class.error-box]="m.kind === 'error'" [class.ok]="m.kind === 'ok'">
        {{ m.text }}
      </div>
    }
    @for (w of current()?.warnings ?? []; track w) {
      <div class="note warn">{{ w }}</div>
    }

    <div class="grid">
      <section class="panel editor-panel">
        <div class="panel-head">
          <div class="seg" appSegPill role="group" aria-label="Editor">
            <button [class.on]="mode() === 'form'" (click)="setMode('form')">Form</button>
            <button [class.on]="mode() === 'json'" (click)="setMode('json')">JSON</button>
          </div>
          <span class="status" [class.data]="parseError()" [class.bad]="parseError()">{{
            parseError() ?? (dirty() ? 'Edited' : 'Saved')
          }}</span>
        </div>
        @if (current() && !parseError()) {
          @if (categoryNames().length) {
            <div class="attrs">
              <span class="muted label">Categories</span>
              @for (name of categoryNames(); track name) {
                <a
                  class="attr mono"
                  [routerLink]="['/explore']"
                  [queryParams]="{ wf: workflowId(), cat: name, tab: 'categories' }"
                  [title]="'Rank and chart the ' + name + ' values in Explore'"
                  >{{ name }}</a
                >
              }
            </div>
          }
        }
        @if (mode() === 'form') {
          @if (parseError()) {
            <p class="muted pad">Fix the JSON first, then the form can show it.</p>
          } @else if (schema(); as sc) {
            <app-config-form [schema]="sc" [value]="config()" (valueChange)="fromForm($event)" />
          } @else if (current()) {
            <div style="padding: 16px"><div class="skeleton" style="height: 240px"></div></div>
          }
        }
        <div class="editor" #editor [hidden]="mode() !== 'json'"></div>
        @if (!current()) {
          <div style="padding: 16px"><div class="skeleton" style="height: 360px"></div></div>
        }
      </section>

      <section class="panel side">
        <div class="panel-head"><h2>Revisions</h2></div>
        <ol class="revs">
          @for (r of revisions.value() ?? []; track r.revision) {
            <li>
              <button
                [class.on]="compareTo() === r.revision"
                (click)="compare(r)"
                [disabled]="r.revision === current()?.revision"
              >
                <span class="mono">r{{ r.revision }}</span>
                <span class="who mono">{{ r.source === 'agent' ? r.agentId : r.updatedBy }}</span>
                <span class="faint mono when">{{ ago(r.updatedAt) }}</span>
              </button>
            </li>
          }
        </ol>
        @if (compareTo() !== null) {
          <div class="diff fade-in">
            <div class="diff-head">
              <span class="muted mono">r{{ compareTo() }} → r{{ current()?.revision }}</span>
              <button class="btn ghost small" (click)="compareTo.set(null)">Close</button>
            </div>
            @if (diff.hasValue()) {
              @for (c of diff.value(); track c.path) {
                <div class="change">
                  <div class="path mono">{{ c.path }}</div>
                  <div class="from mono">− {{ show(c.from) }}</div>
                  <div class="to mono">+ {{ show(c.to) }}</div>
                </div>
              } @empty {
                <p class="faint">No differences.</p>
              }
            } @else {
              <div class="skeleton" style="height: 80px"></div>
            }
          </div>
        }
        <app-workflow-thresholds [workflowId]="workflowId()" />
      </section>
    </div>
  `,
  styles: `
    .back {
      display: inline-block;
      margin-bottom: 12px;
      text-decoration: none;
      font-size: 13px;
    }
    .head {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 16px;
      flex-wrap: wrap;
    }
    .meta {
      margin: 4px 0 0;
    }
    .actions {
      display: flex;
      gap: 8px;
    }
    .note {
      margin-top: 12px;
      padding: 10px 14px;
      border-radius: var(--r-sm);
      border: 1px solid var(--line);
    }
    .note.ok {
      border-color: color-mix(in srgb, var(--ok) 40%, transparent);
      color: var(--ok);
    }
    .note.warn {
      border-color: color-mix(in srgb, var(--s4) 45%, transparent);
      color: var(--s4);
    }
    .pad {
      padding: 16px;
    }
    .grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 300px;
      gap: 16px;
      margin-top: 16px;
      align-items: start;
    }
    .status {
      font-size: 12px;
      color: var(--fg-3);
    }
    .status.bad {
      color: var(--danger);
    }
    .attrs {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      padding: 8px 16px;
      border-bottom: 1px solid var(--line);
      font-size: 12px;
    }
    .attrs .label {
      margin-right: 4px;
    }
    .attr {
      padding: 2px 10px;
      border: 1px solid var(--line);
      border-radius: 999px;
      text-decoration: none;
      color: var(--fg-2);
    }
    .attr:hover {
      background: var(--hover);
      color: var(--fg);
    }
    .editor :is(.cm-editor) {
      height: 560px;
      font-size: 12.5px;
    }
    .revs {
      list-style: none;
      margin: 0;
      padding: 6px 0;
    }
    .revs button {
      display: grid;
      grid-template-columns: 40px minmax(0, 1fr) auto;
      gap: 8px;
      width: 100%;
      padding: 7px 16px;
      border: 0;
      background: transparent;
      text-align: left;
      cursor: pointer;
    }
    .revs button:hover:not(:disabled),
    .revs button.on {
      background: var(--hover);
    }
    .revs button:disabled {
      cursor: default;
      font-weight: 500;
    }
    .who {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .when {
      font-size: 12px;
    }
    .diff {
      border-top: 1px solid var(--line);
      padding: 12px 16px 16px;
    }
    .diff-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 8px;
    }
    .small {
      height: 26px;
    }
    .change {
      padding: 8px 0;
      border-bottom: 1px solid var(--line);
      word-break: break-all;
    }
    .path {
      color: var(--fg-2);
      margin-bottom: 2px;
    }
    .from {
      color: var(--danger);
    }
    .to {
      color: var(--ok);
    }
    @media (max-width: 1080px) {
      .grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class WorkflowEditor {
  readonly workflowId = input.required<string>();

  private readonly api = inject(Api);
  private readonly editorEl = viewChild.required<ElementRef<HTMLDivElement>>('editor');
  private view?: EditorView;
  private saved = '';

  protected readonly ago = relativeTime;
  protected readonly current = signal<RevisionDto | null>(null);
  protected readonly text = signal('');
  protected readonly saving = signal(false);
  protected readonly message = signal<{ kind: 'ok' | 'error'; text: string } | null>(null);
  protected readonly compareTo = signal<number | string | null>(null);

  /** The form or the JSON text: both edit the same text, so a change in one shows in the other. */
  protected readonly mode = signal<'form' | 'json'>('form');
  /** fbmcp-w's workflow schema, loaded when the form first shows (it is 35 KB). */
  protected readonly schema = signal<Schema | null>(null);
  /** The text as an object, for the form; empty while the text does not parse. */
  protected readonly config = computed(() =>
    this.parseError() ? {} : JSON.parse(this.text() || '{}'),
  );

  protected readonly dirty = computed(() => this.current() !== null && this.text() !== this.saved);
  /** The category names this config counts, live from the editor text, so edits show at once. */
  protected readonly categoryNames = computed(() =>
    this.parseError() ? [] : categoryNames(JSON.parse(this.text() || '{}')),
  );
  protected readonly parseError = computed(() => {
    try {
      const v = JSON.parse(this.text() || '{}');
      return v && typeof v === 'object' && !Array.isArray(v) ? null : 'Must be a JSON object';
    } catch (e) {
      return (e as Error).message.replace(/^JSON\.parse: /, '');
    }
  });

  protected readonly revisions = resource({
    params: () => ({ id: this.workflowId(), rev: this.current()?.revision }),
    loader: ({ params }) => this.api.invoke(listWorkflowRevisions, { workflowId: params.id }),
  });

  protected readonly diff = resource({
    params: () => {
      const from = this.compareTo();
      const to = this.current()?.revision;
      return from === null || to === undefined ? undefined : { id: this.workflowId(), from, to };
    },
    loader: ({ params }): Promise<ConfigChange[]> =>
      this.api.invoke(diffWorkflowRevisions, {
        workflowId: params.id,
        from: params.from,
        to: params.to,
      }),
  });

  constructor() {
    void import('./workflow.schema.json').then((m) =>
      this.schema.set(m.default as unknown as Schema),
    );
    afterNextRender(() => {
      this.view = new EditorView({
        parent: this.editorEl().nativeElement,
        state: EditorState.create({ doc: '', extensions: this.extensions() }),
      });
      void this.load();
    });
    inject(DestroyRef).onDestroy(() => this.view?.destroy());
  }

  private extensions() {
    return [
      basicSetup,
      json(),
      keymap.of([{ key: 'Mod-s', preventDefault: true, run: () => (void this.save(), true) }]),
      EditorView.updateListener.of((u) => {
        if (u.docChanged) this.text.set(u.state.doc.toString());
      }),
      // Colors from the portal's tokens, so the editor follows light and dark.
      EditorView.theme({
        '&': { backgroundColor: 'var(--surface)', color: 'var(--fg)' },
        '.cm-content': { fontFamily: 'var(--ub-mono)', caretColor: 'var(--fg)' },
        '.cm-gutters': { backgroundColor: 'var(--surface)', color: 'var(--fg-3)', border: 'none' },
        '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'var(--hover)' },
        '&.cm-focused': { outline: 'none' },
        '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': {
          backgroundColor: 'color-mix(in srgb, var(--focus) 22%, transparent) !important',
        },
        '.cm-cursor': { borderLeftColor: 'var(--fg)' },
      }),
    ];
  }

  private async load(): Promise<void> {
    try {
      const rev = await this.api.invoke(getWorkflow, { workflowId: this.workflowId() });
      this.setRevision(rev);
    } catch (e) {
      this.message.set({
        kind: 'error',
        text:
          (e as HttpErrorResponse).status === 404
            ? 'There is no such workflow.'
            : 'The workflow could not be loaded.',
      });
    }
  }

  private setRevision(rev: RevisionDto): void {
    this.saved = JSON.stringify(rev.config, null, 2);
    this.current.set(rev);
    this.text.set(this.saved);
    this.view?.dispatch({
      changes: { from: 0, to: this.view.state.doc.length, insert: this.saved },
    });
  }

  protected setMode(mode: 'form' | 'json'): void {
    this.mode.set(mode);
    // The JSON editor measured itself while hidden.
    if (mode === 'json') queueMicrotask(() => this.view?.requestMeasure());
  }

  /** A change in the form: the config as text, through the editor so the JSON tab and undo stay in step. */
  protected fromForm(config: unknown): void {
    const next = JSON.stringify(config, null, 2);
    if (this.view) {
      this.view.dispatch({ changes: { from: 0, to: this.view.state.doc.length, insert: next } });
    } else this.text.set(next);
  }

  protected revert(): void {
    this.view?.dispatch({
      changes: { from: 0, to: this.view.state.doc.length, insert: this.saved },
    });
    this.message.set(null);
  }

  protected compare(r: RevisionDto): void {
    this.compareTo.set(this.compareTo() === r.revision ? null : r.revision);
  }

  protected async save(): Promise<void> {
    const cur = this.current();
    if (!cur || !this.dirty() || this.parseError() || this.saving()) return;
    this.saving.set(true);
    this.message.set(null);
    try {
      const next = await this.api.invoke(storeWorkflowConfig, {
        workflowId: this.workflowId(),
        // Saves only on top of the revision that was loaded; someone else's newer save is never overwritten.
        'If-Match': cur.eTag,
        body: { config: JSON.parse(this.text()) as JsonObject },
      });
      this.setRevision(next);
      this.message.set({
        kind: 'ok',
        text: `Saved as revision ${next.revision}. Agents pick it up on their next sync.`,
      });
    } catch (e) {
      const status = (e as HttpErrorResponse).status;
      this.message.set({
        kind: 'error',
        text:
          status === 412
            ? 'This workflow changed since you opened it. Copy your edits, reload the page, and apply them again.'
            : status === 400
              ? 'The config was refused: ' + problemText((e as HttpErrorResponse).error)
              : status === 403
                ? 'Your role cannot change workflows (operator needed).'
                : 'The config could not be saved.',
      });
    } finally {
      this.saving.set(false);
    }
  }

  protected show(v: unknown): string {
    return v === null || v === undefined ? '∅' : JSON.stringify(v);
  }
}

/** The names of a config's categories (`categories.entries[].name`), in order, deduped. */
export function categoryNames(config: unknown): string[] {
  const entries = (config as { categories?: { entries?: unknown } } | null)?.categories?.entries;
  if (!Array.isArray(entries)) return [];
  const seen = new Set<string>();
  for (const e of entries) {
    const name = (e as { name?: unknown } | null)?.name;
    if (typeof name === 'string' && /^[A-Za-z0-9_.-]{1,128}$/.test(name)) seen.add(name);
  }
  return [...seen];
}

function problemText(error: unknown): string {
  const e = error as { errors?: Record<string, string[]>; detail?: string; title?: string } | null;
  if (e?.errors)
    return Object.entries(e.errors)
      .map(([k, v]) => `${k}: ${v.join(', ')}`)
      .join('; ');
  return e?.detail ?? e?.title ?? 'invalid';
}
