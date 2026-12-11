// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, input, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { DashboardPreset } from '../../core/dataset';
import { UploadDialog } from '../../upload/upload-dialog';
import { PRESET_META } from '../shared/workspace-resolver';
import { IngestionWizardBloc, STEPS, WizardField, WizardList } from './ingestion-wizard.bloc';
import { SlotMapper } from './slot-mapper';

/**
 * 5-step Guided Ingestion Setup Wizard (`/settings/workflows/new`):
 * Presets the dedicated dashboard configuration (`dataset.dashboard`) before data is ingested.
 */
@Component({
  selector: 'app-ingestion-wizard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [IngestionWizardBloc],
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
          <button
            type="button"
            (click)="goTo(idx)"
            [disabled]="idx > step() && !canAdvanceFrom(step())"
          >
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
                placeholder="e.g. Monitoring, Subjects, Entities, Series, Transactions"
                [value]="workspaceTitle()"
                (input)="change('workspaceTitle', $any($event.target).value)"
              />
            </label>
            <label class="field">
              <span class="label">Workflow ID <span class="faint">(lowercase, hyphens)</span></span>
              <input
                type="text"
                class="input mono"
                placeholder="e.g. hotel-pnl-monthly"
                [value]="workflowId()"
                (input)="change('workflowId', $any($event.target).value)"
              />
            </label>
            <label class="field">
              <span class="label">Role inside workspace</span>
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
              <span class="label">Ingestion mode</span>
              <select
                class="input"
                [value]="mode()"
                (change)="change('mode', $any($event.target).value)"
              >
                <option value="append">Append (every run adds rows — logs/events)</option>
                <option value="snapshot">
                  Snapshot (latest run replaces previous — tables/exports)
                </option>
              </select>
            </label>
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
          </div>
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
              @if (preset() === 'schools' || preset() === 'real-estate') {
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
  protected readonly mode = computed(() => this.bloc.state().mode);
  protected readonly severity = computed(() => this.bloc.state().severity);
  protected readonly currency = computed(() => this.bloc.state().currency);
  protected readonly sourceLabel = computed(() => this.bloc.state().sourceLabel);
  protected readonly subjectField = computed(() => this.bloc.state().subjectField);
  protected readonly extractKind = computed(() => this.bloc.state().extractKind);
  protected readonly parser = computed(() => this.bloc.state().parser);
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
        return 'Example: entity measurements and periodic snapshots';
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
