// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, input, resource, signal } from '@angular/core';
import { Api } from '../api/generated/api';
import { listWorkflows, storeWorkflowThresholds } from '../api/generated/functions';
import { DEFAULT_THRESHOLDS, Thresholds, thresholdsOf } from '../overview/attention';

/** The fields of the form: what each threshold means, in the words of docs/features/overview.md. */
const FIELDS: { key: keyof Thresholds; label: string; hint: string; min: number }[] = [
  {
    key: 'eventsRatio',
    label: 'Events: times the usual day',
    hint: 'Flag a workflow at this many times its usual day.',
    min: 1,
  },
  {
    key: 'eventsMinExtra',
    label: 'Events: at least this many more',
    hint: 'And at least this many more events than usual.',
    min: 0,
  },
  {
    key: 'terminalRatio',
    label: 'Terminal: times its usual day',
    hint: 'Flag a terminal at this many times its own usual day.',
    min: 1,
  },
  {
    key: 'terminalMinExtra',
    label: 'Terminal: at least this many more',
    hint: 'And at least this many more events than usual.',
    min: 0,
  },
  {
    key: 'failRatio',
    label: 'Flows: times the usual failures',
    hint: 'Flag a rule when its failed share is this many times the usual.',
    min: 1,
  },
  {
    key: 'failMin',
    label: 'Flows: at least this many failures',
    hint: 'And at least this many failed or timed-out flows.',
    min: 0,
  },
  {
    key: 'slowRatio',
    label: 'Flows: times the usual p95',
    hint: 'Flag a rule when its p95 duration is this many times the usual.',
    min: 1,
  },
  {
    key: 'slowMin',
    label: 'Flows: at least this many timed flows',
    hint: 'And at least this many flows with a duration.',
    min: 0,
  },
];

/**
 * The anomaly thresholds of one workflow (the Overview's "needs attention"). Empty fields use the defaults, so only
 * what a workflow needs differently is stored.
 */
@Component({
  selector: 'app-workflow-thresholds',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="panel-head"><h2>Attention thresholds</h2></div>
    <form class="form" (submit)="$event.preventDefault(); save()">
      @for (f of fields; track f.key) {
        <label [title]="f.hint">
          <span class="muted">{{ f.label }}</span>
          <input
            class="mono"
            type="number"
            [min]="f.min"
            step="any"
            [placeholder]="defaults[f.key]"
            [value]="draft()[f.key] ?? ''"
            (input)="set(f.key, $any($event.target).value)"
          />
        </label>
      }
      @if (message(); as m) {
        <div [class]="m.kind === 'ok' ? 'muted' : 'error-box'">{{ m.text }}</div>
      }
      <div class="row">
        <button class="btn" type="submit" [disabled]="saving()">Save</button>
        <button class="btn ghost" type="button" [disabled]="saving()" (click)="reset()">
          Use defaults
        </button>
      </div>
    </form>
  `,
  styles: `
    .form {
      display: grid;
      gap: 10px;
      padding: 12px 16px;
    }
    label {
      display: grid;
      gap: 4px;
      font-size: 12px;
    }
    .row {
      display: flex;
      gap: 8px;
    }
  `,
})
export class WorkflowThresholds {
  readonly workflowId = input.required<string>();

  private readonly api = inject(Api);
  protected readonly fields = FIELDS;
  protected readonly defaults = DEFAULT_THRESHOLDS;
  protected readonly saving = signal(false);
  protected readonly message = signal<{ kind: 'ok' | 'error'; text: string } | null>(null);
  /** What the fields show: only the values this workflow overrides. */
  protected readonly draft = signal<Partial<Thresholds>>({});

  private readonly stored = resource({
    params: () => this.workflowId(),
    loader: async ({ params }) => {
      const page = await this.api.invoke(listWorkflows, { PageSize: 500 });
      const own = page.items.find((w) => w.id === params)?.thresholds ?? null;
      this.draft.set(overridesOf(own));
      return own;
    },
  });

  protected set(key: keyof Thresholds, raw: string): void {
    const next = { ...this.draft() };
    const n = Number(raw);
    if (raw.trim() === '' || !Number.isFinite(n)) delete next[key];
    else next[key] = n;
    this.draft.set(next);
  }

  protected reset(): void {
    this.draft.set({});
    void this.save();
  }

  protected async save(): Promise<void> {
    this.saving.set(true);
    this.message.set(null);
    try {
      await this.api.invoke(storeWorkflowThresholds, {
        workflowId: this.workflowId(),
        body: { thresholds: { ...this.draft() } },
      });
      this.message.set({ kind: 'ok', text: 'Saved. The Overview uses them from now on.' });
    } catch (e) {
      const status = e instanceof HttpErrorResponse ? e.status : 0;
      this.message.set({
        kind: 'error',
        text:
          status === 403
            ? 'Only operators can change thresholds.'
            : status === 400
              ? 'A value is out of range: ratios start at 1, counts at 0.'
              : 'The thresholds could not be saved.',
      });
    } finally {
      this.saving.set(false);
    }
  }
}

/** The values of `overrides` that differ from the defaults, as form values. */
function overridesOf(overrides: object | null): Partial<Thresholds> {
  const all = thresholdsOf(overrides);
  const keys = Object.keys(overrides ?? {}) as (keyof Thresholds)[];
  return Object.fromEntries(keys.filter((k) => k in all).map((k) => [k, all[k]]));
}
