// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { QueryWorkbench } from '../graphs/query-workbench';
import { decodeQueryFilters } from '../graphs/query-model';
import { RowDrawer } from '../graphs/row-drawer';
import { RowsTable } from '../graphs/rows-table';
import { DrillBreadcrumbBar } from './shared/drill-breadcrumb-bar';
import { DrillContext } from './shared/drill-context';
import { WorkspaceDef } from './shared/workspace-resolver';
import { WorkspaceWorkbenchBloc } from './workspace-workbench.bloc';

/**
 * Ad-hoc multi-dimensional workbench scoped to the active workspace.
 * Combines 0D-2D slice-and-dice (`QueryWorkbench`) with the live filtered records table and row drawer.
 */
@Component({
  selector: 'app-workspace-workbench',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [WorkspaceWorkbenchBloc],
  imports: [DrillBreadcrumbBar, QueryWorkbench, RowsTable, RowDrawer],
  template: `
    <div class="scope">
      <app-drill-breadcrumb-bar [workspace]="workspace()" [showTime]="true" />
    </div>
    <div class="wb-wrap">
      @if (workspace().workflows.length > 1) {
        <div class="wf-bar">
          <span class="faint label">Workflow</span>
          <select
            class="input small mono"
            aria-label="Workbench workflow"
            [value]="activeWorkflowId()"
            (change)="pickWorkflow($any($event.target).value)"
          >
            @for (w of workspace().workflows; track w.dto.id) {
              <option [value]="w.dto.id">{{ w.dto.id }} ({{ w.role }})</option>
            }
          </select>
        </div>
      }

      @if (activeWorkflow(); as wf) {
        <app-query-workbench
          [workflow]="wf.dto.id"
          [allWorkflows]="allDtos()"
          [fromIso]="bounds().fromIso"
          [toIso]="bounds().toIso"
          [untimed]="bounds().range === 'all'"
          [terminal]="drill.state().entity"
          [sourceLabel]="workspace().sourceLabel"
          [initialMetric]="param('m')"
          [initialDim]="param('dim')"
          [initialDim2]="param('dim2')"
          [initialAgg]="param('agg')"
          [initialFilters]="param('flt')"
          (stateChange)="onStateChange($event)"
        />

        <section class="panel rows-panel">
          <div class="panel-head">
            <h2>
              Matching records · <span class="mono">{{ wf.dto.id }}</span>
            </h2>
            <input
              type="search"
              class="input small search"
              placeholder="Search raw text…"
              aria-label="Search raw text"
              [value]="drill.state().q ?? ''"
              (input)="drill.setSearch($any($event.target).value)"
            />
          </div>
          <app-rows-table
            [workflow]="wf.dto.id"
            [from]="fromSec()"
            [to]="toSec()"
            [untimed]="bounds().range === 'all'"
            [terminal]="terminal()"
            [sourceLabel]="workspace().sourceLabel"
            [attrs]="rowAttrs()"
            [text]="drill.state().q ?? ''"
            [selected]="drill.state().row"
            (open)="drill.openRow($event)"
          />
        </section>

        @if (drill.state().row; as rid) {
          <app-row-drawer
            [rowId]="rid"
            [sourceLabel]="workspace().sourceLabel"
            (closed)="drill.closeRow()"
            (openRow)="drill.openRow($event)"
            (showTerminal)="drill.setEntity($event)"
          />
        }
      }
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--sp-6);
    }
    .wb-wrap {
      display: flex;
      flex-direction: column;
      gap: var(--sp-6);
    }
    .wf-bar {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .label {
      font-size: var(--fs-xs);
    }
    .rows-panel {
      overflow: hidden;
    }
    .search {
      width: 260px;
      border-radius: var(--r-pill);
    }
  `,
})
export class WorkspaceWorkbench {
  protected readonly drill = inject(DrillContext);
  private readonly router = inject(Router);
  private readonly bloc = inject(WorkspaceWorkbenchBloc);
  readonly workspace = input.required<WorkspaceDef>();

  protected readonly allDtos = computed(() => this.workspace().workflows.map((w) => w.dto));

  protected readonly activeWorkflowId = computed(() => {
    const picked = this.bloc.pickedWorkflow();
    const list = this.workspace().workflows;
    if (picked && list.some((w) => w.dto.id === picked)) return picked;
    const fromDrill = this.drill.state().workflows[0];
    if (fromDrill && list.some((w) => w.dto.id === fromDrill)) return fromDrill;
    return list[0]?.dto.id ?? '';
  });

  protected readonly activeWorkflow = computed(
    () => this.workspace().workflows.find((w) => w.dto.id === this.activeWorkflowId()) ?? null,
  );

  protected readonly bounds = computed(() => this.drill.bounds(this.workspace().defaultRange));

  protected readonly fromSec = computed(() => {
    const iso = this.bounds().fromIso;
    return iso ? Math.floor(Date.parse(iso) / 1000) : 0;
  });

  protected readonly toSec = computed(() => {
    const iso = this.bounds().toIso;
    return iso ? Math.floor(Date.parse(iso) / 1000) : 0;
  });

  protected pickWorkflow(workflow: string): void {
    this.bloc.add({ type: 'workflowPicked', workflow });
  }

  /** A workbench parameter (`m`, `agg`, `dim`, `dim2`, `flt`) from the URL. */
  protected param(name: string): string | undefined {
    const value = this.drill.params()[name];
    return typeof value === 'string' && value.trim() ? value.trim() : undefined;
  }

  /** Keeps the workbench's metric, dimensions and filters in the URL, so Back and links restore the view. */
  protected onStateChange(patch: Record<string, string | null>): void {
    void this.router.navigate([], { queryParams: patch, queryParamsHandling: 'merge' });
  }

  /** The workbench's filters, decoded from the URL. */
  private readonly workbenchFilters = computed(() => decodeQueryFilters(this.param('flt')));

  /** A source filter in the workbench narrows the records too. */
  protected readonly terminal = computed(() => {
    const source = this.workbenchFilters().find(
      (f) => f.field === '@source' && f.op === 'eq' && f.value,
    );
    return source?.value ?? this.drill.state().entity;
  });

  protected readonly rowAttrs = computed(() => {
    const map: Record<string, string> = {};
    for (const f of this.drill.state().filters) {
      if (f.op === 'eq' && f.value !== undefined && !f.field.startsWith('@')) {
        map[f.field] = f.value;
      } else if (f.op === 'in' && f.values?.length === 1 && !f.field.startsWith('@')) {
        map[f.field] = f.values[0]!;
      }
    }
    for (const f of this.workbenchFilters()) {
      if (f.field.startsWith('@')) continue;
      if (f.op === 'eq' && f.value) {
        map[f.field] = f.value;
      } else if (f.op === 'in' && f.values?.length === 1) {
        map[f.field] = f.values[0]!;
      }
    }
    return Object.keys(map).length ? map : undefined;
  });
}
