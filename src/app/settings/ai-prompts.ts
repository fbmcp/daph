// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Me } from '../core/me';
import type { AssistantPreset } from '../data/models/assistant';
import {
  AiPromptsBloc,
  ASSISTANT_PRESETS,
  MAX_INSTRUCTIONS,
  MAX_STARTERS,
} from './ai-prompts.bloc';

const LABELS: Record<AssistantPreset, string> = {
  monitoring: 'Monitoring',
  schools: 'Schools',
  hotels: 'Hotels',
  financial: 'Financial',
  'real-estate': 'Real estate',
  general: 'Custom boards',
};

/**
 * What the assistant knows about each kind of dashboard. The shipped rules come from fbmcp-assist and cannot be
 * changed; the installation adds its own notes (words, targets, how the year runs) and starter questions.
 */
@Component({
  selector: 'app-ai-prompts-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [AiPromptsBloc],
  imports: [DatePipe],
  template: `
    <div class="intro">
      <h2>AI prompts</h2>
      <p class="muted">
        What the assistant is told in each kind of dashboard. Your notes are added below the shipped
        rules; they can add words, targets and habits, but never switch a rule off.
      </p>
    </div>

    <nav class="seg tabs" role="tablist" aria-label="Dashboard kind">
      @for (p of presets; track p) {
        <button
          type="button"
          role="tab"
          [attr.aria-selected]="state().picked === p"
          [class.on]="state().picked === p"
          (click)="bloc.add({ type: 'picked', preset: p })"
        >
          {{ label(p) }}
        </button>
      }
    </nav>

    @if (state().loading) {
      <div class="skeleton" style="height: 320px"></div>
    } @else if (state().loadError; as e) {
      <div class="error-box">{{ e }}</div>
    } @else {
      @if (bloc.assistant(); as a) {
        <section class="panel pad">
          <div class="mcp-head">
            <h3>Dedicated MCP server ({{ label(state().picked) }})</h3>
            <span class="pill" [class.ok]="a.mcpConnected" [class.off]="!a.mcpConnected">
              {{ a.mcpConnected ? 'Connected' : 'Not connected' }}
            </span>
            @if (a.crudEnabled) {
              <span class="pill ok">CRUD enabled</span>
            }
            <span class="pill">
              {{ a.canWrite ? 'Confirmed writes' : 'Read-only' }}
            </span>
          </div>
          @if (a.mcpEndpoint) {
            <p class="faint">
              Endpoint: <code>{{ a.mcpEndpoint }}</code>
            </p>
          }
          @if (a.tools.length) {
            <details class="tools-disclosure">
              <summary>
                {{ a.tools.length }} exposed MCP tools ({{
                  bloc.analyticsTools().length
                }}
                analytics, {{ bloc.crudTools().length }} CRUD)
              </summary>
              <ul class="tool-list">
                @for (t of a.tools; track t.name) {
                  <li>
                    <code>{{ t.name }}</code>
                    <span class="pill">{{ t.source }}</span>
                    @if (!t.readOnly) {
                      <span class="pill">write</span>
                    }
                    <span class="faint">{{ t.description }}</span>
                  </li>
                }
              </ul>
            </details>
          } @else {
            <p class="faint">No tools reported for this vertical MCP server.</p>
          }
        </section>
      }

      <section class="panel pad">
        <h3>Shipped rules for {{ label(state().picked) }}</h3>
        <p class="faint">From fbmcp-assist. They change with new versions, not here.</p>
        <pre class="module">{{ bloc.vertical()?.module ?? 'No shipped rules.' }}</pre>
      </section>

      <form
        class="panel pad form"
        (submit)="$event.preventDefault(); bloc.add({ type: 'saveClicked' })"
      >
        <label class="field">
          <span class="label">Your notes</span>
          <textarea
            class="input notes"
            rows="8"
            [maxLength]="max"
            [readOnly]="!bloc.canEdit()"
            [value]="state().instructions"
            placeholder="For example: Our financial year starts in April. Call guests 'members'. A good occupancy is above 80%."
            (input)="bloc.add({ type: 'edited', instructions: text($event) })"
          ></textarea>
          <span class="faint">{{ state().instructions.length }} / {{ max }} characters</span>
        </label>

        <div class="field">
          <label class="check">
            <input
              type="checkbox"
              [checked]="state().ownStarters"
              [disabled]="!bloc.canEdit()"
              (change)="bloc.add({ type: 'edited', ownStarters: checked($event) })"
            />
            Use our own starter questions
          </label>
          <textarea
            class="input"
            rows="4"
            [readOnly]="!bloc.canEdit() || !state().ownStarters"
            [value]="state().starters"
            (input)="bloc.add({ type: 'edited', starters: text($event) })"
          ></textarea>
          <span class="faint">
            One per line, at most {{ maxStarters }}. Shown in an empty chat in these dashboards.
          </span>
          @if (bloc.startersError(); as e) {
            <span class="bad">{{ e }}</span>
          }
        </div>

        @if (state().error; as e) {
          <div class="error-box">{{ e }}</div>
        }
        @if (state().saved; as m) {
          <div class="ok" role="status">{{ m }}</div>
        }

        @if (bloc.canEdit()) {
          <div class="actions">
            <button
              type="submit"
              class="btn primary"
              [disabled]="state().saving || !state().dirty || !!bloc.startersError()"
            >
              {{ state().saving ? 'Saving…' : 'Save' }}
            </button>
            <button
              type="button"
              class="btn ghost"
              [disabled]="state().saving"
              (click)="bloc.add({ type: 'reset' })"
            >
              Reset to the shipped ones
            </button>
            @if (bloc.current(); as c) {
              @if (c.version > 0) {
                <span class="faint"
                  >Last saved by {{ c.updatedBy }}, {{ c.updatedAt | date: 'medium' }}.</span
                >
              }
            }
          </div>
        } @else {
          <p class="faint">Only operators and admins can change the prompts.</p>
        }
      </form>

      @if (isAdmin() && state().ratings; as r) {
        <section class="panel pad">
          <div class="ratings-head">
            <h3>How answers were rated</h3>
            <span class="faint">👍 {{ r.up }} · 👎 {{ r.down }}</span>
            <div class="seg small" role="radiogroup" aria-label="Show ratings">
              @for (f of filters; track f.id) {
                <button
                  type="button"
                  role="radio"
                  [attr.aria-checked]="state().ratingFilter === f.id"
                  [class.on]="state().ratingFilter === f.id"
                  (click)="bloc.add({ type: 'ratingsFiltered', filter: f.id, page: 1 })"
                >
                  {{ f.label }}
                </button>
              }
            </div>
          </div>
          @if (r.items.length === 0) {
            <p class="faint">No ratings yet in these dashboards.</p>
          } @else {
            <ul class="ratings">
              @for (i of r.items; track i.id) {
                <li>
                  <span class="mark" [class.down]="i.rating === 'down'">{{
                    i.rating === 'up' ? '👍' : '👎'
                  }}</span>
                  <div>
                    <strong>{{ i.question }}</strong>
                    @if (i.comment) {
                      <p class="comment">“{{ i.comment }}”</p>
                    }
                    <p class="faint">
                      {{ i.userName }} · {{ i.model ?? 'model unknown' }} ·
                      {{ i.createdAt | date: 'medium' }}
                    </p>
                  </div>
                </li>
              }
            </ul>
            <div class="actions">
              <button
                class="btn small"
                [disabled]="state().ratingPage <= 1"
                (click)="
                  bloc.add({
                    type: 'ratingsFiltered',
                    filter: state().ratingFilter,
                    page: state().ratingPage - 1,
                  })
                "
              >
                Newer
              </button>
              <button
                class="btn small"
                [disabled]="state().ratingPage * 25 >= r.total"
                (click)="
                  bloc.add({
                    type: 'ratingsFiltered',
                    filter: state().ratingFilter,
                    page: state().ratingPage + 1,
                  })
                "
              >
                Older
              </button>
            </div>
          }
        </section>
      }
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .intro p {
      margin: 4px 0 0;
    }
    .pad {
      padding: 16px 20px;
    }
    h3 {
      margin: 0 0 4px;
      font-size: var(--fs-md);
    }
    .tabs {
      flex-wrap: wrap;
    }
    .module {
      margin: 10px 0 0;
      padding: 12px 14px;
      border-radius: 10px;
      background: var(--bg);
      font-family: var(--font-mono);
      font-size: var(--fs-xs);
      white-space: pre-wrap;
      color: var(--fg-2);
    }
    .form {
      display: flex;
      flex-direction: column;
      gap: 18px;
      max-width: 760px;
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: var(--fs-sm);
    }
    .label {
      font-weight: var(--fw-medium);
    }
    .notes {
      min-height: 140px;
    }
    .check {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .actions {
      display: flex;
      gap: 8px;
      align-items: center;
      flex-wrap: wrap;
    }
    .bad {
      color: var(--danger);
    }
    .ok {
      color: var(--fg-2);
    }
    .ratings-head {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 10px;
    }
    .ratings {
      list-style: none;
      margin: 0 0 12px;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .ratings li {
      display: flex;
      gap: 10px;
    }
    .ratings p {
      margin: 2px 0 0;
    }
    .comment {
      color: var(--fg-2);
    }
    .mcp-head {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 6px;
    }
    .pill {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: var(--fs-xs);
      border: 1px solid var(--line);
      color: var(--fg-2);
    }
    .pill.ok {
      border-color: color-mix(in srgb, var(--ok) 40%, transparent);
      color: var(--ok);
    }
    .pill.off {
      color: var(--fg-2);
    }
    .tools-disclosure {
      margin-top: 8px;
      font-size: var(--fs-sm);
    }
    .tools-disclosure summary {
      cursor: pointer;
      color: var(--fg-2);
    }
    .tool-list {
      list-style: none;
      margin: 8px 0 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .tool-list li {
      display: flex;
      align-items: baseline;
      gap: 6px;
      flex-wrap: wrap;
    }
  `,
})
export class AiPromptsSettings {
  protected readonly bloc = inject(AiPromptsBloc);
  protected readonly state = this.bloc.state;
  protected readonly isAdmin = inject(Me).isAdmin;
  protected readonly presets = ASSISTANT_PRESETS;
  protected readonly max = MAX_INSTRUCTIONS;
  protected readonly maxStarters = MAX_STARTERS;
  protected readonly filters = [
    { id: 'down' as const, label: 'Thumbs down' },
    { id: 'up' as const, label: 'Thumbs up' },
    { id: 'all' as const, label: 'All' },
  ];
  protected readonly picked = computed(() => this.state().picked);

  constructor() {
    this.bloc.add({ type: 'opened' });
  }

  protected label(p: AssistantPreset): string {
    return LABELS[p];
  }

  protected text(e: Event): string {
    return (e.target as HTMLInputElement | HTMLTextAreaElement).value;
  }

  protected checked(e: Event): boolean {
    return (e.target as HTMLInputElement).checked;
  }
}
