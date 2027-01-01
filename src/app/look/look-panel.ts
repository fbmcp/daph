// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { A11yModule } from '@angular/cdk/a11y';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  OnChanges,
  signal,
} from '@angular/core';
import { PORTAL_CONFIG } from '../core/config';
import { buildQueryCurl } from '../core/headless-snippets';
import { QueryWorkbench } from '../graphs/query-workbench';
import { RowDrawer } from '../graphs/row-drawer';
import { RowsTable } from '../graphs/rows-table';
import { DrillBreadcrumbBar } from '../workspaces/shared/drill-breadcrumb-bar';
import type { WorkspaceDef } from '../workspaces/shared/workspace-resolver';
import { RuleEditor } from '../rules/rule-editor';
import { LookPanelBloc } from './look-panel.bloc';

/**
 * "Look closer": a large panel over the dashboard with the question behind a chart as a sentence to change, its answer,
 * and the records that make it up. The records always follow the question's own filters.
 */
@Component({
  selector: 'app-look-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [LookPanelBloc],
  imports: [A11yModule, DrillBreadcrumbBar, QueryWorkbench, RowsTable, RowDrawer],
  host: { '(document:keydown.escape)': 'escape()' },
  template: `
    @if (bloc.look(); as look) {
      <div class="backdrop fade-in" (click)="bloc.add({ type: 'closed' })"></div>
      <aside
        class="look fade-in"
        role="dialog"
        aria-modal="true"
        aria-label="Look closer"
        cdkTrapFocus
        cdkTrapFocusAutoCapture
      >
        <header class="head">
          <div>
            <span class="eyebrow">{{ workspace().title }}</span>
            <h2>Look closer</h2>
          </div>
          <div class="head-right">
            @if (bloc.dataOptions().length > 1) {
              <label class="data-pick">
                <span class="muted">Data</span>
                <select
                  class="input"
                  aria-label="Data"
                  (change)="bloc.add({ type: 'dataPicked', workflows: $any($event.target).value })"
                >
                  @for (o of bloc.dataOptions(); track o.id) {
                    <option [value]="o.id" [selected]="o.id === bloc.picked()">{{ o.name }}</option>
                  }
                </select>
              </label>
            }
            @if (config.publicApiUrl) {
              <button type="button" class="btn ghost small" (click)="copyApi()">
                {{ copied() ? 'Copied curl' : 'Copy API curl' }}
              </button>
            }
            <button
              type="button"
              class="btn ghost"
              aria-label="Close"
              (click)="bloc.add({ type: 'closed' })"
            >
              ✕
            </button>
          </div>
        </header>

        <div class="body">
          <app-drill-breadcrumb-bar
            [workspace]="workspace()"
            [showTime]="true"
            [workflowChips]="false"
            [showWhat]="false"
          />

          @if (bloc.starters().length) {
            <div class="starters" role="group" aria-label="Questions to start with">
              @for (s of bloc.starters(); track s.text) {
                <button
                  type="button"
                  class="suggest-chip"
                  (click)="bloc.add({ type: 'starterPicked', starter: s })"
                >
                  {{ s.text }}
                </button>
              }
            </div>
          }

          <app-query-workbench
            [workflow]="bloc.workflow()"
            [workflows]="look.workflows"
            [allWorkflows]="bloc.dtos()"
            [fromIso]="bloc.bounds().fromIso"
            [toIso]="bloc.bounds().toIso"
            [untimed]="bloc.untimed()"
            [dated]="bloc.dated()"
            [careful]="bloc.careful()"
            [sourceLabel]="workspace().sourceLabel"
            [initialMetric]="look.metric"
            [initialDim]="look.dim"
            [initialDim2]="look.dim2"
            [initialAgg]="look.agg"
            [initialFilters]="bloc.filterParam()"
            (stateChange)="bloc.add({ type: 'questionChanged', patch: $event })"
          />

          @if (bloc.canRule()) {
            <div class="to-rule">
              <button type="button" class="btn" (click)="bloc.add({ type: 'rulePressed' })">
                Turn into a rule
              </button>
              <span class="muted">Watch this value and show on the dashboard when it is off.</span>
            </div>
          }

          <section class="block" aria-label="Records behind it">
            <header class="block-head">
              <div>
                <h2>The records behind it</h2>
                <p class="muted sub">Only what the filters above let through.</p>
              </div>
              <input
                type="search"
                class="input"
                placeholder="Search the text…"
                aria-label="Search the text"
                [value]="bloc.search()"
                (input)="bloc.add({ type: 'searchTyped', text: $any($event.target).value })"
              />
            </header>
            @if (bloc.linked().length) {
              <p class="surface muted">
                The records cannot be listed while a filter is on another kind of data ({{
                  bloc.linked().join(', ')
                }}). Remove it to see them.
              </p>
            } @else {
              <app-rows-table
                [workflow]="bloc.rowWorkflows()"
                [from]="bloc.fromSec()"
                [to]="bloc.toSec()"
                [untimed]="bloc.untimed()"
                [sourceLabel]="workspace().sourceLabel"
                [filters]="bloc.filters()"
                [text]="bloc.search()"
                [selected]="bloc.row()"
                (open)="bloc.add({ type: 'rowOpened', row: $event })"
              />
            }
          </section>
        </div>

        @if (bloc.row(); as id) {
          <app-row-drawer
            [rowId]="id"
            [sourceLabel]="workspace().sourceLabel"
            (closed)="bloc.add({ type: 'rowClosed' })"
            (openRow)="bloc.add({ type: 'rowOpened', row: $event })"
          />
        }
      </aside>
    }
  `,
  styles: `
    .backdrop {
      position: fixed;
      inset: 0;
      z-index: 40;
      background: color-mix(in srgb, var(--bg) 40%, rgb(0 0 0 / 45%));
    }
    .look {
      position: fixed;
      inset: var(--sp-5);
      z-index: 41;
      display: flex;
      flex-direction: column;
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--bg);
      overflow: hidden;
    }
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-4);
      flex-wrap: wrap;
      padding: var(--sp-4) var(--sp-6);
      border-bottom: 1px solid var(--line);
    }
    .head h2 {
      margin-top: var(--sp-1);
      font-size: var(--fs-xl);
    }
    .head-right,
    .data-pick {
      display: flex;
      align-items: center;
      gap: var(--sp-2);
    }
    .body {
      display: flex;
      flex-direction: column;
      gap: var(--sp-6);
      padding: var(--sp-5) var(--sp-6) var(--sp-7);
      overflow: auto;
    }
    .to-rule {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--sp-3);
      font-size: var(--fs-sm);
    }
    .starters {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sp-2);
    }
    @media (max-width: 640px) {
      .look {
        inset: 0;
        border: 0;
        border-radius: 0;
      }
      .head,
      .body {
        padding-inline: var(--sp-4);
      }
    }
  `,
})
export class LookPanel implements OnChanges {
  protected readonly bloc = inject(LookPanelBloc);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly config = inject(PORTAL_CONFIG);

  private readonly editor = inject(RuleEditor);

  readonly workspace = input.required<WorkspaceDef>();
  protected readonly copied = signal(false);

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', workspace: this.workspace() });
  }

  protected async copyApi(): Promise<void> {
    const look = this.bloc.look();
    if (!look) return;
    const b = this.bloc.bounds();
    const cmd = buildQueryCurl(this.config.publicApiUrl, {
      workflows: look.workflows,
      from: b.fromIso,
      to: b.toIso,
    });
    try {
      await navigator.clipboard?.writeText(cmd);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      this.copied.set(false);
    }
  }

  /** Escape closes what is on top: an open record or the pin's box first, the panel itself after. */
  protected escape(): void {
    if (!this.bloc.look() || this.editor.task()) return;
    if (this.host.nativeElement.querySelector('.look [role="dialog"]')) return;
    this.bloc.add({ type: 'closed' });
  }
}
