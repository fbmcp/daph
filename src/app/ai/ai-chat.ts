// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  effect,
  computed,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import type { DashboardTile } from '../data/dashboard-types';
import { Pin } from '../dashboards/pin';
import { TileCard } from '../dashboards/tile';
import { SaveView } from '../graphs/save-view';
import { RouterLink } from '@angular/router';
import { DashboardContext, ScopeContext } from './assist';
import { followUps, Turn, withoutNotes } from './chat-memory';
import { ChatBloc } from './chat.bloc';
import { isOwnHousesScope } from './house-questions';

/** A tile the user keeps, and where it was in the answer, so it can fly to the dashboard from there. */
export interface KeepEvent {
  tile: DashboardTile;
  from: DOMRect | null;
}

/** The chat column: questions, the steps the assistant took, its answer, the tiles it proposes and follow-ups. */
@Component({
  selector: 'app-ai-chat',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TileCard, Pin, SaveView, RouterLink],
  template: `
    <div class="panel-head">
      <span class="avatar" aria-hidden="true">
        <svg viewBox="0 0 16 16">
          <path d="M8 1.5 9.4 6.6 14.5 8 9.4 9.4 8 14.5 6.6 9.4 1.5 8 6.6 6.6Z" />
        </svg>
      </span>
      <div class="who">
        <span class="title">{{ assistantTitle() }}</span>
        @if (info.value(); as i) {
          <span
            class="where"
            [class.cloud]="i.cloud"
            [title]="(i.host ?? i.provider) + ' · ' + i.model"
          >
            {{ capabilityLabel() }} · {{ i.cloud ? 'Cloud model' : 'Local model' }} ·
            <span class="mono">{{ i.model }}</span>
          </span>
        } @else if (info.error()) {
          <span class="where off">Assistant not reachable</span>
        } @else {
          <span class="where">Connecting…</span>
        }
      </div>
      @if (turns().length) {
        <button class="icon" title="New chat" aria-label="New chat" (click)="clear()">
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg>
        </button>
      }
      <button
        class="icon"
        title="Hide the chat"
        aria-label="Hide the chat"
        (click)="collapse.emit()"
      >
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3.5 4.5 4.5L6 12.5" /></svg>
      </button>
    </div>

    @if (info.value()?.cloud) {
      <p class="notice">
        @if (aboutHouses()) {
          To answer, your question and what it needs about your houses, guests and tenants are sent
          to {{ info.value()!.host ?? info.value()!.provider }}.
        } @else {
          Questions, and the numbers the model reads to answer them, are sent to
          {{ info.value()!.host ?? info.value()!.provider }}.
        }
      </p>
    }

    <div class="log" #log>
      @if (turns().length === 0) {
        <div class="empty">
          <span class="avatar big" aria-hidden="true">
            <svg viewBox="0 0 16 16">
              <path d="M8 1.5 9.4 6.6 14.5 8 9.4 9.4 8 14.5 6.6 9.4 1.5 8 6.6 6.6Z" />
            </svg>
          </span>
          <p class="hello">
            {{ aboutHouses() ? 'Ask about your houses.' : 'Ask about your data.' }}
          </p>
          <p class="muted">
            @if (aboutHouses()) {
              @if (house(); as name) {
                You are looking at {{ name }}. Ask about it, or about all your houses.
              } @else {
                Guests, rents, money, tasks and free days.
              }
            } @else if (scope()?.workspace; as ws) {
              I can see what this page of “{{ ws }}” shows. Ask about it, or ask something new.
            } @else if (dashboard()?.tiles?.length) {
              I can see the {{ dashboard()!.tiles.length }} tiles on “{{ dashboard()!.title }}”. Ask
              about them, or ask something new and keep the answer.
            } @else {
              Your dashboard is empty. Ask a question and keep the answers you want as tiles.
            }
          </p>
          <div class="suggestions">
            @for (s of starters(); track s) {
              <button class="suggest-chip" (click)="send(s)">{{ s }}</button>
            }
          </div>
          @if (saved().length) {
            <div class="suggestions saved">
              <span class="faint">Your saved questions</span>
              @for (s of saved(); track s) {
                <span class="saved-q">
                  <button class="suggest-chip" (click)="send(s)">{{ s }}</button>
                  <button
                    class="icon tiny"
                    title="Remove"
                    aria-label="Remove the saved question"
                    (click)="pin(s)"
                  >
                    ×
                  </button>
                </span>
              }
            </div>
          }
        </div>
      }
      @for (t of turns(); track $index; let lastTurn = $last) {
        <div class="q fade-in">{{ t.question }}</div>
        <div class="a fade-in">
          @if (t.steps.length) {
            <details class="steps" [open]="!t.done">
              <summary>
                @if (t.done) {
                  <span class="mark ok" aria-hidden="true">✓</span>{{ stepSummary(t) }}
                } @else {
                  <span class="spinner" aria-hidden="true"></span>{{ t.steps[t.steps.length - 1] }}
                }
              </summary>
              <ul>
                @for (s of t.steps; track $index; let last = $last) {
                  <li>
                    <span class="mark" [class.ok]="t.done || !last" aria-hidden="true">{{
                      t.done || !last ? '✓' : '○'
                    }}</span>{{ s }}
                  </li>
                }
              </ul>
            </details>
          } @else if (!t.done) {
            <p class="thinking"><span class="spinner" aria-hidden="true"></span>Thinking…</p>
          }

          @if (t.text || t.tiles.length || t.proposals?.length) {
            <div class="card" #card>
              @if (t.text) {
                <p class="text">
                  @for (part of bold(t.text); track $index) {
                    @if (part.strong) {
                      <strong>{{ part.text }}</strong>
                    } @else {
                      <span>{{ part.text }}</span>
                    }
                  }
                </p>
              }
              @for (p of t.proposals ?? []; track p.actionId) {
                <div class="action-card" [class.destructive]="p.destructive">
                  <div class="action-head">
                    <strong>{{ p.summary || p.tool }}</strong>
                    @if (p.destructive) {
                      <span class="action-pill danger">Destructive</span>
                    } @else {
                      <span class="action-pill">{{ p.tool }}</span>
                    }
                  </div>
                  @if (p.target) {
                    <p class="action-target">{{ p.target }}</p>
                  }
                  @if (changeEntries(p.changes).length) {
                    <dl class="action-changes">
                      @for (entry of changeEntries(p.changes); track entry[0]) {
                        <dt>{{ entry[0] }}</dt>
                        <dd>{{ entry[1] }}</dd>
                      }
                    </dl>
                  }
                  @if (p.status === 'pending') {
                    <div class="action-buttons">
                      <button
                        type="button"
                        class="btn small"
                        [class.primary]="!p.destructive"
                        [class.danger]="p.destructive"
                        (click)="confirmAction($index, p.actionId)"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        class="btn ghost small"
                        (click)="cancelAction($index, p.actionId)"
                      >
                        Cancel
                      </button>
                    </div>
                  } @else if (p.status === 'confirming') {
                    <p class="action-status">
                      <span class="spinner" aria-hidden="true"></span>Applying…
                    </p>
                  } @else if (p.status === 'applied') {
                    <p class="action-status ok">
                      <span class="mark ok" aria-hidden="true">✓</span>
                      {{ p.result?.summary || 'Done.' }}
                      @if (p.result?.resourceUrl; as url) {
                        <a [routerLink]="url">Open ↗</a>
                      }
                    </p>
                  } @else if (p.status === 'cancelled') {
                    <p class="action-status faint">Cancelled.</p>
                  } @else if (p.status === 'failed') {
                    <p class="action-status bad">
                      {{ p.result?.error || 'Action failed.' }}
                      <button
                        type="button"
                        class="btn ghost small"
                        (click)="confirmAction($index, p.actionId)"
                      >
                        Retry
                      </button>
                    </p>
                  }
                </div>
              }
              @if (keepable() && unkept(t) > 1) {
                <button class="btn small keep" (click)="keepAll(t, card)">
                  + Add all {{ unkept(t) }} to my dashboard
                </button>
              }
              @for (tile of t.tiles; track tile.id) {
                <div class="proposal" #proposal>
                  <app-tile [tile]="tile" [height]="150" />
                  @if (!keepable()) {
                    <app-pin [options]="[{ label: tile.spec.title, spec: tile.spec }]" />
                  } @else if (kept().has(tile.id)) {
                    <button
                      class="kept"
                      title="Show it on the dashboard"
                      (click)="reveal.emit(tile.id)"
                    >
                      <span class="mark ok" aria-hidden="true">✓</span> On your dashboard
                    </button>
                  } @else {
                    <button class="btn primary small keep" (click)="keepTile(tile, proposal)">
                      + Add to my dashboard
                    </button>
                  }
                  @if (tile.spec.workflow) {
                    <app-save-view [options]="[{ label: tile.spec.title, spec: tile.spec }]" />
                  }
                </div>
              }
            </div>
          }
          @if (t.done && (t.text || t.tiles.length)) {
            <div class="answer-actions">
              @if (!aboutHouses()) {
                <button
                  class="icon tiny"
                  [class.on]="t.rating === 'up'"
                  title="Good answer"
                  aria-label="Good answer"
                  [attr.aria-pressed]="t.rating === 'up'"
                  (click)="rate($index, 'up')"
                >
                  👍
                </button>
                <button
                  class="icon tiny"
                  [class.on]="t.rating === 'down'"
                  title="Wrong or unhelpful answer"
                  aria-label="Wrong or unhelpful answer"
                  [attr.aria-pressed]="t.rating === 'down'"
                  (click)="rate($index, 'down')"
                >
                  👎
                </button>
              }
              <button class="btn ghost small" (click)="pin(t.question)">
                {{ saved().includes(t.question) ? '★ Saved' : '☆ Save question' }}
              </button>
              @if (aboutHouses()) {
                <!-- Ratings and reports are read by others: what is said about guests and tenants stays here. -->
              } @else if (t.report; as r) {
                <a class="btn ghost small" [routerLink]="['/reports', r.id]"
                  >In “{{ r.title }}” ↗</a
                >
              } @else {
                <details class="report-menu" (toggle)="menuToggled($event)">
                  <summary class="btn ghost small">Add to report ▾</summary>
                  <div class="menu">
                    <button class="menu-item" (click)="toReport($index, null, $event)">
                      + New report
                    </button>
                    @if (reports.isLoading()) {
                      <span class="faint menu-item">Loading reports…</span>
                    }
                    @for (r of myReports(); track r.id) {
                      <button class="menu-item" (click)="toReport($index, r.id, $event)">
                        {{ r.title }}
                      </button>
                    }
                  </div>
                </details>
              }
            </div>
          }
          @if (t.error) {
            <p class="error">
              {{ t.error }}
              @if (t.done && lastTurn && !busy() && t.error !== 'Stopped.') {
                <button class="btn small retry" (click)="retry()">Try again</button>
              }
            </p>
          }
          @if (t.done && lastTurn && !busy() && nextQuestions(t).length) {
            <div class="follow fade-in">
              <span class="faint">Suggested follow-up</span>
              @for (f of nextQuestions(t); track f) {
                <button class="suggest-chip" (click)="send(f)">{{ f }}</button>
              }
            </div>
          }
        </div>
      }
    </div>

    <form class="ask" (submit)="$event.preventDefault(); submit()">
      <div class="box" [class.busy]="busy()">
        <textarea
          #box
          rows="1"
          maxlength="8000"
          [placeholder]="placeholder()"
          aria-label="Question"
          (input)="grow()"
          (keydown.enter)="enter($event)"
        ></textarea>
        @if (busy()) {
          <button
            type="button"
            class="send stop"
            title="Stop"
            aria-label="Stop the answer"
            (click)="stop()"
          >
            <i></i>
          </button>
        } @else {
          <button type="submit" class="send" title="Ask (Enter)" aria-label="Ask">
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" />
            </svg>
          </button>
        }
      </div>
      <span class="hint faint">Enter to ask · Shift+Enter for a new line · / to focus</span>
    </form>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      min-height: 0;
      border: 1px solid var(--line);
      border-radius: 14px;
      background: var(--surface);
      box-shadow: 0 8px 30px rgb(0 0 0 / 0.04);
      overflow: hidden;
    }
    svg {
      width: 14px;
      height: 14px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.5;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .panel-head {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 10px 10px 14px;
      border-bottom: 1px solid var(--line);
    }
    .avatar {
      display: grid;
      place-items: center;
      flex: none;
      width: 28px;
      height: 28px;
      border: 1px solid var(--line);
      border-radius: 50%;
      background: var(--bg);
    }
    .avatar.big {
      width: 48px;
      height: 48px;
      box-shadow: 0 6px 20px rgb(0 0 0 / 0.06);
    }
    .avatar.big svg {
      width: 20px;
      height: 20px;
    }
    .who {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
    }
    .title {
      font-weight: var(--fw-medium);
      font-size: var(--fs-sm);
    }
    .where {
      font-size: var(--fs-xs);
      color: var(--fg-3);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .where.cloud,
    .where.off {
      color: var(--fg-2);
    }
    .icon {
      display: grid;
      place-items: center;
      width: 28px;
      height: 28px;
      border: 0;
      border-radius: var(--r-sm);
      background: none;
      color: var(--fg-3);
      cursor: pointer;
    }
    .icon:hover {
      background: var(--hover);
      color: var(--fg);
    }
    .notice {
      margin: 0;
      padding: 8px 14px;
      font-size: var(--fs-xs);
      color: var(--fg-2);
      background: var(--hover);
      border-bottom: 1px solid var(--line);
    }
    .log {
      flex: 1;
      overflow-y: auto;
      padding: 16px 14px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      scroll-behavior: smooth;
    }
    .empty {
      margin: auto 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 8px;
      padding: 8px;
    }
    .empty p {
      margin: 0;
      font-size: var(--fs-sm);
      max-width: 300px;
    }
    .hello {
      font-size: var(--fs-lg) !important;
      font-weight: var(--fw-medium);
    }
    .suggestions {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 6px;
      margin-top: 10px;
      width: 100%;
    }
    .q {
      align-self: flex-end;
      max-width: 85%;
      padding: 8px 12px;
      border-radius: 14px 14px 4px 14px;
      background: var(--accent);
      color: var(--accent-fg);
      font-size: var(--fs-sm);
      white-space: pre-wrap;
    }
    .a {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .steps {
      font-size: var(--fs-xs);
      color: var(--fg-3);
    }
    .steps summary {
      display: flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      list-style: none;
    }
    .steps summary::-webkit-details-marker {
      display: none;
    }
    .steps summary:hover {
      color: var(--fg-2);
    }
    .steps ul {
      list-style: none;
      margin: 4px 0 0;
      padding: 0 0 0 4px;
      border-left: 1px solid var(--line);
    }
    .steps li {
      display: flex;
      gap: 6px;
      padding: 1px 0 1px 8px;
    }
    .mark {
      color: var(--fg-3);
    }
    .mark.ok {
      color: var(--ok);
    }
    .thinking {
      display: flex;
      align-items: center;
      gap: 6px;
      margin: 0;
      font-size: var(--fs-xs);
      color: var(--fg-3);
    }
    .card {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 12px;
      border: 1px solid var(--line);
      border-radius: 12px;
      background: var(--bg);
    }
    .proposal {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 8px;
    }
    .proposal app-tile {
      align-self: stretch;
    }
    .keep {
      border-radius: var(--r-pill);
    }
    .kept {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 26px;
      padding: 0 10px;
      border: 1px solid var(--line);
      border-radius: var(--r-pill);
      background: var(--surface);
      font: inherit;
      font-size: var(--fs-sm);
      color: var(--fg-2);
      cursor: pointer;
    }
    .kept:hover {
      color: var(--fg);
      border-color: var(--line-strong);
    }
    .text {
      margin: 0;
      font-size: var(--fs-sm);
      line-height: 1.55;
      white-space: pre-wrap;
    }
    .error {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin: 0;
      font-size: var(--fs-sm);
      color: var(--danger);
    }
    .retry {
      border-radius: var(--r-pill);
    }
    .follow {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 6px;
      margin-top: 2px;
      font-size: var(--fs-xs);
    }
    .ask {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 10px 12px 10px;
    }
    .box {
      display: flex;
      align-items: flex-end;
      gap: 8px;
      padding: 6px 6px 6px 14px;
      border: 1px solid var(--line-strong);
      border-radius: 20px;
      background: var(--surface);
      transition:
        border-color var(--t-fast) var(--ease),
        box-shadow var(--t-fast) var(--ease);
    }
    .box:focus-within {
      border-color: var(--fg-2);
      box-shadow: 0 0 0 3px var(--hover);
    }
    textarea {
      flex: 1;
      min-height: 28px;
      max-height: 160px;
      padding: 5px 0;
      border: 0;
      outline: none;
      resize: none;
      background: none;
      color: var(--fg);
      font: inherit;
      font-size: var(--fs-sm);
      line-height: 18px;
    }
    .send {
      display: grid;
      place-items: center;
      flex: none;
      width: 28px;
      height: 28px;
      border: 0;
      border-radius: 50%;
      background: var(--accent);
      color: var(--accent-fg);
      cursor: pointer;
    }
    .send:hover {
      opacity: 0.88;
    }
    .send.stop i {
      width: 9px;
      height: 9px;
      border-radius: 2px;
      background: currentColor;
    }
    .hint {
      font-size: var(--fs-2xs);
      padding-left: 14px;
    }
    .answer-actions {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-wrap: wrap;
      margin-top: 6px;
    }
    .icon.tiny {
      width: 28px;
      height: 28px;
      opacity: 0.55;
      filter: grayscale(1);
    }
    .icon.tiny.on,
    .icon.tiny:hover {
      opacity: 1;
      filter: none;
    }
    .report-menu {
      position: relative;
    }
    .report-menu summary {
      list-style: none;
      cursor: pointer;
    }
    .report-menu summary::-webkit-details-marker {
      display: none;
    }
    .menu {
      position: absolute;
      z-index: 20;
      bottom: 110%;
      left: 0;
      min-width: 220px;
      max-height: 260px;
      overflow: auto;
      padding: 4px;
      border: 1px solid var(--line);
      border-radius: 10px;
      background: var(--surface);
      box-shadow: 0 8px 30px rgb(0 0 0 / 0.12);
      display: flex;
      flex-direction: column;
    }
    .menu-item {
      text-align: left;
      padding: 6px 10px;
      border: 0;
      border-radius: 6px;
      background: none;
      color: inherit;
      font: inherit;
      font-size: var(--fs-sm);
    }
    button.menu-item:hover {
      background: var(--bg);
    }
    .saved {
      margin-top: 10px;
    }
    .saved-q {
      display: inline-flex;
      align-items: center;
    }
    .action-card {
      margin-top: 10px;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid var(--line);
      background: var(--bg);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .action-card.destructive {
      border-color: color-mix(in srgb, var(--danger) 45%, var(--line));
    }
    .action-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: var(--fs-sm);
    }
    .action-pill {
      font-family: var(--font-mono);
      font-size: var(--fs-xs);
      padding: 2px 7px;
      border-radius: 999px;
      border: 1px solid var(--line);
      color: var(--fg-2);
    }
    .action-pill.danger {
      border-color: color-mix(in srgb, var(--danger) 45%, transparent);
      color: var(--danger);
    }
    .action-target {
      margin: 0;
      font-size: var(--fs-xs);
      color: var(--fg-2);
    }
    .action-changes {
      margin: 0;
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 2px 10px;
      font-size: var(--fs-xs);
    }
    .action-changes dt {
      color: var(--fg-2);
      font-weight: var(--fw-medium);
    }
    .action-changes dd {
      margin: 0;
      font-family: var(--font-mono);
      word-break: break-word;
    }
    .action-buttons {
      display: flex;
      gap: 8px;
      margin-top: 2px;
    }
    .action-status {
      margin: 0;
      font-size: var(--fs-xs);
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .action-status.bad {
      color: var(--danger);
    }
  `,
})
export class AiChat {
  readonly dashboard = input<DashboardContext | null>(null);
  /** Tile ids already on the open dashboard. */
  readonly kept = input<Set<string>>(new Set());
  readonly keep = output<KeepEvent>();
  /** "On your dashboard" was clicked: show that tile. */
  readonly reveal = output<string>();
  readonly collapse = output<void>();
  /** Where the chat is: a workspace's vertical and what its page shows. */
  readonly scope = input<ScopeContext | null>(null);
  /** On a house's page: its name. */
  readonly house = input<string | null>(null);
  /** False where there is no dashboard to keep tiles on (a workspace): no "Add to my dashboard". */
  readonly keepable = input(true);

