// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, resource } from '@angular/core';
import { Api } from '../api/generated/api';
import { listDashboards } from '../api/generated/functions';
import { StartPage } from '../core/start-page';
import { ThemeChoice, ThemeService } from '../core/theme';

@Component({
  selector: 'app-appearance-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intro">
      <h2>Appearance</h2>
      <p class="muted">Remembered in this browser only.</p>
    </div>
    <div class="choices" role="radiogroup" aria-label="Theme">
      @for (c of choices; track c.id) {
        <button
          role="radio"
          [attr.aria-checked]="theme.choice() === c.id"
          [class.on]="theme.choice() === c.id"
          (click)="theme.set(c.id)"
        >
          <span class="swatch" [attr.data-kind]="c.id"
            ><span></span><span></span><span></span
          ></span>
          <span class="name">{{ c.label }}</span>
        </button>
      }
    </div>

    <div class="intro start">
      <h2>Start page</h2>
      <p class="muted">What the portal opens on, and where the logo leads.</p>
    </div>
    <select class="input" aria-label="Start page" (change)="start.set($any($event.target).value)">
      <option value="overview" [selected]="start.choice() === 'overview'">Overview</option>
      @for (d of dashboards.value() ?? []; track d.id) {
        <option [value]="d.id" [selected]="start.choice() === d.id">
          Dashboard: {{ d.folder ? d.folder + ' / ' : '' }}{{ d.title }}
        </option>
      }
      @if (missing()) {
        <option [value]="start.choice()" selected>A dashboard that no longer exists</option>
      }
    </select>
  `,
  styles: `
    .intro {
      margin-bottom: 16px;
    }
    .start {
      margin-top: 28px;
    }
    select {
      max-width: 340px;
    }
    .intro p {
      margin: 4px 0 0;
    }
    .choices {
      display: flex;
      gap: 12px;
      flex-wrap: wrap;
    }
    button {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 10px;
      border: 1px solid var(--line-strong);
      border-radius: var(--r-md);
      background: var(--surface);
      cursor: pointer;
      transition: border-color var(--t-fast) var(--ease);
    }
    button.on {
      border-color: var(--accent);
      box-shadow: 0 0 0 1px var(--accent);
    }
    .swatch {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr;
      align-items: end;
      gap: 6px;
      width: 150px;
      height: 84px;
      padding: 14px;
      border-radius: var(--r-sm);
    }
    .swatch span {
      border-radius: 2px;
    }
    .swatch span:nth-child(1) {
      height: 40%;
    }
    .swatch span:nth-child(2) {
      height: 70%;
    }
    .swatch span:nth-child(3) {
      height: 100%;
    }
    .swatch[data-kind='light'] {
      background: #fafafa;
      border: 1px solid #e7e7e7;
    }
    .swatch[data-kind='light'] span {
      background: #0a0a0a;
    }
    .swatch[data-kind='dark'] {
      background: #0a0a0a;
    }
    .swatch[data-kind='dark'] span {
      background: #f5f5f5;
    }
    .swatch[data-kind='system'] {
      background: linear-gradient(135deg, #fafafa 50%, #0a0a0a 50%);
      border: 1px solid #e7e7e7;
    }
    .swatch[data-kind='system'] span {
      background: #737373;
    }
    .name {
      text-align: left;
    }
  `,
})
export class AppearanceSettings {
  protected readonly theme = inject(ThemeService);
  protected readonly start = inject(StartPage);
  private readonly api = inject(Api);
  protected readonly dashboards = resource({ loader: () => this.api.invoke(listDashboards) });

  /** The picked dashboard is gone (deleted, or another user's browser). */
  protected missing(): boolean {
    const c = this.start.choice();
    const list = this.dashboards.value();
    return c !== 'overview' && !!list && !list.some((d) => d.id === c);
  }
  protected readonly choices: { id: ThemeChoice; label: string }[] = [
    { id: 'system', label: 'System' },
    { id: 'light', label: 'Light' },
    { id: 'dark', label: 'Dark' },
  ];
}
