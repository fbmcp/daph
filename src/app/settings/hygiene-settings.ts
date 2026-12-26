// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { HygieneSettingsBloc, HygieneTab } from './hygiene-settings.bloc';
import type { HygieneSettings as HygieneConfig } from '../data/models/hygiene';

/** Settings > Data hygiene (`/settings/hygiene`): PII/secret scrubbing & per-workflow retention policies. */
@Component({
  selector: 'app-hygiene-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [HygieneSettingsBloc],
  template: `
    <section class="page">
      <header class="head">
        <div>
          <h1>Data hygiene</h1>
          <p class="muted">
            Scrub sensitive PII and secrets before storage, and tune per-workflow retention windows.
          </p>
        </div>
        <div class="seg" role="tablist">
          @for (t of tabs; track t.id) {
            <button
              type="button"
              role="tab"
              [class.on]="bloc.state().tab === t.id"
              [attr.aria-selected]="bloc.state().tab === t.id"
              (click)="bloc.add({ type: 'tabSet', tab: t.id })"
            >
              {{ t.label }}
            </button>
          }
        </div>
      </header>

      @if (bloc.state().error; as err) {
        <div class="error-box">{{ err }}</div>
      }
      @if (bloc.state().notice; as msg) {
        <div class="notice">{{ msg }}</div>
      }

      @switch (bloc.state().tab) {
        @case ('scrubbing') {
          @if (bloc.hygiene(); as h) {
            <div class="panel card">
              <div class="row-head">
                <label class="check">
                  <input
                    type="checkbox"
                    [checked]="h.enabled"
                    [disabled]="!bloc.isAdmin()"
                    (change)="toggleEnabled(h, $any($event.target).checked)"
                  />
                  <strong>Enable ingest-time PII &amp; secret scrubbing</strong>
                </label>
                <select
                  class="input"
                  aria-label="Redaction mode"
                  [disabled]="!bloc.isAdmin()"
                  (change)="setMode(h, $any($event.target).value)"
                >
                  <option value="mask" [selected]="h.mode === 'mask'">
                    Mask ([REDACTED:kind])
                  </option>
                  <option value="hash" [selected]="h.mode === 'hash'">
                    Deterministic hash ([HASH:xxxxxxxx])
                  </option>
                </select>
              </div>

              <h3>Built-in detectors</h3>
              <div class="detectors">
                @for (d of h.builtInDetectors; track d) {
                  <label class="check">
                    <input
                      type="checkbox"
                      [checked]="!!h.detectors[d]"
                      [disabled]="!bloc.isAdmin()"
                      (change)="toggleDetector(h, d, $any($event.target).checked)"
                    />
                    <span class="mono">{{ d }}</span>
                  </label>
                }
              </div>

              <h3>Custom regex rules</h3>
              @if (h.customRules.length) {
                <ul class="list">
                  @for (r of h.customRules; track r.id) {
                    <li>
                      <div>
                        <strong>{{ r.name }}</strong>
                        <span class="mono muted"> /{{ r.pattern }}/ </span>
                        @if (r.replacement) {
                          <span class="mono">→ {{ r.replacement }}</span>
                        }
                      </div>
                      @if (bloc.isAdmin()) {
                        <button
                          type="button"
                          class="btn ghost small"
                          (click)="removeRule(h, r.id)"
                        >
                          Remove
                        </button>
                      }
                    </li>
                  }
                </ul>
              } @else {
                <p class="muted">No custom regex rules configured.</p>
              }

              @if (bloc.isAdmin()) {
                <form
                  class="form-row"
                  (submit)="
                    $event.preventDefault();
                    addRule(h, rName.value, rPat.value, rRep.value);
                    rName.value = '';
                    rPat.value = '';
                    rRep.value = ''
                  "
                >
                  <input #rName class="input" type="text" placeholder="Rule name" required />
                  <input
                    #rPat
                    class="input mono"
                    type="text"
                    placeholder="Regex pattern"
                    required
                  />
                  <input
                    #rRep
                    class="input mono"
                    type="text"
                    placeholder="Replacement (optional)"
                  />
                  <button type="submit" class="btn primary small" [disabled]="bloc.state().saving">
                    Add rule
                  </button>
                </form>
              }

              <h3>Test redaction</h3>
              <form
                class="test-box"
                (submit)="$event.preventDefault(); runTest(h, sampleEl.value)"
              >
                <textarea
                  #sampleEl
                  class="input mono"
                  rows="3"
                  placeholder="Paste sample log lines (e.g. card=4532-0151-1283-0366 key=AKIAIOSFODNN7EXAMPLE)…"
                ></textarea>
                <button type="submit" class="btn small" [disabled]="bloc.state().saving">
                  Test redaction
                </button>
              </form>
              @if (bloc.state().testResult; as tr) {
                <div class="test-out">
                  <div class="muted">
                    {{ tr.matchCount }} match{{ tr.matchCount === 1 ? '' : 'es' }} scrubbed
                  </div>
                  <pre class="mono">{{ tr.redacted }}</pre>
                </div>
              }
            </div>
          }
        }

        @case ('retention') {
          @if (bloc.retention(); as ret) {
            <div class="panel card">
              <h2>Global defaults</h2>
              <div class="defaults mono">
                <span>Hot rows: {{ ret.defaults.reportRowsDays || 'forever' }}d</span>
                <span>Warm summaries: {{ ret.defaults.summariesDays || 'forever' }}d</span>
                <span>Run results: {{ ret.defaults.runResultsDays || 'forever' }}d</span>
              </div>

              <h3>Per-workflow overrides</h3>
              @if (ret.overrides.length) {
                <ul class="list">
                  @for (o of ret.overrides; track o.workflowId) {
                    <li>
                      <div>
                        <strong class="mono">{{ o.workflowId }}</strong>
                        <span class="pill mono">rows: {{ o.hotRowsDays || 'default' }}d</span>
                        <span class="pill mono"
                          >summaries: {{ o.warmSummariesDays || 'default' }}d</span
                        >
                        <span class="pill mono">runs: {{ o.runResultsDays || 'default' }}d</span>
                      </div>
                      @if (bloc.isAdmin()) {
                        <button
                          type="button"
                          class="btn ghost small"
                          (click)="bloc.add({ type: 'retentionReset', workflowId: o.workflowId })"
                        >
                          Reset
                        </button>
                      }
                    </li>
                  }
                </ul>
              } @else {
                <p class="muted">All workflows use the global retention defaults.</p>
              }

              @if (bloc.isAdmin()) {
                <form
                  class="form-row"
                  (submit)="
                    $event.preventDefault();
                    saveOverride(wfSel.value, hotIn.value, warmIn.value, runIn.value)
                  "
                >
                  <select #wfSel class="input" aria-label="Workflow" required>
                    @for (id of bloc.workflowIds(); track id) {
                      <option [value]="id">{{ id }}</option>
                    }
                  </select>
                  <input
                    #hotIn
                    class="input"
                    type="number"
                    min="0"
                    max="3650"
                    value="30"
                    placeholder="Hot rows (days)"
                  />
                  <input
                    #warmIn
                    class="input"
                    type="number"
                    min="0"
                    max="3650"
                    value="90"
                    placeholder="Summaries (days)"
                  />
                  <input
                    #runIn
                    class="input"
                    type="number"
                    min="0"
                    max="3650"
                    value="30"
                    placeholder="Runs (days)"
                  />
                  <button type="submit" class="btn primary small" [disabled]="bloc.state().saving">
                    Save override
                  </button>
                </form>
              }
            </div>
          }
        }
      }
    </section>
  `,
  styles: `
    .page {
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
    }
    .head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: var(--sp-3);
      flex-wrap: wrap;
    }
    .card {
      padding: var(--sp-4);
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
    }
    .row-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: var(--sp-3);
      flex-wrap: wrap;
    }
    .detectors {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
      gap: var(--sp-2);
    }
    .check {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: var(--fs-sm);
    }
    .list {
      list-style: none;
      padding: 0;
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
    }
    .list li {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: var(--sp-2) 0;
      border-bottom: 1px solid var(--line);
    }
    .form-row {
      display: flex;
      gap: var(--sp-2);
      flex-wrap: wrap;
      align-items: center;
    }
    .test-box {
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
      align-items: flex-start;
    }
    .test-box textarea {
      width: 100%;
    }
    .test-out {
      padding: var(--sp-3);
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--bg-2);
      font-size: var(--fs-xs);
    }
    .test-out pre {
      margin: var(--sp-2) 0 0;
      white-space: pre-wrap;
    }
    .defaults {
      display: flex;
      gap: var(--sp-4);
      flex-wrap: wrap;
      font-size: var(--fs-sm);
    }
    .pill {
      display: inline-block;
      padding: 2px 8px;
      margin-left: 6px;
      border-radius: var(--r-pill);
      font-size: var(--fs-xs);
      border: 1px solid var(--line);
    }
    .notice {
      padding: var(--sp-2) var(--sp-3);
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      font-size: var(--fs-sm);
    }
  `,
})
export class HygieneSettings {
  protected readonly bloc = inject(HygieneSettingsBloc);
  protected readonly tabs: { id: HygieneTab; label: string }[] = [
    { id: 'scrubbing', label: 'PII & Secret Scrubbing' },
    { id: 'retention', label: 'Retention policies' },
  ];