  private readonly chat = inject(ChatBloc);
  private readonly logEl = viewChild<ElementRef<HTMLElement>>('log');
  private readonly boxEl = viewChild.required<ElementRef<HTMLTextAreaElement>>('box');

  /** The user's own houses: no dashboard, no charts, and plain words. */
  protected readonly aboutHouses = computed(() => isOwnHousesScope(this.scope()));
  protected readonly activeAssistant = this.chat.activeAssistant;
  protected readonly assistantTitle = computed(() => {
    const a = this.activeAssistant?.();
    if (a?.title) return `${a.title} assistant`;
    return 'Assistant';
  });
  protected readonly capabilityLabel = computed(() => {
    const a = this.activeAssistant?.();
    if (a) {
      const mode = a.canWrite ? 'Actions require confirmation' : 'Read-only';
      return a.crudEnabled ? `${mode} · Analytics + CRUD` : mode;
    }
    return this.aboutHouses() ? 'Only reads, changes nothing' : 'Read-only';
  });
  protected readonly info = this.chat.info;
  protected readonly turns = this.chat.turns;
  protected readonly busy = this.chat.busy;
  protected readonly saved = this.chat.saved;
  protected readonly reports = this.chat.reports;
  protected readonly myReports = computed(() =>
    this.reports.hasValue() ? this.reports.value().filter((r) => r.mine) : [],
  );
  protected readonly starters = computed(() =>
    this.chat.starters().length ? this.chat.starters() : this.aboutHouses() ? [] : this.suggestions,
  );

