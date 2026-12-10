// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { QueryWorkbench } from '../graphs/query-workbench';
import { RowDrawer } from '../graphs/row-drawer';
import { RowsTable } from '../graphs/rows-table';
import { DrillBreadcrumbBar } from './shared/drill-breadcrumb-bar';
import { DrillContext } from './shared/drill-context';
import { WorkspaceDef } from './shared/workspace-resolver';

/**
 * Ad-hoc multi-dimensional workbench scoped to the active workspace.
 * Combines 0D-2D slice-and-dice (`QueryWorkbench`) with the live filtered records table and row drawer.
 */
@Component({
  selector: 'app-workspace-workbench',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DrillBreadcrumbBar, QueryWorkbench, RowsTable, RowDrawer],
  template: `
    <app-drill-breadcrumb-bar [workspace]="workspace()" [showTime]="true" />
    <div class="wb-wrap">
      @if (workspace().workflows.length > 1) {
        <div class="wf-bar">
          <span class="faint label">Workflow</span>
          <select
            class="input small mono"
            aria-label="Workbench workflow"
            [value]="activeWorkflowId()"
            (change)="pickedWf.set($any($event.target).value)"
          >
            @for (w of workspace().workflows; track w.dto.id) {
              <option [value]="w.dto.id">
                {{ w.dto.id }} ({{ w.role }})
              </option>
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
          [sourceLabel]="workspace().entityLabel"
        />

        <section class="panel rows-panel">
          <div class="panel-head">
            <h2>Matching records · <span class="mono">{{ wf.dto.id }}</span></h2>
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
            [terminal]="drill.state().entity"
            [sourceLabel]="workspace().entityLabel"
            [attrs]="rowAttrs()"
            [text]="drill.state().q ?? ''"
            [selected]="drill.state().row"
            (open)="drill.openRow($event)"
          />
        </section>

        @if (drill.state().row; as rid) {
          <app-row-drawer
            [rowId]="rid"
            [sourceLabel]="workspace().entityLabel"
            (closed)="drill.closeRow()"
            (openRow)="drill.openRow($event)"
            (showTerminal)="drill.setEntity($event)"
          />
        }
      }
    </div>
  `,
  styles: `
    .wb-wrap {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .wf-bar {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .label {
      font-size: 12px;
    }
    .rows-panel {
      overflow: hidden;
    }
    .search {
      width: 240px;
    }
  `,
})
export class WorkspaceWorkbench {
  protected readonly drill = inject(DrillContext);
  readonly workspace = input.required<WorkspaceDef>();

  protected readonly pickedWf = signal<string | null>(null);
  protected readonly allDtos = computed(() => this.workspace().workflows.map((w) => w.dto));

  protected readonly activeWorkflowId = computed(() => {
    const picked = this.pickedWf();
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

  protected readonly rowAttrs = computed(() => {
    const map: Record<string, string> = {};
    for (const f of this.drill.state().filters) {
      if (f.op === 'eq' && f.value !== undefined && !f.field.startsWith('@')) {
        map[f.field] = f.value;
      } else if (f.op === 'in' && f.values?.length === 1 && !f.field.startsWith('@')) {
        map[f.field] = f.values[0]!;
      }
    }
    return Object.keys(map).length ? map : undefined;
  });
}
