// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  Injector,
  resource,
  signal,
} from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { forgetChat } from './ai/ai-chat';
import { AssistService } from './ai/assist';
import { Api } from './api/generated/api';
import { AuthApi } from './auth-api/auth-api';
import { getMe } from './auth-api/generated/functions';
import { signOut } from './core/auth';
import { portalName } from './core/brand';
import { PORTAL_CONFIG } from './core/config';
import { DataService } from './core/data';
import { Kiosk } from './core/kiosk';
import { LiveService } from './core/live';
import { ThemeService } from './core/theme';
import { UsageTracker } from './core/usage';
import { LicenseBanner } from './license/license-banner';
import { SandboxService } from './sandbox/sandbox-service';
import { BrandLogo } from './ui/brand-logo';
import { resolveWorkspaces } from './workspaces/shared/workspace-resolver';
import { WorkspaceSwitcher } from './workspaces/workspace-switcher';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.kiosk]': 'kiosk.active()',
    '(document:click)': 'closeMenu($event)',
    '(document:keydown.escape)': 'menuOpen.set(false)',
  },
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    BrandLogo,
    LicenseBanner,
    WorkspaceSwitcher,
  ],
  template: `
    @if (!kiosk.active()) {
      <header class="top">
        <a class="brand" routerLink="/workspaces" [attr.aria-label]="portal + ' home'">
          @if (brand.logo) {
            <img class="brand-img" [class.has-dark]="!!brand.logoDark" [src]="brand.logo" alt="" />
            @if (brand.logoDark) {
              <img class="brand-img dark" [src]="brand.logoDark" alt="" />
            }
            @if (brand.name) {
              <span class="brand-name" aria-hidden="true">{{ brand.name }}</span>
            }
          } @else {
            <app-brand-logo [name]="portal" />
          }
        </a>

        <app-workspace-switcher [workspaces]="workspaces()" [activeSlug]="activeWorkspaceSlug()" />

        <nav>
          <a routerLink="/workspaces" routerLinkActive="active">Workspaces</a>
          <a routerLink="/dashboards" routerLinkActive="active">Custom Boards</a>
          <a routerLink="/settings" routerLinkActive="active">Settings</a>
        </nav>

        <div class="right">
          @if (aiAvailable()) {
            <a
              class="btn small ask"
              routerLink="/dashboards"
              [queryParams]="{ ask: 1 }"
              title="Ask the assistant a question in plain words"
              >Ask</a
            >
          }
          <button
            class="btn ghost icon theme-btn"
            [attr.data-theme-choice]="theme.choice()"
            (click)="theme.cycle()"
            [attr.aria-label]="'Theme: ' + theme.choice()"
            [title]="'Theme: ' + theme.choice()"
          >
            @switch (theme.choice()) {
              @case ('light') {
                <svg
                  class="theme-icon"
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
                  class="theme-icon"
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
                  class="theme-icon"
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
            <div class="account">
              <button
                class="user"
                aria-label="Account"
                [title]="name"
                [attr.aria-expanded]="menuOpen()"
                (click)="menuOpen.set(!menuOpen())"
              >
                <span class="avatar">{{ initials() }}</span>
              </button>
              @if (menuOpen()) {
                <div class="menu fade-in">
                  <span class="menu-name mono">{{ name }}</span>
                  <button class="btn small" (click)="signOut()">Sign out</button>
                </div>
              }
            </div>
          }
        </div>
      </header>
      <app-license-banner />
    }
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
      gap: 20px;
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
    .brand-name {
      white-space: nowrap;
    }
    @media (max-width: 640px) {
      .brand-name {
        display: none;
      }
    }
    nav {
      display: flex;
      gap: 4px;
      min-width: 0;
      overflow-x: auto;
      scrollbar-width: none;
    }
    nav a {
      flex: none;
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
      flex: none;
      margin-left: auto;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .ask {
      text-decoration: none;
    }
    .icon {
      width: 32px;
      padding: 0;
      justify-content: center;
    }
    .theme-btn .theme-icon {
      animation: theme-pop 320ms cubic-bezier(0.34, 1.45, 0.64, 1);
    }
    @keyframes theme-pop {
      from {
        opacity: 0;
        transform: rotate(-40deg) scale(0.65);
      }
      to {
        opacity: 1;
        transform: rotate(0deg) scale(1);
      }
    }
    .user {
      border: 0;
      background: none;
      padding: 0;
      cursor: pointer;
    }
    .account {
      position: relative;
      display: flex;
    }
    .menu {
      position: absolute;
      top: calc(100% + 8px);
      right: 0;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 8px;
      min-width: 190px;
      padding: 12px;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--surface);
      box-shadow: var(--shadow-pop);
    }
    .menu-name {
      font-weight: 500;
    }
    .avatar {
      display: grid;
      place-items: center;
      width: 30px;
      height: 30px;
      border-radius: 50%;
      background: var(--accent);
      color: var(--accent-fg);
      font-size: 12px;
      font-weight: 500;
    }
    main {
      flex: 1;
      width: 100%;
      max-width: 1480px;
      margin: 0 auto;
      padding: 20px 24px 48px;
    }
    :host(.kiosk) main {
      max-width: none;
      padding: 16px 24px 24px;
    }
    @media (max-width: 640px) {
      .top {
        gap: 12px;
        padding: 0 16px;
      }
      .ask {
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
  protected readonly kiosk = inject(Kiosk);
  private readonly router = inject(Router);
  protected readonly brand = inject(PORTAL_CONFIG).brand;
  protected readonly portal = portalName(this.brand);
  protected readonly aiAvailable = inject(AssistService).available;
  private readonly injector = inject(Injector);
  private readonly api = inject(Api);
  private readonly auth = inject(AuthApi);
  private readonly data = inject(DataService);
  private readonly sandbox = inject(SandboxService);
  private readonly usage = inject(UsageTracker);

  private readonly workflows = resource({
    params: () => ({ v: this.data.version() }),
    loader: () => this.data.workflows(),
  });
  protected readonly workspaces = computed(() =>
    this.workflows.hasValue() ? resolveWorkspaces(this.workflows.value()) : [],
  );

  private readonly currentUrl = signal(this.router.url);
  protected readonly activeWorkspaceSlug = computed(() => {
    const m = /^\/w\/([^/?#]+)/.exec(this.currentUrl());
    return m ? decodeURIComponent(m[1]!) : null;
  });

  private readonly me = resource({ loader: () => this.auth.invoke(getMe) });
  protected readonly userName = computed(() => (this.me.hasValue() ? this.me.value().userName : null));
  protected readonly initials = computed(() =>
    (this.userName() ?? '')
      .split(/[.\s_-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join(''),
  );
  protected readonly menuOpen = signal(false);

  constructor() {
    void this.sandbox.check();
    effect(() => {
      if (this.me.hasValue()) this.usage.start();
    });
    inject(LiveService).start();
    void inject(AssistService).check();
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => this.currentUrl.set(e.urlAfterRedirects));
  }

  protected closeMenu(e: Event): void {
    if (!(e.target as Element).closest('.account')) this.menuOpen.set(false);
  }

  protected signOut(): void {
    forgetChat();
    signOut(this.injector);
  }
}
