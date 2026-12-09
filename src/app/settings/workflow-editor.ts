// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  resource,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../api/generated/api';
import {
  diffWorkflowRevisions,
  getWorkflow,
  listWorkflowRevisions,
  storeWorkflowConfig,
} from '../api/generated/functions';
import { ConfigChange, JsonObject, RevisionDto } from '../api/generated/models';
import { relativeTime } from './format';
import { SandboxService } from '../sandbox/sandbox-service';
import { ConfigEditor, configParseError } from './config-editor';
import { WorkflowThresholds } from './workflow-thresholds';

/** A workflow's config as JSON: edit, save as a new revision, and compare with earlier ones. */
@Component({
  selector: 'app-workflow-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, WorkflowThresholds, ConfigEditor],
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
        @if (sandbox.visible() && current()) {
          <button
            class="btn ghost"
            [disabled]="!!parseError()"
            title="Run this config, with your edits, on a sample file in the sandbox. Nothing is saved."
            (click)="test()"
          >
            Test in sandbox
          </button>
        }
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
        <app-config-editor
          [(text)]="text"
          [ready]="!!current()"
          [status]="dirty() ? 'Edited' : 'Saved'"
          (save)="save()"
        >
          @if (current() && !parseError() && categoryNames().length) {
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
        </app-config-editor>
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
    .grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 300px;
      gap: 16px;
      margin-top: 16px;
      align-items: start;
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
  private readonly router = inject(Router);
  protected readonly sandbox = inject(SandboxService);
  private saved = '';

  protected readonly ago = relativeTime;
  protected readonly current = signal<RevisionDto | null>(null);
  protected readonly text = signal('');
  protected readonly saving = signal(false);
  protected readonly message = signal<{ kind: 'ok' | 'error'; text: string } | null>(null);
  protected readonly compareTo = signal<number | string | null>(null);

  protected readonly dirty = computed(() => this.current() !== null && this.text() !== this.saved);
  /** The category names this config counts, live from the editor text, so edits show at once. */
  protected readonly categoryNames = computed(() =>
    this.parseError() ? [] : categoryNames(JSON.parse(this.text() || '{}')),
  );
  protected readonly parseError = computed(() => configParseError(this.text()));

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
    // The route sets workflowId after construction.
    afterNextRender(() => void this.load());
    void this.sandbox.check();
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
  }

  protected revert(): void {
    this.text.set(this.saved);
    this.message.set(null);
  }

  /** Opens the sandbox with this config, edits included; saving there makes a new revision of this workflow. */
  protected test(): void {
    const cur = this.current();
    if (!cur || this.parseError()) return;
    this.sandbox.give({
      workflowId: this.workflowId(),
      revision: cur.revision,
      eTag: cur.eTag,
      text: this.text(),
      savedText: this.saved,
    });
    void this.router.navigate(['/settings/sandbox']);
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
