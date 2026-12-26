// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnChanges,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Revision } from '../data/models/workflows';
import { Me } from '../core/me';
import { SandboxService } from '../sandbox/sandbox-service';
import { ConfigEditor } from './config-editor';
import { WorkflowSource } from './workflow-source';
import { WorkflowThresholds } from './workflow-thresholds';
import { EditorBloc } from './workflow-editor.bloc';
import { relativeTime } from './format';
import { cap, WORDS } from '../core/words';

/** A workflow's config as JSON: edit, save as a new revision, and compare with earlier ones. */
@Component({
  selector: 'app-workflow-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [EditorBloc],
  imports: [RouterLink, WorkflowThresholds, WorkflowSource, ConfigEditor],
  template: `
    <a routerLink="/settings/workflows" class="back muted">← {{ cap(words.workflows) }}</a>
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
        @if (sandbox.visible() && current() && !readsSource()) {
          <button
            class="btn ghost"
            [disabled]="!!parseError()"
            title="Try this config, with your edits, on a sample file. Nothing is saved."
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
          [text]="text()"
          (textChange)="edit($event)"
          [ready]="!!current()"
          [status]="dirty() ? 'Edited' : 'Saved'"
          (save)="save()"
        >
          @if (current() && !parseError() && categoryNames().length) {
            <div class="attrs">
              <span class="muted label">Categories</span>
              @for (name of categoryNames(); track name) {
                <span class="attr mono" [title]="name">{{ name }}</span>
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
              <button class="btn ghost small" (click)="closeDiff()">Close</button>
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
        @if (readsSource() && me.canChangeWorkflows()) {
          <app-workflow-source [workflowId]="workflowId()" />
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
      font-size: var(--fs-sm);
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
      font-size: var(--fs-xs);
    }
    .attrs .label {
      margin-right: 4px;
    }
    .attr {
      padding: 2px 10px;
      border: 1px solid var(--line);
      border-radius: var(--r-pill);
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
      font-weight: var(--fw-medium);
    }
    .who {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .when {
      font-size: var(--fs-xs);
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
export class WorkflowEditor implements OnChanges {
  protected readonly words = inject(WORDS);
  protected readonly cap = cap;
  readonly workflowId = input.required<string>();

  private readonly bloc = inject(EditorBloc);
  protected readonly sandbox = inject(SandboxService);
  protected readonly me = inject(Me);
  /** The saved config reads an API or a database. The sandbox only runs files, so it is not offered then. */
  protected readonly readsSource = computed(
    () => !!(this.current()?.config as { source?: unknown } | undefined)?.source,
  );

  protected readonly ago = relativeTime;
  protected readonly current = computed(() => this.bloc.state().current);
  protected readonly text = computed(() => this.bloc.state().text);
  protected readonly saving = computed(() => this.bloc.state().saving);
  protected readonly message = computed(() => this.bloc.state().message);
  protected readonly compareTo = computed(() => this.bloc.state().compareTo);
  protected readonly dirty = this.bloc.dirty;
  protected readonly parseError = this.bloc.parseError;
  protected readonly revisions = this.bloc.revisions;
  protected readonly diff = this.bloc.diff;
  /** The category names this config counts, live from the editor text, so edits show at once. */
  protected readonly categoryNames = computed(() =>
    this.parseError() ? [] : categoryNames(JSON.parse(this.text() || '{}')),
  );

  constructor() {
    void this.sandbox.check();
  }

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', workflowId: this.workflowId() });
  }

  protected edit(text: string): void {
    this.bloc.add({ type: 'textEdited', text });
  }

  protected revert(): void {
    this.bloc.add({ type: 'reverted' });
  }

  protected test(): void {
    this.bloc.add({ type: 'testPressed' });
  }

  protected compare(r: Revision): void {
    this.bloc.add({ type: 'compareToggled', revision: r.revision });
  }

  protected closeDiff(): void {
    this.bloc.add({ type: 'compareToggled', revision: this.compareTo() });
  }

  protected save(): void {
    this.bloc.add({ type: 'savePressed' });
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
