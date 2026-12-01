// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input, output, resource } from '@angular/core';
import { RowDto } from '../api/generated/models';
import { DataService } from '../core/data';

/** One row in full, with the same event elsewhere and rows with similar text. The bottom of the drill-down. */
@Component({
  selector: 'app-row-drawer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'closed.emit()' },
  template: `
    <div class="backdrop" (click)="closed.emit()"></div>
    <aside class="drawer" role="dialog" aria-modal="true" aria-label="Row">
      <header>
        <h2>
          Row <span class="mono faint">#{{ rowId() }}</span>
        </h2>
        <button class="btn ghost icon" aria-label="Close" (click)="closed.emit()">
          <svg
            viewBox="0 0 24 24"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
          >
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </header>

      @if (row.error()) {
        <div class="error-box">This row could not be loaded.</div>
      } @else if (row.hasValue()) {
        @let r = row.value();
        <pre class="raw mono">{{ r.raw }}</pre>

        <dl class="facts">
          <dt>Time</dt>
          <dd class="mono">{{ r.ts ?? '—' }}</dd>
          <dt>Terminal</dt>
          <dd>
            @if (r.terminal) {
              <button class="link" (click)="showTerminal.emit(r.terminal); closed.emit()">
                {{ r.terminal }}
              </button>
            } @else {
              —
            }
          </dd>
          <dt>Workflow</dt>
          <dd>
            {{ r.workflow }} <span class="faint">rev {{ r.workflowRevision ?? '—' }}</span>
          </dd>
          <dt>Archive</dt>
          <dd class="mono wrap">{{ r.archive }}</dd>
          <dt>File</dt>
          <dd class="mono wrap">{{ r.file }}:{{ r.line }}</dd>
          <dt>Agent</dt>
          <dd>{{ r.instance }}</dd>
          <dt>Run</dt>
          <dd class="mono wrap">{{ r.runId }}</dd>
          <dt>Row hash</dt>
          <dd class="mono wrap">
            {{ r.rowHash.slice(0, 16) }}…
            @if (r.hashOk === false) {
              <span class="bad">mismatch</span>
            } @else if (r.hashOk) {
              <span class="good">verified</span>
            }
          </dd>
        </dl>

        <h3>Fields and attributes</h3>
        <dl class="facts">
          @for (a of entries(r); track a.source + a.name) {
            <dt class="mono">
              {{ a.name }}<span class="kind">{{ a.source === 'attrs' ? 'attr' : '' }}</span>
            </dt>
            <dd class="mono wrap">
              {{ a.value }}
              @if (a.numeric) {
                <button
                  class="chart-link"
                  (click)="chartField.emit({ name: a.name, source: a.source }); closed.emit()"
                  [title]="'Chart ' + a.name + ' over time'"
                >
                  Chart
                </button>
              }
            </dd>
          }
        </dl>

        <h3>Same event elsewhere</h3>
        @if (same.hasValue()) {
          @for (s of same.value().rows.slice(0, 8); track s.id) {
            <div class="mini">
              <span class="mono faint">{{ short(s) }}</span><span>{{ s.terminal }}</span
              ><span class="faint">{{ s.workflow }}</span>
            </div>
          } @empty {
            <p class="faint">Only here.</p>
          }
        } @else {
          <div class="skeleton" style="height: 60px"></div>
        }

        <h3>Similar text</h3>
        @if (similar.hasValue()) {
          @for (s of similar.value().rows.slice(0, 8); track s.id) {
            <div class="mini">
              <span class="mono faint">{{ short(s) }}</span><span>{{ s.terminal }}</span
              ><span class="mono msg">{{ s.raw }}</span>
            </div>
          } @empty {
            <p class="faint">Nothing similar.</p>
          }
        } @else {
          <div class="skeleton" style="height: 60px"></div>
        }
      } @else {
        <div class="skeleton" style="height: 80px"></div>
        <div class="skeleton" style="height: 220px; margin-top: 16px"></div>
      }
    </aside>
  `,
  styles: `
    .backdrop {
      position: fixed;
      inset: 0;
      z-index: 20;
      background: rgb(0 0 0 / 0.18);
      animation: fade var(--t-med) var(--ease);
    }
    .drawer {
      position: fixed;
      z-index: 21;
      top: 0;
      right: 0;
      bottom: 0;
      width: min(520px, 100vw);
      overflow: auto;
      padding: 20px 24px 40px;
      background: var(--surface);
      border-left: 1px solid var(--line);
      box-shadow: var(--shadow-pop);
      animation: slide var(--t-med) var(--ease);
    }
    @keyframes slide {
      from {
        transform: translateX(24px);
        opacity: 0;
      }
    }
    @keyframes fade {
      from {
        opacity: 0;
      }
    }
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 16px;
    }
    .icon {
      width: 32px;
      padding: 0;
      justify-content: center;
    }
    h3 {
      margin: 24px 0 8px;
      font-size: 12.5px;
      font-weight: 500;
      color: var(--fg-2);
    }
    .raw {
      margin: 0;
      padding: 12px 14px;
      white-space: pre-wrap;
      word-break: break-word;
      background: var(--bg);
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      line-height: 1.6;
    }
    .facts {
      display: grid;
      grid-template-columns: 110px minmax(0, 1fr);
      gap: 6px 12px;
      margin: 16px 0 0;
    }
    dt {
      color: var(--fg-2);
    }
    dd {
      margin: 0;
    }
    .wrap {
      word-break: break-all;
    }
    .link {
      border: 0;
      padding: 0;
      background: none;
      text-decoration: underline;
      text-underline-offset: 3px;
      cursor: pointer;
    }
    .good,
    .bad {
      margin-left: 6px;
      font-family: var(--ub-font);
      font-size: 11.5px;
    }
    .good {
      color: var(--ok);
    }
    .bad {
      color: var(--danger);
    }
    .kind {
      margin-left: 6px;
      font-family: var(--ub-font);
      font-size: 11px;
      color: var(--fg-3);
    }
    .chart-link {
      margin-left: 8px;
      padding: 1px 8px;
      border: 1px solid var(--line-strong);
      border-radius: 999px;
      background: transparent;
      font-family: var(--ub-font);
      font-size: 11.5px;
      cursor: pointer;
    }
    .chart-link:hover {
      background: var(--hover);
    }
    .mini {
      display: grid;
      grid-template-columns: 150px 80px minmax(0, 1fr);
      gap: 10px;
      padding: 6px 0;
      border-bottom: 1px solid var(--line);
      white-space: nowrap;
    }
    .mini > span {
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .msg {
      color: var(--fg-2);
    }
  `,
})
export class RowDrawer {
  readonly rowId = input.required<string>();
  readonly closed = output<void>();
  readonly showTerminal = output<string>();
  readonly chartField = output<{ name: string; source: 'fields' | 'attrs' }>();

