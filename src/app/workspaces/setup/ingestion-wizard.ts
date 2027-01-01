// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, input, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { DashboardPreset } from '../../core/dataset';
import { UploadDialog } from '../../upload/upload-dialog';
import { PRESET_META } from '../shared/workspace-resolver';
import { IngestionWizardBloc, STEPS, WizardField, WizardList } from './ingestion-wizard.bloc';
import { SlotMapper } from './slot-mapper';
import { cap, WORDS } from '../../core/words';

/**
 * 5-step Guided Ingestion Setup Wizard (`/administration/workflows/new`):
 * Presets the dedicated dashboard configuration (`dataset.dashboard`) before data is ingested.
 */
@Component({
  selector: 'app-ingestion-wizard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [IngestionWizardBloc],
  imports: [RouterLink, SlotMapper, UploadDialog],
  template: `
    <a routerLink="/administration/workflows" class="back muted">← {{ cap(words.workflows) }}</a>
    <header class="head">
      <div>
        <h2>{{ words.addSource }}</h2>
        <p class="muted sub">
          Say what the data is about first, so that it opens in the right dashboard.
        </p>
      </div>
    </header>

    <ol class="stepper" aria-label="Setup steps">
      @for (label of steps; track label; let idx = $index) {
        <li [class.active]="step() === idx" [class.done]="step() > idx">
          <button type="button" (click)="goTo(idx)" [disabled]="!canReach(idx)">
            <span class="num mono">{{ idx + 1 }}</span>
            <span>{{ label }}</span>
          </button>
        </li>
      }
    </ol>

    <section class="panel body">
      @switch (step()) {
        @case (0) {
          <h3>1. Choose dedicated dashboard type</h3>
          <p class="muted">
            Each preset provides a domain-native layout, KPIs, and multi-dimensional drill-down.
          </p>
          <div class="preset-grid">
            @for (meta of presetList; track meta.preset) {
              <button
                type="button"
                class="preset-card"
                [class.selected]="preset() === meta.preset"
                (click)="pickPreset(meta.preset)"
              >
                <span class="badge">
                  <span class="dot" [style.background]="'var(' + meta.badgeToken + ')'"></span>
                  {{ meta.label }}
                </span>
                <p class="muted tagline">{{ meta.tagline }}</p>
                <span class="faint example">{{ presetExample(meta.preset) }}</span>
              </button>
            }
          </div>
        }

        @case (1) {
          <h3>2. Name and role</h3>
          <div class="form-grid">
            <label class="field">
              <span class="label"
                >{{ cap(words.workspace) }} name
                <span class="faint">(title &amp; group)</span></span
              >
              <input
                type="text"
                class="input"
                placeholder="e.g. Monitoring, Subjects, Entities, Series, Transactions"
                [value]="workspaceTitle()"
                (input)="change('workspaceTitle', $any($event.target).value)"
              />
            </label>
            <label class="field">
              <span class="label"
                >{{ cap(words.workflow) }} id <span class="faint">(lowercase, hyphens)</span></span
              >
              <input
                type="text"
                class="input mono"
                placeholder="e.g. hotel-pnl-monthly"
                [value]="workflowId()"
                (input)="change('workflowId', $any($event.target).value)"
              />
            </label>
            <label class="field">
              <span class="label">Its role there</span>
              <select class="input" [value]="role()" (change)="pickRole($any($event.target).value)">
                @for (r of roles(); track r.id) {
                  <option [value]="r.id">{{ r.label }} — {{ r.hint }}</option>
                }
              </select>
            </label>
            <label class="field">
              <span class="label">Description</span>
              <input
                type="text"
                class="input"
                placeholder="Short description shown in Settings"
                [value]="description()"
                (input)="change('description', $any($event.target).value)"
              />
            </label>
            <label class="field">
              <span class="label">Rows read again</span>
              <select
                class="input"
                [value]="dedupe() ? 'true' : 'false'"
                (change)="change('dedupe', $any($event.target).value)"
              >
                <option value="false">Keep every row (logs and events, each read once)</option>
                <option value="true">Store each row once (exports that repeat earlier rows)</option>
              </select>
            </label>
            @if (dedupe()) {
              <label class="field">
                <span class="label">Key fields (optional)</span>
                <input
                  type="text"
                  class="input"
                  placeholder="e.g. booking_id — a newer row with the same key replaces the old one"
                  [value]="key()"
                  (input)="change('key', $any($event.target).value)"
                />
              </label>
            }
            <label class="field">
              <span class="label">Source / entity label</span>
              <input
                type="text"
                class="input"
                placeholder="e.g. Terminal, Subject, Entity, Series, Region"
                [value]="sourceLabel()"
                (input)="change('sourceLabel', $any($event.target).value)"
              />
            </label>
            @if (preset() === 'hotels' || preset() === 'financial' || preset() === 'real-estate') {
              <label class="field">
                <span class="label">Currency / quote unit</span>
                <input
                  type="text"
                  class="input mono"
                  placeholder="EUR, GBP, USD, USDT"
                  [value]="currency()"
                  (input)="change('currency', $any($event.target).value)"
                />
              </label>
            }
            @if (preset() === 'schools' || preset() === 'hotels') {
              <label class="field">
                <span class="label"
                  >Link workflows on subject field <span class="faint">(optional)</span></span
                >
                <input
                  type="text"
                  class="input mono"
                  placeholder="e.g. subject_id, entity_id"
                  [value]="subjectField()"
                  (input)="change('subjectField', $any($event.target).value)"
                />
              </label>
            }
          </div>
        }

        @case (2) {
          <h3>3. Data source, format &amp; columns</h3>
          <p class="muted">
            Choose files/archives, a database (fbmq), or a web API (fbma), then paste the column or
            attribute names to auto-detect preset slots.
          </p>
          <div class="form-grid">
            <label class="field">
              <span class="label">Source type</span>
              <select
                class="input"
                [value]="sourceKind()"
                (change)="change('sourceKind', $any($event.target).value)"
              >
                <option value="files">Files &amp; archives (CSV / XLSX / XML / ZIP / CAB)</option>
                <option value="db">
                  Database (fbmq: Postgres / MySQL / SQL Server / SQLite / DuckDB)
                </option>
                <option value="api">Web API (fbma: JSON / NDJSON REST API)</option>
              </select>
            </label>
            @if (sourceKind() === 'files') {
              <label class="field">
                <span class="label">Input kind</span>
                <select
                  class="input"
                  [value]="extractKind()"
                  (change)="change('extractKind', $any($event.target).value)"
                >
                  <option value="file">Plain file (CSV / log / JSONL)</option>
                  <option value="xlsx">Excel workbook (.xlsx)</option>
                  <option value="cabWithCab">Nested CAB archive (.cab)</option>
                  <option value="zip">ZIP archive (.zip)</option>
                  <option value="cab">CAB archive (.cab)</option>
                </select>
              </label>
              <label class="field">
                <span class="label">Parser</span>
                <select
                  class="input"
                  [value]="parser()"
                  (change)="change('parser', $any($event.target).value)"
                >
                  <option value="csv">CSV / delimited table</option>
                  <option value="pattern">Pattern / XML log line</option>
                  <option value="jsonl">JSON Lines (JSONL)</option>
                  <option value="lines">Plain text lines</option>
                </select>
              </label>
              @if (parser() === 'pattern') {
                <label class="field">
                  <span class="label"
                    >Line pattern
                    <span class="faint">(required; use the column names below)</span></span
                  >
                  <input
                    type="text"
                    class="input mono"
                    placeholder="%{ts} [%{level}] %{module}: %{detail}"
                    [value]="linePattern()"
                    (input)="change('linePattern', $any($event.target).value)"
                  />
                </label>
              }
              @if (parser() !== 'jsonl') {
                <label class="field">
                  <span class="label">Decimal mark</span>
                  <select
                    class="input"
                    [value]="decimal()"
                    (change)="change('decimal', $any($event.target).value)"
                  >
                    <option value=".">Point (1,234.50)</option>
                    <option value=",">Comma (1.234,50)</option>
                  </select>
                </label>
              }
            } @else if (sourceKind() === 'db') {
              <label class="field">
                <span class="label">Database driver</span>
                <select
                  class="input"
                  [value]="dbDriver()"
                  (change)="change('dbDriver', $any($event.target).value)"
                >
                  <option value="postgres">PostgreSQL</option>
                  <option value="mysql">MySQL / MariaDB</option>
                  <option value="sqlserver">SQL Server</option>
                  <option value="sqlite">SQLite</option>
                  <option value="duckdb">DuckDB</option>
                </select>
              </label>
              <label class="field">
                <span class="label">Source name <span class="faint">(source.terminal)</span></span>
                <input
                  type="text"
                  class="input mono"
                  placeholder="e.g. pms-db"
                  [value]="sourceTerminal()"
                  (input)="change('sourceTerminal', $any($event.target).value)"
                />
              </label>
              <label class="field">
                <span class="label">Schedule interval (sec, optional)</span>
                <input
                  type="number"
                  class="input mono"
                  placeholder="e.g. 3600"
                  [value]="scheduleIntervalSec()"
                  (input)="change('scheduleIntervalSec', $any($event.target).value)"
                />
              </label>
              <label class="field">
                <span class="label"
                  >Connection string
                  <span class="faint">(use &#36;&#123;env:VAR&#125; for secrets)</span></span
                >
                <input
                  type="text"
                  class="input mono"
                  placeholder="host=db.local port=5432 dbname=pms user=reader password=\${env:PMS_DB_PW}"
                  [value]="dbConnection()"
                  (input)="change('dbConnection', $any($event.target).value)"
                />
              </label>
              <label class="field">
                <span class="label"
                  >Table <span class="faint">(or leave empty to use Query)</span></span
                >
                <input
                  type="text"
                  class="input mono"
                  placeholder="e.g. public.reservations"
                  [value]="dbTable()"
                  (input)="change('dbTable', $any($event.target).value)"
                />
              </label>
              <label class="field">
                <span class="label">Time column</span>
                <input
                  type="text"
                  class="input mono"
                  placeholder="e.g. arrival_date"
                  [value]="dbTimeColumn()"
                  (input)="change('dbTimeColumn', $any($event.target).value)"
                />
              </label>
              <label class="field">
                <span class="label">Cursor column <span class="faint">(optional)</span></span>
                <input
                  type="text"
                  class="input mono"
                  placeholder="e.g. id or updated_at"
                  [value]="dbCursorColumn()"
                  (input)="change('dbCursorColumn', $any($event.target).value)"
                />
              </label>
            } @else {
              <label class="field">
                <span class="label">API URL</span>
                <input
                  type="text"
                  class="input mono"
                  placeholder="https://api.pms.example/v1/reservations"
                  [value]="apiUrl()"
                  (input)="change('apiUrl', $any($event.target).value)"
                />
              </label>
              <label class="field">
                <span class="label">Source name <span class="faint">(source.terminal)</span></span>
                <input
                  type="text"
                  class="input mono"
                  placeholder="e.g. pms-api"
                  [value]="sourceTerminal()"
                  (input)="change('sourceTerminal', $any($event.target).value)"
                />
              </label>
              <label class="field">
                <span class="label"
                  >Bearer token env var <span class="faint">(optional)</span></span
                >
                <input
                  type="text"
                  class="input mono"
                  placeholder="e.g. PMS_API_TOKEN"
                  [value]="apiAuthEnv()"
                  (input)="change('apiAuthEnv', $any($event.target).value)"
                />
              </label>
              <label class="field">
                <span class="label">Records JSON pointer</span>
                <input
                  type="text"
                  class="input mono"
                  placeholder="/data"
                  [value]="apiRecords()"
                  (input)="change('apiRecords', $any($event.target).value)"
                />
              </label>
              <label class="field">
                <span class="label">Paging</span>
                <select
                  class="input"
                  [value]="apiPagingKind()"
                  (change)="change('apiPagingKind', $any($event.target).value)"
                >
                  <option value="none">None</option>
                  <option value="nextToken">Next token</option>
                  <option value="pageNumber">Page number</option>
                  <option value="offset">Offset</option>
                  <option value="nextUrl">Next URL</option>
                  <option value="linkHeader">Link header</option>
                </select>
              </label>
              <label class="field">
                <span class="label">Time JSON pointer</span>
                <input
                  type="text"
                  class="input mono"
                  placeholder="e.g. /arrival_date"
                  [value]="apiTimeField()"
                  (input)="change('apiTimeField', $any($event.target).value)"
                />
              </label>
              <label class="field">
                <span class="label">Cursor / ID pointer <span class="faint">(optional)</span></span>
                <input
                  type="text"
                  class="input mono"
                  placeholder="e.g. /updated_at"
                  [value]="apiCursorField()"
                  (input)="change('apiCursorField', $any($event.target).value)"
                />
              </label>
              <label class="field">
                <span class="label">Schedule interval (sec, optional)</span>
                <input
                  type="number"
                  class="input mono"
                  placeholder="e.g. 900"
                  [value]="scheduleIntervalSec()"
                  (input)="change('scheduleIntervalSec', $any($event.target).value)"
                />
              </label>
            }
          </div>
          @if (sourceKind() === 'db') {
            <label class="field" style="margin-top: 12px">
              <span class="label"
                >SQL SELECT query <span class="faint">(optional; overrides Table)</span></span
              >
              <textarea
                class="input mono"
                rows="2"
                placeholder="SELECT booking_id, property_id, arrival_date, room_revenue FROM reservations"
                [value]="dbQuery()"
                (input)="change('dbQuery', $any($event.target).value)"
              ></textarea>
            </label>
          }
          <label class="field" style="margin-top: 12px">
            <span class="label"
              >Columns / attributes
              <span class="faint">(comma-separated or paste CSV header)</span></span
            >
            <textarea
              class="input mono"
              rows="3"
              placeholder="entity_id, month, capacity, sold, utilisation, unit_price, total_revenue, gross_profit, ebitda, net_income"
              [value]="columnsRaw()"
              (input)="onColumnsInput($any($event.target).value)"
            ></textarea>
          </label>
          @if (columns().length) {
            <div class="col-flags">
              <div>
                <span class="label">Numeric measures</span>
                <div class="chips">
                  @for (c of columns(); track c) {
                    <label class="pill-check">
                      <input
                        type="checkbox"
                        [checked]="measureColumns().includes(c)"
                        (change)="toggleList('measureColumns', c)"
                      />
                      <span class="mono">{{ c }}</span>
                    </label>
                  }
                </div>
              </div>
              @if (preset() === 'schools' || preset() === 'real-estate' || preset() === 'hotels') {
                <div>
                  <span class="label"
                    >Personal / PII fields
                    <span class="faint">(masked server-side for viewers)</span></span
                  >
                  <div class="chips">
                    @for (c of columns(); track c) {
                      <label class="pill-check">
                        <input
                          type="checkbox"
                          [checked]="personalColumns().includes(c)"
                          (change)="toggleList('personalColumns', c)"
                        />
                        <span class="mono">{{ c }}</span>
                      </label>
                    }
                  </div>
                </div>
              }
            </div>
          }
        }

        @case (3) {
          <div class="slot-head">
            <div>
              <h3>4. Map columns to {{ presetMeta().label }} dashboard slots</h3>
              <p class="muted">
                These bindings tell the dedicated dashboard which fields power KPIs, charts, and
                drill-down facets.
              </p>
            </div>
            @if (columns().length) {
              <button type="button" class="btn small" (click)="autoMapSlots()">
                Auto-match columns
              </button>
            }
          </div>
          <app-slot-mapper
            [preset]="preset()"
            [columns]="columns()"
            [slots]="slots()"
            (slotsChange)="setSlots($event)"
          />
        }

        @case (4) {
          <h3>5. Review preset configuration & save</h3>
          @if (saveError(); as err) {
            <div class="error-box" style="margin-bottom: 12px">{{ err }}</div>
          }
          @if (saved()) {
            <div class="ok-box">
              <p>
                <strong>Saved!</strong> <span class="mono">{{ workflowId() }}</span> is preset for
                the <strong>{{ presetMeta().label }}</strong> dashboard in {{ words.workspace }}
                <strong>{{ workspaceTitle() }}</strong>.
              </p>
              <div class="ok-actions">
                @if (uploadStatus.value()?.available) {
                  <button type="button" class="btn primary" (click)="uploadDlg.open(workflowId())">
                    Upload data now
                  </button>
                }
                <a class="btn" [routerLink]="['/w', workspaceSlug()]">Open the dashboard ›</a>
                <a class="btn ghost" [routerLink]="['/administration/workflows', workflowId()]">
                  Edit full JSON
                </a>
              </div>
            </div>
          }
          <pre class="preview mono">{{ previewJson() }}</pre>
        }
      }

      <footer class="foot">
        <button type="button" class="btn ghost" [disabled]="step() === 0" (click)="back()">
          Back
        </button>
        @if (step() < steps.length - 1) {
          <button
            type="button"
            class="btn primary"
            [disabled]="!canAdvanceFrom(step())"
            (click)="nextStep()"
          >
            Continue ›
          </button>
        } @else if (!saved()) {
          <button type="button" class="btn primary" [disabled]="saving()" (click)="save()">
            {{ saving() ? 'Saving…' : 'Save' }}
          </button>
        }
      </footer>
    </section>

    <app-upload-dialog
      #uploadDlg
      [workflows]="allWorkflows.value() ?? []"
      [initialWorkflow]="workflowId()"
      [status]="uploadStatus.value() ?? null"
      (completed)="uploadCompleted()"
    />
  `,
  styles: `
    .back {
      display: inline-block;
      margin-bottom: 8px;
      text-decoration: none;
      font-size: var(--fs-sm);
    }
    .head {
      margin-bottom: 16px;
    }
    .sub {
      margin: 4px 0 0;
    }
    .stepper {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      list-style: none;
      margin: 0 0 16px;
      padding: 0;
    }
    .stepper button {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 6px 11px;
      border: 1px solid var(--line);
      border-radius: var(--r-pill);
      background: var(--surface);
      color: var(--fg-2);
      font-size: var(--fs-sm);
      cursor: pointer;
    }
    .stepper li.active button {
      border-color: var(--accent);
      background: var(--accent);
      color: var(--accent-fg);
      font-weight: var(--fw-medium);
    }
    .stepper li.done button {
      color: var(--fg);
      border-color: var(--line-strong);
    }
    .num {
      font-size: var(--fs-2xs);
      opacity: 0.8;
    }
    .body {
      padding: 20px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .preset-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
      gap: 12px;
    }
    .preset-card {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 8px;
      padding: 16px;
      border: 1.5px solid var(--line);
      border-radius: var(--r-md);
      background: var(--bg);
      text-align: left;
      cursor: pointer;
    }
    .preset-card:hover {
      border-color: var(--line-strong);
      background: var(--hover);
    }
    .preset-card.selected {
      border-color: var(--accent);
      box-shadow: 0 0 0 1px var(--accent);
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: var(--fs-xs);
      font-weight: var(--fw-strong);
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
    }
    .tagline {
      margin: 0;
      font-size: var(--fs-sm);
      line-height: 1.45;
    }
    .example {
      font-size: var(--fs-xs);
      margin-top: auto;
    }
    .form-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: 12px;
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .label {
      font-size: var(--fs-xs);
      font-weight: var(--fw-medium);
      color: var(--fg-2);
    }
    .col-flags {
      display: flex;
      flex-direction: column;
      gap: 12px;
      margin-top: 8px;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 6px;
    }
    .pill-check {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 3px 8px;
      border: 1px solid var(--line);
      border-radius: var(--r-pill);
      background: var(--bg);
      font-size: var(--fs-xs);
      cursor: pointer;
    }
    .slot-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .preview {
      margin: 0;
      padding: 14px;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--bg);
      max-height: 360px;
      overflow: auto;
      font-size: var(--fs-xs);
      line-height: 1.45;
    }
    .ok-box {
      padding: 14px 16px;
      border: 1px solid var(--ok);
      border-radius: var(--r-md);
      background: color-mix(in srgb, var(--ok) 8%, transparent);
    }
    .ok-box p {
      margin: 0 0 10px;
    }
    .ok-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .foot {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-top: 14px;
      border-top: 1px solid var(--line);
    }
  `,
})
export class IngestionWizard implements OnInit {
  protected readonly words = inject(WORDS);
  protected readonly cap = cap;
  private readonly bloc = inject(IngestionWizardBloc);