  protected readonly placeholder = computed(() =>
    this.turns().length
      ? 'Ask a follow-up…'
      : this.dashboard()?.tiles.length
        ? 'Ask about this dashboard…'
        : this.aboutHouses()
          ? 'Ask about your houses…'
          : 'Ask about your data…',
  );

  constructor() {
    this.chat.add({ type: 'opened' });
    effect(() => this.chat.add({ type: 'scoped', scope: this.scope() }));
    // Follow the answer as it streams in.
    effect(() => {
      this.turns();
      requestAnimationFrame(() => this.scrollDown());
    });
  }

  protected readonly suggestions = [
    'How many events this week, compared with last week?',
    'Which sources had more errors than last week?',
    'What are the most common categories?',
    'Show the trend per workflow this month',
  ];

  /** Starts a question in the box (for example about a tile) and puts the cursor at its end. */
  draft(text: string): void {
    const box = this.boxEl().nativeElement;
    if (text) box.value = text;
    this.grow();
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
  }

  protected send(question: string): void {
    this.chat.add({ type: 'asked', question, dashboard: this.dashboard() });
  }

  protected rate(index: number, rating: 'up' | 'down'): void {
    const comment =
      rating === 'down'
        ? (prompt('What was wrong with this answer? (optional)') ?? undefined)
        : undefined;
    this.chat.add({ type: 'rated', index, rating, comment });
  }