  private readonly data = inject(DataService);
  protected readonly row = resource({
    params: () => this.rowId(),
    loader: ({ params }) => this.data.row(params),
  });
  protected readonly same = resource({
    params: () => this.rowId(),
    loader: ({ params }) => this.data.sameEvent(params),
  });
  protected readonly similar = resource({
    params: () => this.rowId(),
    loader: ({ params }) => this.data.similarText(params),
  });

  /** The workflow's fields first, then attributes not already shown as a field. */
  protected entries(r: RowDto): Entry[] {
    const fields = r.fields as Record<string, unknown>;
    const attrs = r.attrs as Record<string, unknown>;
    const out: Entry[] = Object.entries(fields).map(([name, v]) => entry(name, 'fields', v));
    for (const [name, v] of Object.entries(attrs)) {
      if (!(name in fields) || JSON.stringify(fields[name]) !== JSON.stringify(v)) {
        out.push(entry(name, 'attrs', v));
      }
    }
    return out;
  }

  protected short(r: RowDto): string {
    return r.ts ? r.ts.replace('T', ' ').slice(0, 19) : '—';
  }
}

/** Numbers, or text that is a number (parsed log attributes are text): what fbmcp-c can chart. */
const NUMERIC = /^\s*-?[0-9]+(\.[0-9]+)?([eE][-+]?[0-9]+)?\s*$/;

interface Entry {
  name: string;
  source: 'fields' | 'attrs';
  value: string;
  numeric: boolean;
}

function entry(name: string, source: Entry['source'], v: unknown): Entry {
  const value = typeof v === 'string' ? v : JSON.stringify(v);
  const numeric =
    (typeof v === 'number' || (typeof v === 'string' && NUMERIC.test(v))) &&
    /^[A-Za-z0-9_.-]{1,128}$/.test(name);
  return { name, source, value, numeric };
}
