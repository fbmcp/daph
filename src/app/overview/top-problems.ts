// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FilterState } from '../filters/filter-state';
import type { AttentionItem, AttentionKind } from './attention';

export interface TopProblem {
  id: string;
  signal: AttentionItem;
}

const KIND_LABELS: Record<AttentionKind, string> = {
  events: 'Volume',
  terminal: 'Source',
  failures: 'Failures',
  slow: 'Slow',
  run: 'Run',
  agent: 'Agent',
  export: 'Export',
  peer: 'Standout',
};

/**
 * Overview's ranked "Top problems" list: worst signals first across all workflows (at most 8),
 * each row opening Explore already scoped to the workflow and area.
 */
@Component({
  selector: 'app-top-problems',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    @if (items().length) {
      <section class="block" aria-label="Top problems">
        <div class="block-head">
          <h2>Top problems</h2>
          <span class="faint hint"
            >{{ workflowCount() }}
            {{ workflowCount() === 1 ? 'workflow' : 'workflows' }} · worst first</span
          >
        </div>
        <ul class="panel problems">
          @for (p of items(); track p.id + ':' + p.signal.text) {
            <li>
              <a
                [routerLink]="p.signal.link.path"
                [queryParams]="filters.link(p.signal.link.query ?? {})"
                [title]="p.signal.text + ' · ' + p.signal.why"
              >
                <span class="tag" [attr.data-kind]="p.signal.kind">{{
                  kindName(p.signal.kind)
                }}</span>
                <b class="mono name">{{ p.id }}</b>
                <span class="sig-text">{{ p.signal.short }}</span>
                <span class="open faint" aria-hidden="true">›</span>
              </a>
            </li>
          }
          @if (moreCount() > 0) {
            <li class="more-signals faint">{{ moreCount() }} more in Explore</li>
          }
        </ul>
      </section>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .block {
      margin-bottom: 28px;
    }
    .block-head {
      display: flex;
      align-items: baseline;
      gap: 10px;
      margin-bottom: 10px;
    }
    .block-head h2 {
      margin: 0;
      font-size: 15px;
      font-weight: 500;
    }
    .hint {
      font-size: 12.5px;
    }
    .problems {
      list-style: none;
      margin: 0;
      padding: 4px 0;
      overflow: hidden;
    }
    .problems a {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 7px 16px;
      font-size: 13px;
      color: var(--fg);
      text-decoration: none;
    }
    .problems a:hover {
      background: var(--hover);
    }
    .problems .name {
      flex: none;
      max-width: 180px;
      font-size: 13px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 500;
    }
    .sig-text {
      flex: 1;
      min-width: 0;
    }
    .more-signals {
      padding: 4px 16px 2px;
      font-size: 12px;
    }
    .tag {
      flex: none;
      min-width: 64px;
      padding: 1px 8px;
      border-radius: 999px;
      font-size: 11px;
      text-align: center;
      background: color-mix(in srgb, var(--danger) 10%, transparent);
      color: var(--danger);
    }
    .tag[data-kind='slow'] {
      background: color-mix(in srgb, var(--warn) 16%, transparent);
      color: var(--warn);
    }
    .tag[data-kind='terminal'] {
      background: color-mix(in srgb, var(--s2) 14%, transparent);
      color: var(--s2);
    }
    .tag[data-kind='export'],
    .tag[data-kind='peer'] {
      min-width: 0;
      background: color-mix(in srgb, var(--s1) 14%, transparent);
      color: var(--s1);
    }
  `,
})
export class TopProblems {
  protected readonly filters = inject(FilterState);

  readonly items = input.required<readonly TopProblem[]>();
  readonly workflowCount = input(0);
  readonly moreCount = input(0);

  protected kindName(k: AttentionKind): string {
    return KIND_LABELS[k] ?? k;
  }
}
