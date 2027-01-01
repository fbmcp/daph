// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AiUsageBloc, MAX_BUDGET } from './ai-usage.bloc';

/** The assistant's use per user: questions and tokens, and each user's daily limit when one is set. */
@Component({
  selector: 'app-ai-usage',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [AiUsageBloc],
  imports: [DecimalPipe],
  template: `
    @if (bloc.configured) {
      <section class="panel pad">
        <div class="head">
          <h3>Assistant</h3>
          <div class="seg small" role="radiogroup" aria-label="Days">
            @for (d of days; track d) {
              <button
                type="button"
                role="radio"
                [class.on]="bloc.state().days === d"
                [attr.aria-checked]="bloc.state().days === d"
                (click)="bloc.add({ type: 'daysPicked', days: d })"
              >
                {{ d }} days
              </button>
            }
          </div>
        </div>
        <p class="muted">
          Questions and model tokens per user. Counts only: no questions or answers are kept.
          @if (bloc.info.value()?.dailyTokens; as limit) {
            Each user may use {{ limit | number }} tokens a day.
          }
        </p>
        @if (bloc.budget.error()) {
          <div class="error-box">The monthly budget could not be read.</div>
        } @else if (bloc.budget.hasValue()) {
          @let b = bloc.budget.value();
          <form
            class="budget"
            (submit)="
              $event.preventDefault();
              bloc.add({ type: 'budgetSaved', tokens: tokens.value === '' ? -1 : +tokens.value })
            "
          >
            <span>
              This month everyone together used {{ b.usedTokens | number }} of
              {{ b.monthlyTokens | number }} tokens.
              @if (b.reservedTokens > 0) {
                {{ b.reservedTokens | number }} more are set aside.
              }
              @if (b.monthlyTokens === 0) {
                <strong class="bad">The assistant is paused until the budget is raised.</strong>
              } @else if (b.usedTokens + b.reservedTokens >= b.monthlyTokens) {
                <strong class="bad">
                  The budget is used up. The assistant is paused until next month, or until the
                  budget is raised.
                </strong>
              }
            </span>
            <label>
              Monthly budget
              <input
                #tokens
                class="input mono"
                type="number"
                min="0"
                [max]="max"
                step="1"
                [value]="b.monthlyTokens"
              />
            </label>
            <button class="btn small" type="submit" [disabled]="bloc.state().saving">Save</button>
            @if (bloc.state().message; as m) {
              <span [class]="m.ok ? 'muted' : 'bad'" role="status">{{ m.text }}</span>
            }
          </form>
        }
        @if (bloc.rows.error()) {
          <div class="error-box">The assistant's usage could not be read.</div>
        } @else if (!bloc.rows.hasValue()) {
          <div class="skeleton" style="height: 120px"></div>
        } @else if (bloc.users().length === 0) {
          <p class="faint">Nobody asked the assistant in these days.</p>
        } @else {
          <table class="table">
            <thead>
              <tr>
                <th>User</th>
                <th>Models</th>
                <th class="num">Questions</th>
                <th class="num">Tokens</th>
                <th class="num">Today</th>
              </tr>
            </thead>
            <tbody>
              @for (u of bloc.users(); track u.userName) {
                <tr>
                  <td>{{ u.userName }}</td>
                  <td class="mono faint">{{ u.models.join(', ') }}</td>
                  <td class="num">{{ u.questions | number }}</td>
                  <td class="num">{{ u.tokens | number }}</td>
                  <td class="num">{{ u.today | number }}</td>
                </tr>
              }
            </tbody>
          </table>
          <p class="faint">{{ bloc.total() | number }} tokens in all.</p>
        }
      </section>
    }
  `,
  styles: `
    .pad {
      padding: 16px 20px;
    }
    .head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
    }
    h3 {
      margin: 0;
    }
    .budget,
    .budget label {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
    }
    .budget {
      margin: 0 0 12px;
    }
    .budget input {
      width: 16ch;
    }
    .num {
      text-align: right;
    }
    .bad {
      color: var(--danger);
    }
  `,
})
export class AiUsage {
  protected readonly bloc = inject(AiUsageBloc);
  protected readonly max = MAX_BUDGET;
  protected readonly days = [7, 30, 90] as const;
}
