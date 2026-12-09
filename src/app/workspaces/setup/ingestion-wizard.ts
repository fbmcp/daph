// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  resource,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../../api/generated/api';
import { storeWorkflowConfig } from '../../api/generated/functions';
import type { JsonObject } from '../../api/generated/models';
import { DataService } from '../../core/data';
import type { DashboardPreset, DashboardSeverity } from '../../core/dataset';
import { UploadDialog } from '../../ui/upload-dialog';
import { PRESET_META, slugifyWorkspace } from '../shared/workspace-resolver';
import {
  buildWorkflowConfig,
  inferSlotsFromColumns,
  IngestionDraft,
  PRESET_ROLES,
} from './preset-blueprints';
import { SlotMapper } from './slot-mapper';

const STEPS = ['Dashboard type', 'Workspace & role', 'Columns & sample', 'Preset slots', 'Save & ingest'];

/**
 * 5-step Guided Ingestion Setup Wizard (`/settings/workflows/new`):
 * Presets the dedicated dashboard configuration (`dataset.dashboard`) before data is ingested.
 */
@Component({
  selector: 'app-ingestion-wizard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, SlotMapper, UploadDialog],
  template: `
    <a routerLink="/settings/workflows" class="back muted">← Workflows</a>
    <header class="head">
      <div>
        <h2>Set up data ingestion</h2>
        <p class="muted sub">
          Choose the dedicated dashboard preset up front so ingested data opens immediately in a
          purpose-built multi-dimensional console.
        </p>
      </div>
    </header>

    <ol class="stepper" aria-label="Setup steps">
      @for (label of steps; track label; let idx = $index) {
        <li [class.active]="step() === idx" [class.done]="step() > idx">
          <button type="button" (click)="goTo(idx)" [disabled]="idx > step() && !canAdvanceFrom(step())">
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
          <h3>2. Workspace, workflow ID & role</h3>
          <div class="form-grid">
            <label class="field">
              <span class="label">Workspace name <span class="faint">(dataset.group)</span></span>
              <input
                type="text"
                class="input"
                placeholder="e.g. Hotel Management, ATM Always-On"
                [value]="workspaceTitle()"
                (input)="workspaceTitle.set($any($event.target).value)"
              />
            </label>
            <label class="field">
              <span class="label">Workflow ID <span class="faint">(lowercase, hyphens)</span></span>
              <input
                type="text"
                class="input mono"
                placeholder="e.g. hotel-pnl-monthly"
                [value]="workflowId()"
                (input)="workflowId.set($any($event.target).value)"
              />
            </label>
            <label class="field">
              <span class="label">Role inside workspace</span>
              <select
                class="input"
                [value]="role()"
                (change)="pickRole($any($event.target).value)"
              >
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
                (input)="description.set($any($event.target).value)"
              />
            </label>
            <label class="field">
              <span class="label">Ingestion mode</span>
              <select
                class="input"
                [value]="mode()"
                (change)="mode.set($any($event.target).value)"
              >
                <option value="append">Append (every run adds rows — logs/events)</option>
                <option value="snapshot">Snapshot (latest run replaces previous — tables/exports)</option>
              </select>
            </label>
            <label class="field">
              <span class="label">Source / entity label</span>
              <input
                type="text"
                class="input"
                placeholder="e.g. ATM, Property, School, Symbol"
                [value]="sourceLabel()"
                (input)="sourceLabel.set($any($event.target).value)"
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
                  (input)="currency.set($any($event.target).value)"
                />
              </label>
            }
            @if (preset() === 'schools' || preset() === 'hotels') {
              <label class="field">
                <span class="label">Link workflows on subject field <span class="faint">(optional)</span></span>
                <input
                  type="text"
                  class="input mono"
                  placeholder="e.g. student_id, property_id"
                  [value]="subjectField()"
                  (input)="subjectField.set($any($event.target).value)"
                />
              </label>
            }
          </div>
        }

        @case (2) {
          <h3>3. Input format & columns</h3>
          <p class="muted">
            Choose the archive/file format and paste a CSV header row (or comma-separated attribute
            names) to auto-detect preset slots.
          </p>
          <div class="form-grid">
            <label class="field">
              <span class="label">Input kind</span>
              <select
                class="input"
                [value]="extractKind()"
                (change)="extractKind.set($any($event.target).value)"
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
                (change)="parser.set($any($event.target).value)"
              >
                <option value="csv">CSV / delimited table</option>
                <option value="pattern">Pattern / XML log line</option>
                <option value="jsonl">JSON Lines (JSONL)</option>
                <option value="lines">Plain text lines</option>
              </select>
            </label>
          </div>
          <label class="field" style="margin-top: 12px">
            <span class="label">Columns / attributes <span class="faint">(comma-separated or paste CSV header)</span></span>
            <textarea
              class="input mono"
              rows="3"
              placeholder="property_id, month, rooms_available, rooms_sold, occupancy, adr, revpar, total_revenue, gop, ebitda, net_operating_income"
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
                        (change)="toggleList(measureColumns, c)"
                      />
                      <span class="mono">{{ c }}</span>
                    </label>
                  }
                </div>
              </div>
              @if (preset() === 'schools' || preset() === 'real-estate') {
                <div>
                  <span class="label">Personal / PII fields <span class="faint">(masked server-side for viewers)</span></span>
                  <div class="chips">
                    @for (c of columns(); track c) {
                      <label class="pill-check">
                        <input
                          type="checkbox"
                          [checked]="personalColumns().includes(c)"
                          (change)="toggleList(personalColumns, c)"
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
              <button type="button" class="btn small" (click)="autoMapSlots()">Auto-match columns</button>
            }
          </div>
          <app-slot-mapper
            [preset]="preset()"
            [columns]="columns()"
            [slots]="slots()"
            (slotsChange)="slots.set($event)"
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
                <strong>Saved!</strong> Workflow <span class="mono">{{ workflowId() }}</span> is
                preset for the <strong>{{ presetMeta().label }}</strong> dashboard in workspace
                <strong>{{ workspaceTitle() }}</strong>.
              </p>
              <div class="ok-actions">
                @if (uploadStatus.value()?.available) {
                  <button type="button" class="btn primary" (click)="uploadDlg.open(workflowId())">
                    Upload &amp; ingest data now
                  </button>
                }
                <a class="btn" [routerLink]="['/w', workspaceSlug()]">Open workspace dashboard ›</a>
                <a class="btn ghost" [routerLink]="['/settings/workflows', workflowId()]">
                  Edit full JSON
                </a>
              </div>
            </div>
          }
          <pre class="preview mono">{{ previewJson() }}</pre>
        }
      }

      <footer class="foot">
        <button type="button" class="btn ghost" [disabled]="step() === 0" (click)="step.set(step() - 1)">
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
            {{ saving() ? 'Saving…' : 'Save workflow preset' }}
          </button>
        }
      </footer>
    </section>

    <app-upload-dialog
      #uploadDlg
      [workflows]="allWorkflows.value() ?? []"
      [initialWorkflow]="workflowId()"
      [status]="uploadStatus.value() ?? null"
      (completed)="data.invalidate()"
    />
  `,
  styles: `
    .back {
      display: inline-block;
      margin-bottom: 8px;
      text-decoration: none;
      font-size: 13px;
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
      border-radius: 999px;
      background: var(--surface);
      color: var(--fg-2);
      font-size: 12.5px;
      cursor: pointer;
    }
    .stepper li.active button {
      border-color: var(--accent);
      background: var(--accent);
      color: var(--accent-fg);
      font-weight: 500;
    }
    .stepper li.done button {
      color: var(--fg);
      border-color: var(--line-strong);
    }
    .num {
      font-size: 11px;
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
      font-size: 12px;
      font-weight: 600;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
    }
    .tagline {
      margin: 0;
      font-size: 12.5px;
      line-height: 1.45;
    }
    .example {
      font-size: 11.5px;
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
      font-size: 12px;
      font-weight: 500;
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
      border-radius: 999px;
      background: var(--bg);
      font-size: 11.5px;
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
      font-size: 12px;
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
export class IngestionWizard {
  private readonly api = inject(Api);
  protected readonly data = inject(DataService);

  /** Optional `?preset=...` query parameter pre-selecting Step 1. */
  readonly initialPreset = input<string | undefined>(undefined, { alias: 'preset' });

  protected readonly steps = STEPS;
  protected readonly presetList = Object.values(PRESET_META);

  protected readonly step = signal(0);
  protected readonly preset = signal<DashboardPreset>('monitoring');
  protected readonly workspaceTitle = signal('ATM Always-On');
  protected readonly workflowId = signal('atm-errors');
  protected readonly description = signal('');
  protected readonly role = signal('errors');
  protected readonly shape = signal<'events' | 'records' | 'measurements'>('events');
  protected readonly mode = signal<'append' | 'snapshot'>('append');
  protected readonly severity = signal<DashboardSeverity | undefined>('high');
  protected readonly currency = signal('EUR');
  protected readonly sourceLabel = signal('ATM');
  protected readonly subjectField = signal('');
  protected readonly extractKind = signal<'file' | 'xlsx' | 'zip' | 'cab' | 'cabWithCab'>('file');
  protected readonly parser = signal<'csv' | 'pattern' | 'jsonl' | 'lines'>('csv');
  protected readonly columnsRaw = signal('');
  protected readonly columns = signal<string[]>([]);
  protected readonly measureColumns = signal<string[]>([]);
  protected readonly personalColumns = signal<string[]>([]);
  protected readonly slots = signal<Record<string, string | string[]>>({});

  protected readonly saving = signal(false);
  protected readonly saved = signal(false);
  protected readonly saveError = signal<string | null>(null);

  protected readonly uploadStatus = resource({ loader: () => this.data.portalUploadStatus() });
  protected readonly allWorkflows = resource({
    params: () => ({ v: this.data.version() }),
    loader: () => this.data.workflows(),
  });

  protected readonly roles = computed(() => PRESET_ROLES[this.preset()]);
  protected readonly presetMeta = computed(() => PRESET_META[this.preset()]);
  protected readonly workspaceSlug = computed(() =>
    slugifyWorkspace(this.workspaceTitle() || this.workflowId()),
  );

  protected readonly draft = computed<IngestionDraft>(() => ({
    workflowId: this.workflowId(),
    description: this.description(),
    workspaceTitle: this.workspaceTitle(),
    preset: this.preset(),
    role: this.role(),
    shape: this.shape(),
    mode: this.mode(),
    severity: this.preset() === 'monitoring' ? this.severity() : undefined,
    currency:
      this.preset() === 'hotels' || this.preset() === 'financial' || this.preset() === 'real-estate'
        ? this.currency()
        : undefined,
    sourceLabel: this.sourceLabel(),
    subjectField: this.subjectField() || undefined,
    subjectLabel: this.sourceLabel() || undefined,
    extractKind: this.extractKind(),
    parser: this.parser(),
    columns: this.columns(),
    personalColumns: this.personalColumns(),
    measureColumns: this.measureColumns(),
    slots: this.slots(),
  }));

  protected readonly previewJson = computed(() =>
    JSON.stringify(buildWorkflowConfig(this.draft()), null, 2),
  );

  protected pickPreset(p: DashboardPreset): void {
    this.preset.set(p);
    const firstRole = PRESET_ROLES[p][0]!;
    this.role.set(firstRole.id);
    this.shape.set(firstRole.defaultShape);
    this.mode.set(firstRole.defaultMode);
    this.severity.set(firstRole.defaultSeverity);
    this.sourceLabel.set(PRESET_META[p].defaultEntityLabel);
    if (p === 'monitoring') {
      this.workspaceTitle.set('ATM Always-On');
      this.workflowId.set('always-on-errors');
      this.extractKind.set('cabWithCab');
      this.parser.set('pattern');
    } else if (p === 'schools') {
      this.workspaceTitle.set('School 2025/26');
      this.workflowId.set('school-students');
      this.subjectField.set('student_id');
      this.extractKind.set('xlsx');
      this.parser.set('csv');
    } else if (p === 'hotels') {
      this.workspaceTitle.set('Hotel Management');
      this.workflowId.set('hotel-pnl-monthly');
      this.subjectField.set('property_id');
      this.currency.set('EUR');
      this.extractKind.set('file');
      this.parser.set('csv');
    } else if (p === 'real-estate') {
      this.workspaceTitle.set('Real Estate');
      this.workflowId.set('real-estate-uk-ppd');
      this.currency.set('GBP');
      this.extractKind.set('file');
      this.parser.set('csv');
    } else {
      this.workspaceTitle.set('Finance');
      this.workflowId.set('financial-ohlcv');
      this.currency.set('USDT');
      this.extractKind.set('file');
      this.parser.set('csv');
    }
  }

  protected pickRole(roleId: string): void {
    this.role.set(roleId);
    const r = this.roles().find((x) => x.id === roleId);
    if (r) {
      this.shape.set(r.defaultShape);
      this.mode.set(r.defaultMode);
      this.severity.set(r.defaultSeverity);
    }
  }

  protected onColumnsInput(raw: string): void {
    this.columnsRaw.set(raw);
    const cols = raw
      .split(/[,\n\t;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    this.columns.set(cols);
    this.slots.set(inferSlotsFromColumns(this.preset(), cols));
  }

  protected autoMapSlots(): void {
    this.slots.set(inferSlotsFromColumns(this.preset(), this.columns()));
  }

  protected toggleList(sig: ReturnType<typeof signal<string[]>>, col: string): void {
    sig.update((cur) => (cur.includes(col) ? cur.filter((x) => x !== col) : [...cur, col]));
  }

  protected canAdvanceFrom(s: number): boolean {
    if (s === 1) {
      return /^[a-z0-9][a-z0-9_-]{1,62}$/.test(this.workflowId().trim());
    }
    return true;
  }

  protected nextStep(): void {
    if (this.step() === 2 && !Object.keys(this.slots()).length && this.columns().length) {
      this.autoMapSlots();
    }
    this.step.update((n) => Math.min(this.steps.length - 1, n + 1));
  }

  protected goTo(idx: number): void {
    if (idx <= this.step() || this.canAdvanceFrom(this.step())) this.step.set(idx);
  }

  protected presetExample(p: DashboardPreset): string {
    switch (p) {
      case 'monitoring':
        return 'Example: ATM Always-On logs, XFS faults, UEH crashes';
      case 'schools':
        return 'Example: School students, grades, wellbeing & incidents';
      case 'hotels':
        return 'Example: Hotel USALI P&L, daily operations & bookings';
      case 'financial':
        return 'Example: Binance crypto klines & NASDAQ equities OHLCV';
      case 'real-estate':
        return 'Example: UK HM Land Registry Price Paid residential property sales';
    }
  }

  protected async save(): Promise<void> {
    this.saving.set(true);
    this.saveError.set(null);
    try {
      const config = buildWorkflowConfig(this.draft()) as unknown as JsonObject;
      await this.api.invoke(storeWorkflowConfig, {
        workflowId: this.workflowId().trim(),
        'If-None-Match': '*',
        body: { config },
      });
      this.saved.set(true);
      this.data.invalidate();
    } catch (e) {
      const msg =
        e instanceof HttpErrorResponse
          ? (e.error?.detail ?? e.error?.title ?? e.message)
          : String(e);
      this.saveError.set(msg || 'Could not save workflow configuration.');
    } finally {
      this.saving.set(false);
    }
  }
}
