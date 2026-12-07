// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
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
  `,
  styles: `
    .intro {
      margin-bottom: 16px;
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
  protected readonly choices: { id: ThemeChoice; label: string }[] = [
    { id: 'system', label: 'System' },
    { id: 'light', label: 'Light' },
    { id: 'dark', label: 'Dark' },
  ];
}