  protected pin(question: string): void {
    this.chat.add({ type: 'pinned', question });
  }

  protected menuToggled(e: Event): void {
    if ((e.target as HTMLDetailsElement).open) this.chat.add({ type: 'reportMenuOpened' });
  }

  protected toReport(index: number, reportId: string | null, e: Event): void {
    (e.target as HTMLElement).closest('details')?.removeAttribute('open');
    this.chat.add({ type: 'addedToReport', index, reportId });
  }

  protected retry(): void {
    this.chat.add({ type: 'retried', dashboard: this.dashboard() });
  }

  protected stop(): void {
    this.chat.add({ type: 'stopped' });
  }

  protected clear(): void {
    this.chat.add({ type: 'cleared', conversationId: crypto.randomUUID() });
  }

  protected confirmAction(turnIndex: number, actionId: string): void {
    this.chat.add({ type: 'actionConfirmed', turnIndex, actionId });
  }

  protected cancelAction(turnIndex: number, actionId: string): void {
    this.chat.add({ type: 'actionCancelled', turnIndex, actionId });
  }

  protected changeEntries(changes: Record<string, string>): [string, string][] {
    return Object.entries(changes);
  }

  protected submit(): void {
    const box = this.boxEl().nativeElement;
    if (this.busy() || !box.value.trim()) return;
    this.send(box.value);
    box.value = '';
    this.grow();
  }