  protected toggleEnabled(h: HygieneConfig, enabled: boolean): void {
    this.bloc.add({
      type: 'hygieneSaved',
      input: { enabled, mode: h.mode, detectors: { ...h.detectors }, customRules: h.customRules },
    });
  }

  protected setMode(h: HygieneConfig, mode: string): void {
    this.bloc.add({
      type: 'hygieneSaved',
      input: { enabled: h.enabled, mode, detectors: { ...h.detectors }, customRules: h.customRules },
    });
  }

  protected toggleDetector(h: HygieneConfig, name: string, on: boolean): void {
    this.bloc.add({
      type: 'hygieneSaved',
      input: {
        enabled: h.enabled,
        mode: h.mode,
        detectors: { ...h.detectors, [name]: on },
        customRules: h.customRules,
      },
    });
  }

  protected addRule(h: HygieneConfig, name: string, pattern: string, replacement: string): void {
    if (!name.trim() || !pattern.trim()) return;
    this.bloc.add({
      type: 'hygieneSaved',
      input: this.bloc.addCustomRule(h, name, pattern, replacement),
    });
  }

  protected removeRule(h: HygieneConfig, id: string): void {
    this.bloc.add({
      type: 'hygieneSaved',
      input: {
        enabled: h.enabled,
        mode: h.mode,
        detectors: { ...h.detectors },
        customRules: h.customRules.filter((r) => r.id !== id),
      },
    });
  }

  protected runTest(h: HygieneConfig, sample: string): void {
    if (!sample.trim()) return;
    this.bloc.add({
      type: 'redactionTested',
      sample,
      input: {
        enabled: true,
        mode: h.mode,
        detectors: { ...h.detectors },
        customRules: h.customRules,
      },
    });
  }

  protected saveOverride(wf: string, hot: string, warm: string, runs: string): void {
    if (!wf) return;
    this.bloc.add({
      type: 'retentionSaved',
      workflowId: wf,
      hotRowsDays: Math.max(0, Number(hot) || 0),
      warmSummariesDays: Math.max(0, Number(warm) || 0),
      runResultsDays: Math.max(0, Number(runs) || 0),
    });
  }
}