  /** Optional `?preset=...` query parameter pre-selecting Step 1. */
  readonly initialPreset = input<string | undefined>(undefined, { alias: 'preset' });

  protected readonly steps = STEPS;
  protected readonly presetList = Object.values(PRESET_META);

  protected readonly step = computed(() => this.bloc.state().step);
  protected readonly preset = computed(() => this.bloc.state().preset);
  protected readonly workspaceTitle = computed(() => this.bloc.state().workspaceTitle);
  protected readonly workflowId = computed(() => this.bloc.state().workflowId);
  protected readonly description = computed(() => this.bloc.state().description);
  protected readonly role = computed(() => this.bloc.state().role);
  protected readonly shape = computed(() => this.bloc.state().shape);
  protected readonly dedupe = computed(() => this.bloc.state().dedupe);
  protected readonly key = computed(() => this.bloc.state().key);
  protected readonly severity = computed(() => this.bloc.state().severity);
  protected readonly currency = computed(() => this.bloc.state().currency);
  protected readonly sourceLabel = computed(() => this.bloc.state().sourceLabel);
  protected readonly subjectField = computed(() => this.bloc.state().subjectField);
  protected readonly sourceKind = computed(() => this.bloc.state().sourceKind);
  protected readonly sourceTerminal = computed(() => this.bloc.state().sourceTerminal);
  protected readonly scheduleIntervalSec = computed(() => this.bloc.state().scheduleIntervalSec);
  protected readonly dbDriver = computed(() => this.bloc.state().dbDriver);
  protected readonly dbConnection = computed(() => this.bloc.state().dbConnection);
  protected readonly dbTable = computed(() => this.bloc.state().dbTable);
  protected readonly dbQuery = computed(() => this.bloc.state().dbQuery);
  protected readonly dbTimeColumn = computed(() => this.bloc.state().dbTimeColumn);
  protected readonly dbCursorColumn = computed(() => this.bloc.state().dbCursorColumn);
  protected readonly apiUrl = computed(() => this.bloc.state().apiUrl);
  protected readonly apiRecords = computed(() => this.bloc.state().apiRecords);
  protected readonly apiAuthEnv = computed(() => this.bloc.state().apiAuthEnv);
  protected readonly apiPagingKind = computed(() => this.bloc.state().apiPagingKind);
  protected readonly apiTimeField = computed(() => this.bloc.state().apiTimeField);
  protected readonly apiCursorField = computed(() => this.bloc.state().apiCursorField);
  protected readonly extractKind = computed(() => this.bloc.state().extractKind);
  protected readonly parser = computed(() => this.bloc.state().parser);
  protected readonly linePattern = computed(() => this.bloc.state().linePattern);
  protected readonly decimal = computed(() => this.bloc.state().decimal ?? '.');
  protected readonly columnsRaw = computed(() => this.bloc.state().columnsRaw);
  protected readonly columns = computed(() => this.bloc.state().columns);
  protected readonly measureColumns = computed(() => this.bloc.state().measureColumns);
  protected readonly personalColumns = computed(() => this.bloc.state().personalColumns);
  protected readonly slots = computed(() => this.bloc.state().slots);
  protected readonly saving = computed(() => this.bloc.state().saving);
  protected readonly saved = computed(() => this.bloc.state().saved);
  protected readonly saveError = computed(() => this.bloc.state().saveError);