  /** Enter asks; Shift+Enter is a new line. */
  protected enter(e: Event): void {
    if ((e as KeyboardEvent).shiftKey || (e as KeyboardEvent).isComposing) return;
    e.preventDefault();
    this.submit();
  }

  /** The box grows with the question, up to its max height. */
  protected grow(): void {
    const box = this.boxEl().nativeElement;
    box.style.height = 'auto';
    box.style.height = `${box.scrollHeight}px`;
  }

  protected keepTile(tile: DashboardTile, el: HTMLElement): void {
    const card = el.querySelector('app-tile');
    this.keep.emit({ tile, from: card?.getBoundingClientRect() ?? null });
  }

  protected unkept(t: Turn): number {
    const kept = this.kept();
    return t.tiles.filter((x) => !kept.has(x.id)).length;
  }

  /** Keeps every tile of an answer that is not on the dashboard yet, in the order they were shown. */
  protected keepAll(t: Turn, card: HTMLElement): void {
    const boxes = card.querySelectorAll<HTMLElement>('.proposal');
    t.tiles.forEach((tile, i) => {
      if (!this.kept().has(tile.id) && boxes[i]) this.keepTile(tile, boxes[i]);
    });
  }

  protected stepSummary(t: Turn): string {
    const reads = t.steps.length;
    if (reads === 1) return t.steps[0]!;
    return this.aboutHouses() ? `Looked in ${reads} places` : `Read the data in ${reads} steps`;
  }

  protected nextQuestions(t: Turn): string[] {
    return followUps(t.text);
  }

  /** Splits **bold** out of the answer, so it is drawn without HTML from the model. */
  protected bold(text: string): { text: string; strong: boolean }[] {
    return withoutNotes(text)
      .split(/\*\*(.+?)\*\*/g)
      .map((t, i) => ({ text: t, strong: i % 2 === 1 }));
  }

  private scrollDown(): void {
    const el = this.logEl()?.nativeElement;
    if (el) el.scrollTop = el.scrollHeight;
  }
}
