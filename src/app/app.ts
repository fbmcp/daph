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
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AssistService } from './ai/assist';
import { Api } from './api/generated/api';
import { getMe } from './api/generated/functions';
import { forgetChat } from './ai/ai-chat';
import { signOut } from './core/auth';
import { PORTAL_CONFIG } from './core/config';
import { Kiosk } from './core/kiosk';
import { DataService } from './core/data';
import { datasetOf, isTimed, plural, sourceLabel } from './core/dataset';
import { LiveService } from './core/live';
import { ThemeService } from './core/theme';
import { UsageTracker } from './core/usage';
import { LicenseBanner } from './license/license-banner';
import { BrandLogo } from './ui/brand-logo';
import { portalName } from './core/brand';
import { SandboxService } from './sandbox/sandbox-service';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.kiosk]': 'kiosk.active()',
    '(document:click)': 'closeMenu($event)',
    '(document:keydown.escape)': 'menuOpen.set(false)',
  },
  imports: [RouterOutlet, RouterLink, RouterLinkActive, BrandLogo, LicenseBanner],
  template: `
    @if (!kiosk.active()) {
      <header class="top">
        <a class="brand" routerLink="/" [attr.aria-label]="portal + ' home'">
          @if (brand.logo) {
            <!-- The customer's logo (config.json brand.logo), with an optional dark-theme variant. -->
            <img class="brand-img" [class.has-dark]="!!brand.logoDark" [src]="brand.logo" alt="" />
            @if (brand.logoDark) {
              <img class="brand-img dark" [src]="brand.logoDark" alt="" />
            }
            <!-- The portal name next to the logo; left empty when the logo already carries it. -->
            @if (brand.name) {
              <span class="brand-name" aria-hidden="true">{{ brand.name }}</span>
            }
          } @else {
            <app-brand-logo [name]="portal" />
          }
        </a>
        <nav>
          <a routerLink="/overview" routerLinkActive="active">Overview</a>
          <a routerLink="/explore" routerLinkActive="active">Explore</a>
          <a routerLink="/dashboards" routerLinkActive="active">Dashboards</a>
          @if (fleetTab(); as name) {
            <a routerLink="/fleet" routerLinkActive="active">{{ name }}</a>
          }
          @if (subjectTab(); as t) {
            <a
              routerLink="/subject"
              [queryParams]="{ field: t.field }"
              routerLinkActive="active"
              >{{ t.name }}</a
            >
          }
          <a routerLink="/settings" routerLinkActive="active">Settings</a>
        </nav>
        <div class="right">
          @if (aiAvailable()) {
            <!-- Asks the assistant: opens the chat beside the dashboards, ready to type. -->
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
      /* On narrow screens the links scroll sideways instead of pushing the page wider. */
      overflow-x: auto;
      scrollbar-width: none;
    }
    nav a {
      flex: none;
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
      .badge,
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
  /** TV mode (`?kiosk=1`): the header and the license banner are hidden, the page fills the screen. */
  protected readonly kiosk = inject(Kiosk);
  constructor() {
    void this.sandbox.check();
    // Usage is measured once the user is known: before that, fbmcp-c would refuse the report.
    effect(() => {
      if (this.me.hasValue()) this.usage.start();
    });
    // One connection to fbmcp-c's work stream for the whole app.
    inject(LiveService).start();
    // Whether AI mode is on: off until fbmcp-assist says so.
    void inject(AssistService).check();
  }
  protected readonly brand = inject(PORTAL_CONFIG).brand;
  protected readonly portal = portalName(this.brand);

  /** Ask needs AI mode switched on. Dashboards do not. */
  protected readonly aiAvailable = inject(AssistService).available;
  private readonly injector = inject(Injector);
  private readonly api = inject(Api);

  private readonly data = inject(DataService);
  private readonly workflows = resource({ loader: () => this.data.workflows() });
  /**
   * The Fleet tab: only when some workflow adds events over time (otherwise the page has nothing to show), named
   * after the source label the workflows share (`dataset.source.label`, e.g. Terminals), else Fleet.
   */
  protected readonly fleetTab = computed(() => {
    if (!this.workflows.hasValue()) return 'Fleet';
    const all = this.workflows.value();
    const timed = all.map((w) => datasetOf(w)).filter(isTimed);
    if (all.length > 0 && timed.length === 0) return null;
    const label = sourceLabel(timed);
    return label === 'Source' ? 'Fleet' : plural(label);
  });
  /** A tab for the subject the workflows share (`dataset.subject`), e.g. Students. */
  protected readonly subjectTab = computed(() => {
    if (!this.workflows.hasValue()) return null;
    for (const w of this.workflows.value()) {
      const sub = datasetOf(w).subject;
      if (sub) return { field: sub.field, name: plural(sub.label) };
    }
    return null;
  });

  private readonly me = resource({ loader: () => this.api.invoke(getMe) });
  /** Whether the user may use the sandbox, asked once so Settings can show its link (403 for other roles). */
  private readonly sandbox = inject(SandboxService);
  private readonly usage = inject(UsageTracker);
  protected readonly userName = computed(() => (this.me.hasValue() ? this.me.value().name : null));
  protected readonly initials = computed(() =>
    (this.userName() ?? '')
      .split(/[.\s_-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join(''),
  );

  protected readonly menuOpen = signal(false);

  /** A click anywhere outside the account menu closes it. */
  protected closeMenu(e: Event): void {
    if (!(e.target as Element).closest('.account')) this.menuOpen.set(false);
  }

  protected signOut(): void {
    forgetChat();
    signOut(this.injector);
  }
}
