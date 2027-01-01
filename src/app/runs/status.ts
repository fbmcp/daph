// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { Run, WorkItem } from '../data/models/runs';

/** A work item's state as people say it: the work status, refined by the run's result. */
export function workState(w: WorkItem): {
  label: string;
  tone: 'run' | 'ok' | 'warn' | 'bad' | 'idle';
} {
  if (w.status === 'pending')
    return { label: w.cancelRequested ? 'Cancelling' : 'Waiting', tone: 'idle' };
  if (w.status === 'claimed')
    return { label: w.cancelRequested ? 'Cancelling' : 'Running', tone: 'run' };
  if (w.status === 'cancelled') return { label: 'Cancelled', tone: 'idle' };
  if (w.status === 'abandoned') return { label: 'Abandoned', tone: 'bad' };
  switch (w.resultStatus) {
    case 'succeeded':
      return { label: 'Succeeded', tone: 'ok' };
    case 'partiallySucceeded':
      return { label: 'Partly succeeded', tone: 'warn' };
    case 'cancelled':
      return { label: 'Cancelled', tone: 'idle' };
    case 'failed':
      return { label: 'Failed', tone: 'bad' };
    default:
      return { label: 'Finished', tone: 'ok' };
  }
}

/** An unfinished run that sent nothing for this long is not going on. The default of Administration › Detection, which fbmcp-c's `active=true` uses too. */
const RUN_SILENCE_MS = 10 * 60_000;

/** True while a run is ingesting: not finished, and heard from lately. */
export function runGoing(
  r: Pick<Run, 'finishedAt' | 'lastEventAt' | 'createdAt'>,
  now: number,
  silenceMs: number = RUN_SILENCE_MS,
): boolean {
  return !r.finishedAt && now - Date.parse(r.lastEventAt ?? r.createdAt) < silenceMs;
}

/** True while the work can still change: waiting or running. */
export function active(w: WorkItem): boolean {
  return w.status === 'pending' || w.status === 'claimed';
}

@Component({
  selector: 'app-state-pill',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="pill" [attr.data-tone]="tone()"
    ><span class="d"></span>{{ label() }}</span
  >`,
  styles: `
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 1px 9px 1px 7px;
      border: 1px solid var(--line-strong);
      border-radius: var(--r-pill);
      font-size: var(--fs-xs);
      white-space: nowrap;
    }
    .d {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--fg-3);
    }
    [data-tone='run'] .d {
      background: var(--s1);
      animation: pulse 1.6s var(--ease) infinite;
    }
    [data-tone='ok'] .d {
      background: var(--ok);
    }
    [data-tone='warn'] .d {
      background: var(--warn);
    }
    [data-tone='bad'] .d {
      background: var(--danger);
    }
    [data-tone='bad'] {
      color: var(--danger);
    }
    @keyframes pulse {
      50% {
        opacity: 0.3;
      }
    }
  `,
})
export class StatePill {
  readonly label = input.required<string>();
  readonly tone = input.required<ReturnType<typeof workState>['tone']>();
}

@Component({
  selector: 'app-work-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StatePill],
  template: `<app-state-pill [label]="state().label" [tone]="state().tone" />`,
})
export class WorkStatus {
  readonly work = input.required<WorkItem>();
  protected readonly state = computed(() => workState(this.work()));
}

/** "4 min 12 s", "38 s". */
export function duration(fromIso: string | null, toIso: string | null, now = Date.now()): string {
  if (!fromIso) return '—';
  const s = Math.max(
    0,
    Math.round(((toIso ? Date.parse(toIso) : now) - Date.parse(fromIso)) / 1000),
  );
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ${s % 60} s`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}
