// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  resource,
} from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Api } from './api/generated/api';
import { getMe } from './api/generated/functions';
import { signOut } from './core/auth';
import { PORTAL_CONFIG } from './core/config';
import { LiveService } from './core/live';
import { NavHistory } from './core/nav-history';
import { ThemeService } from './core/theme';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <header class="top">
      <a class="brand" routerLink="/graphs" aria-label="daph home">
        <svg viewBox="0 0 32 32" width="22" height="22" aria-hidden="true">
          <rect width="32" height="32" rx="7" fill="currentColor" />
          <rect x="7" y="17" width="4" height="8" rx="1" class="bar" />
          <rect x="14" y="11" width="4" height="14" rx="1" class="bar" />
          <rect x="21" y="7" width="4" height="18" rx="1" class="bar" />
        </svg>
        <span>daph</span>
      </a>
      <nav>
        <a routerLink="/graphs" routerLinkActive="active">Graphs</a>
        <a routerLink="/runs" routerLinkActive="active">Runs</a>
        <a routerLink="/settings" routerLinkActive="active">Settings</a>
      </nav>
      <div class="right">
        @if (mock) {
          <span class="badge" title="config.json: mock is true. Data is generated in the browser."
            >Demo data</span
          >
        }
        <button
          class="btn ghost icon"
          (click)="theme.cycle()"
          [attr.aria-label]="'Theme: ' + theme.choice()"
          [title]="'Theme: ' + theme.choice()"
        >
          @switch (theme.choice()) {
            @case ('light') {
              <svg
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
              >
                <circle cx="12" cy="12" r="4" />
                <path
                  d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
                />
              </svg>
            }
            @case ('dark') {
              <svg
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
              >
                <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
              </svg>
            }
            @default {
              <svg
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
              >
                <rect x="3" y="4" width="18" height="13" rx="2" />
                <path d="M8 21h8M12 17v4" />
              </svg>
            }
          }
        </button>
        @if (userName(); as name) {
          <button class="user" (click)="signOut()" [title]="mock ? name : 'Sign out ' + name">
            <span class="avatar">{{ initials() }}</span>
          </button>
        }
      </div>
    </header>
    <main>
      <router-outlet />
    </main>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      min-height: 100vh;
    }
    .top {
      position: sticky;
      top: 0;
      z-index: 10;
      display: flex;
      align-items: center;
      gap: 28px;
      height: 56px;
      padding: 0 24px;
      background: color-mix(in srgb, var(--bg) 86%, transparent);
      backdrop-filter: saturate(180%) blur(12px);
      border-bottom: 1px solid var(--line);
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      text-decoration: none;
      font-weight: 500;
      font-size: 16px;
      letter-spacing: -0.02em;
      color: var(--fg);
    }
    .brand .bar {
      fill: var(--bg);
    }
    nav {
      display: flex;
      gap: 4px;
    }
    nav a {
      padding: 6px 10px;
      border-radius: var(--r-sm);
      text-decoration: none;
      color: var(--fg-2);
      transition:
        color var(--t-fast) var(--ease),
        background var(--t-fast) var(--ease);
    }
    nav a:hover {
      color: var(--fg);
      background: var(--hover);
    }
    nav a.active {
      color: var(--fg);
      font-weight: 500;
    }
    .right {
      margin-left: auto;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .icon {
      width: 32px;
      padding: 0;
      justify-content: center;
    }
    .badge {
      font-size: 12px;
      color: var(--fg-2);
      border: 1px dashed var(--line-strong);
      border-radius: 999px;
      padding: 2px 10px;
    }
    .user {
      border: 0;
      background: none;
      padding: 0;
      cursor: pointer;
    }
    .avatar {
      display: grid;
      place-items: center;
      width: 30px;
      height: 30px;
      border-radius: 50%;
      background: var(--fg);
      color: var(--bg);
      font-size: 12px;
      font-weight: 500;
    }
    main {
      flex: 1;
      width: 100%;
      max-width: 1480px;
      margin: 0 auto;
      padding: 28px 24px 64px;
    }
    @media (max-width: 640px) {
      .top {
        gap: 12px;
        padding: 0 16px;
      }
      .brand span,
      .badge {
        display: none;
      }
      main {
        padding: 20px 16px 48px;
      }
    }
  `,
})
export class App {
  protected readonly theme = inject(ThemeService);
  // Started with the app, so the history buttons know about the first page too.
  private readonly navHistory = inject(NavHistory);

  constructor() {
    // One connection to fbmcp-c's work stream for the whole app.
    inject(LiveService).start();
  }
  protected readonly mock = inject(PORTAL_CONFIG).mock;
  private readonly injector = inject(Injector);
  private readonly api = inject(Api);

  private readonly me = resource({ loader: () => this.api.invoke(getMe) });
  protected readonly userName = computed(() => (this.me.hasValue() ? this.me.value().name : null));
  protected readonly initials = computed(() =>
    (this.userName() ?? '')
      .split(/[.\s_-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join(''),
  );

  protected signOut(): void {
    signOut(this.injector);
  }
}
