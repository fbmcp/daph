// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { relativeTime } from '../settings/format';
import { PRESET_META } from '../workspaces/shared/workspace-resolver';
import { ReportsPageBloc } from './reports-page.bloc';

/** The reports: the user's own, those others share with everyone, and templates to start one. */
@Component({
  selector: 'app-reports-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ReportsPageBloc],
  imports: [RouterLink],
  template: `
    <div class="head">
      <div>
        <h2>Reports</h2>
        <p class="muted">
          Headings, text, charts and figures, written by you or drafted by the assistant, exported
          as PDF or Word.
        </p>
      </div>
      <button
        class="btn primary"
        [disabled]="bloc.state().creating"
        (click)="bloc.add({ type: 'blankPicked' })"
      >
        + New report
      </button>
    </div>

    @if (bloc.state().error; as e) {
      <div class="error-box">{{ e }}</div>
    }

    <section class="section">
      <h3>Start from a template</h3>
      <div class="templates">
        @for (t of bloc.templates(); track t.id) {
          <button
            class="template panel"
            [disabled]="bloc.state().creating"
            (click)="bloc.add({ type: 'templatePicked', template: t })"
          >
            <span class="eyebrow">{{ vertical(t.preset) }}</span>
            <strong>{{ t.title }}</strong>
            <span class="muted">{{ t.description }}</span>
            <span class="faint">{{ t.sections.length }} sections</span>
          </button>
        }
      </div>
    </section>

    <section class="section">
      <h3>Your reports</h3>
      @if (bloc.list.error()) {
        <div class="error-box">The reports could not be loaded.</div>
      } @else if (!bloc.list.hasValue()) {
        <div class="skeleton" style="height: 120px"></div>
      } @else if (bloc.mine().length === 0) {
        <p class="faint">
          No reports yet. Start one from a template, or from an answer in the assistant ("Add to
          report").
        </p>
      } @else {
        <ul class="list panel">
          @for (r of bloc.mine(); track r.id) {
            <li>
              <a [routerLink]="['/reports', r.id]">
                <strong>{{ r.title }}</strong>
                <span class="faint"
                  >{{ r.status === 'final' ? 'Final' : 'Draft' }} · {{ r.blocks }} blocks ·
                  {{ r.visibility === 'everyone' ? 'Everyone can read it · ' : '' }}changed
                  {{ ago(r.updatedAt) }}</span
                >
              </a>
              <button
                class="icon tiny"
                aria-label="Delete the report"
                title="Delete"
                (click)="remove(r.id, r.title)"
              >
                ×
              </button>
            </li>
          }
        </ul>
      }
    </section>

    @if (bloc.shared().length) {
      <section class="section">
        <h3>Shared with everyone</h3>
        <ul class="list panel">
          @for (r of bloc.shared(); track r.id) {
            <li>
              <a [routerLink]="['/reports', r.id]">
                <strong>{{ r.title }}</strong>
                <span class="faint"
                  >By {{ r.ownerName }} · {{ r.status === 'final' ? 'Final' : 'Draft' }} · changed
                  {{ ago(r.updatedAt) }}</span
                >
              </a>
            </li>
          }
        </ul>
      </section>
    }
  `,
  styles: `
    :host {
      display: block;
      max-width: 1100px;
      margin: 0 auto;
      padding: var(--sp-5);
    }
    .head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
    }
    h2 {
      margin: 0 0 4px;
    }
    .section {
      margin-top: 28px;
    }
    h3 {
      font-size: var(--fs-md, 15px);
      margin: 0 0 10px;
    }
    .templates {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
      gap: 12px;
    }
    .template {
      display: flex;
      flex-direction: column;
      gap: 4px;
      text-align: left;
      padding: 14px 16px;
      font: inherit;
      color: inherit;
      cursor: pointer;
    }
    .template:hover {
      border-color: var(--line-strong);
    }
    .template .muted {
      font-size: var(--fs-sm);
    }
    .template .faint {
      font-size: var(--fs-2xs);
      margin-top: auto;
    }
    .list {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .list li {
      display: flex;
      align-items: center;
      gap: 8px;
      padding-right: 10px;
    }
    .list li + li {
      border-top: 1px solid var(--line);
    }
    .list a {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 12px 16px;
      text-decoration: none;
      color: inherit;
    }
    .list a .faint {
      font-size: var(--fs-sm);
    }
  `,
})
export class ReportsPage {
  protected readonly bloc = inject(ReportsPageBloc);

  protected vertical(preset: string | null): string {
    return preset ? (PRESET_META[preset as keyof typeof PRESET_META]?.label ?? preset) : 'Any data';
  }

  protected ago(iso: string): string {
    return relativeTime(iso);
  }

  protected remove(id: string, title: string): void {
    if (confirm(`Delete "${title}"? This cannot be undone.`))
      this.bloc.add({ type: 'deleted', id });
  }
}