  protected readonly uploadStatus = this.bloc.uploadStatus;
  protected readonly allWorkflows = this.bloc.allWorkflows;
  protected readonly roles = this.bloc.roles;
  protected readonly presetMeta = this.bloc.presetMeta;
  protected readonly workspaceSlug = this.bloc.workspaceSlug;
  protected readonly previewJson = this.bloc.previewJson;

  ngOnInit(): void {
    const preset = this.initialPreset();
    if (preset && preset in PRESET_META) this.pickPreset(preset as DashboardPreset);
  }

  protected pickPreset(preset: DashboardPreset): void {
    this.bloc.add({ type: 'presetPicked', preset });
  }

  protected pickRole(role: string): void {
    this.bloc.add({ type: 'rolePicked', role });
  }

  protected change(field: WizardField, value: string): void {
    this.bloc.add({ type: 'fieldChanged', field, value });
  }

  protected onColumnsInput(raw: string): void {
    this.bloc.add({ type: 'columnsTyped', raw });
  }

  protected autoMapSlots(): void {
    this.bloc.add({ type: 'autoMapPressed' });
  }

  protected toggleList(list: WizardList, column: string): void {
    this.bloc.add({ type: 'listToggled', list, column });
  }

  protected setSlots(slots: Record<string, string | string[]>): void {
    this.bloc.add({ type: 'slotsChanged', slots });
  }

  protected canReach(step: number): boolean {
    return this.bloc.canReach(step);
  }

  protected canAdvanceFrom(step: number): boolean {
    return this.bloc.canAdvanceFrom(step);
  }

  protected nextStep(): void {
    this.bloc.add({ type: 'nextPressed' });
  }

  protected back(): void {
    this.bloc.add({ type: 'backPressed' });
  }

  protected goTo(step: number): void {
    this.bloc.add({ type: 'stepPicked', step });
  }

  protected presetExample(p: DashboardPreset): string {
    switch (p) {
      case 'monitoring':
        return 'Example: timed log lines, faults, and crash events';
      case 'schools':
        return 'Example: subject records, scores, and dated incidents';
      case 'hotels':
        return 'Example: entity measurements and periodic exports';
      case 'financial':
        return 'Example: open/high/low/close/volume time series';
      case 'real-estate':
        return 'Example: dated transaction records with a price measure';
    }
  }

  protected save(): void {
    this.bloc.add({ type: 'savePressed' });
  }

  protected uploadCompleted(): void {
    this.bloc.add({ type: 'uploadCompleted' });
  }
}
