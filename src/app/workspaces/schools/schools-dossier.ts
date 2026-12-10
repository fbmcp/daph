// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
  resource,
} from '@angular/core';
import { Api } from '../../api/generated/api';
import { searchRows } from '../../api/generated/functions';
import type { RowDto } from '../../api/generated/models';
import { WorkspaceDef } from '../shared/workspace-resolver';

/**
 * Slide-over 360° Entity Dossier for the Subjects dashboard (e.g. one subject across directory, scores, wellbeing & incidents).
 * Respects server-side PII masking (`•••`) and lets operators inspect every linked record in one drawer.
 */
@Component({
  selector: 'app-schools-dossier',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'closed.emit()' },
  template: `
    <div class="backdrop" (click)="closed.emit()"></div>
    <aside class="drawer fade-in" role="dialog" aria-label="Entity 360 dossier">
      <header class="d-head">
        <div>
          <span class="faint mono">{{ workspace().entityLabel }} 360° Dossier</span>
          <h2 class="mono">{{ entityId() }}</h2>
        </div>
        <button type="button" class="btn ghost icon" aria-label="Close dossier" (click)="closed.emit()">
          ✕
        </button>
      </header>

      <div class="d-body">
        @if (sections.isLoading()) {
          <div class="skeleton" style="height: 220px"></div>
        } @else {
          @for (sec of sections.value() ?? []; track sec.workflowId) {
            <section class="sec">
              <div class="sec-head">
                <h3>{{ sec.title }}</h3>
                <span class="faint mono">{{ sec.rows.length }} {{ sec.rows.length === 1 ? 'record' : 'records' }}</span>
              </div>
              @if (sec.rows.length) {
                @if (sec.role === 'directory' || sec.role === 'survey') {
                  @for (row of sec.rows.slice(0, 2); track row.id) {
                    <dl class="kv">
                      @for (entry of attrEntries(row); track entry.key) {
                        <dt class="faint">
                          {{ entry.key }}
                          @if (entry.masked) {
                            <span class="pii-tag">PII</span>
                          }
                        </dt>
                        <dd class="mono">{{ entry.val }}</dd>
                      }
                    </dl>
                  }
                } @else {
                  <ul class="mini-list">
                    @for (row of sec.rows.slice(0, 20); track row.id) {
                      <li>
                        <button type="button" class="mini-row" (click)="openRow.emit('' + row.id)">
                          <span class="mono main-txt">{{ summarize(row) }}</span>
                          <span class="faint mono">{{ row.ts ? row.ts.slice(0, 10) : '' }}</span>
                        </button>
                      </li>
                    }
                  </ul>
                }
              } @else {
                <p class="muted empty">No {{ sec.title.toLowerCase() }} records for this {{ workspace().entityLabel.toLowerCase() }}.</p>
              }
            </section>
          }
        }
      </div>
    </aside>
  `,
  styles: `
    .backdrop {
      position: fixed;
      inset: 0;
      background: rgb(0 0 0 / 0.35);
      z-index: 40;
    }
    .drawer {
      position: fixed;
      top: 0;
      right: 0;
      bottom: 0;
      width: min(560px, 96vw);
      background: var(--surface);
      border-left: 1px solid var(--line-strong);
      box-shadow: var(--shadow-pop);
      z-index: 41;
      display: flex;
      flex-direction: column;
    }
    .d-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      padding: 16px 20px;
      border-bottom: 1px solid var(--line);
    }
    .d-head h2 {
      margin-top: 2px;
      font-size: 18px;
    }
    .d-body {
      flex: 1;
      overflow-y: auto;
      padding: 16px 20px;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .sec {
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      padding: 12px 14px;
      background: var(--bg);
    }
    .sec-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 10px;
    }
    .sec-head h3 {
      font-size: 13px;
      font-weight: 600;
    }
    .kv {
      display: grid;
      grid-template-columns: minmax(120px, 160px) 1fr;
      gap: 6px 12px;
      margin: 0;
      font-size: 12px;
    }
    .kv dt {
      display: flex;
      align-items: center;
      gap: 5px;
    }
    .kv dd {
      margin: 0;
      word-break: break-word;
    }
    .pii-tag {
      font-size: 9.5px;
      padding: 0 4px;
      border-radius: 4px;
      border: 1px solid var(--warn);
      color: var(--warn);
    }
    .mini-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .mini-row {
      width: 100%;
      display: flex;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 8px;
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      background: var(--surface);
      text-align: left;
      cursor: pointer;
      font-size: 12px;
    }
    .mini-row:hover {
      background: var(--hover);
    }
    .main-txt {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
    }
    .empty {
      margin: 4px 0 0;
      font-size: 12px;
    }
  `,
})
export class SchoolsDossier {
  private readonly api = inject(Api);

  readonly workspace = input.required<WorkspaceDef>();
  readonly subjectField = input.required<string>();
  readonly entityId = input.required<string>();
  readonly closed = output<void>();
  readonly openRow = output<string>();

  protected readonly sections = resource({
    params: () => ({
      id: this.entityId(),
      field: this.subjectField(),
      wfs: this.workspace().workflows,
    }),
    loader: async ({ params }) => {
      const attrs = JSON.stringify({ [params.field]: params.id });
      const results = await Promise.all(
        params.wfs.map(async (w) => {
          try {
            const page = await this.api.invoke(searchRows, {
              Workflow: w.dto.id,
              Attrs: attrs,
              PageSize: 50,
            });
            return {
              workflowId: w.dto.id,
              role: w.role,
              title: w.dto.description?.split(':')[0] ?? w.dto.id,
              rows: page.items ?? [],
            };
          } catch {
            return {
              workflowId: w.dto.id,
              role: w.role,
              title: w.dto.id,
              rows: [] as RowDto[],
            };
          }
        }),
      );
      return results;
    },
  });

  protected attrEntries(row: RowDto): { key: string; val: string; masked: boolean }[] {
    const maskedSet = new Set(row.masked ?? []);
    const attrs = (row.attrs ?? {}) as Record<string, unknown>;
    return Object.entries(attrs).map(([key, v]) => ({
      key,
      val: v === null || v === undefined ? '—' : String(v),
      masked: maskedSet.has(key),
    }));
  }

  protected summarize(row: RowDto): string {
    const a = (row.attrs ?? {}) as Record<string, unknown>;
    if (a['subject'] && a['period'] && a['score'] !== undefined) {
      return `${a['subject']} · ${a['period']} — Score ${a['score']}`;
    }
    if (a['category'] && a['severity']) {
      return `[${a['severity']}] ${a['category']}${a['location'] ? ' · ' + a['location'] : ''}`;
    }
    return Object.entries(a)
      .slice(0, 4)
      .map(([k, v]) => `${k}=${v}`)
      .join(' · ');
  }
}
