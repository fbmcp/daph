// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Run, textItems } from './export-model';

type Item = { kind: 'p' | 'h'; runs: Run[] } | { kind: 'ul'; items: Run[][] };

/** A paragraph as it is exported: **bold**, lists and small headings, read the same way as the PDF and Word files. */
@Component({
  selector: 'app-report-text',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (i of items(); track $index) {
      @if (i.kind === 'ul') {
        <ul>
          @for (runs of i.items; track $index) {
            <li>
              @for (r of runs; track $index) {
                @if (r.bold) {
                  <strong>{{ r.text }}</strong>
                } @else {
                  <span>{{ r.text }}</span>
                }
              }
            </li>
          }
        </ul>
      } @else {
        <p [class.small-heading]="i.kind === 'h'">
          @for (r of i.runs; track $index) {
            @if (r.bold) {
              <strong>{{ r.text }}</strong>
            } @else {
              <span>{{ r.text }}</span>
            }
          }
        </p>
      }
    }
  `,
  styles: `
    :host {
      display: block;
      line-height: 1.55;
    }
    p,
    ul {
      margin: 0 0 8px;
    }
    ul {
      padding-left: 20px;
    }
    li + li {
      margin-top: 3px;
    }
    span,
    strong {
      white-space: pre-wrap;
    }
    .small-heading {
      font-weight: var(--fw-medium);
    }
  `,
})
export class ReportText {
  readonly text = input.required<string>();

  protected readonly items = computed<Item[]>(() =>
    textItems(this.text()).flatMap((i): Item[] => {
      if (i.kind === 'paragraph') return [{ kind: 'p', runs: i.runs }];
      if (i.kind === 'bullets') return [{ kind: 'ul', items: i.items }];
      return i.kind === 'heading' ? [{ kind: 'h', runs: [{ text: i.text }] }] : [];
    }),
  );
}
