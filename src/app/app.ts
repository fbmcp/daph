// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AiChat } from './ai/ai-chat';
import { AppBloc } from './app.bloc';
import { portalName } from './core/brand';
import { ownHousesPortal, PORTAL_CONFIG } from './core/config';
import { Kiosk } from './core/kiosk';
import { ThemeChoice, ThemeService } from './core/theme';
import { LicenseBanner } from './license/license-banner';
import { BrandLogo } from './ui/brand-logo';
import { CommandBar, CommandTrigger } from './shell/command-bar';
import { WorkspaceSwitcher } from './workspaces/workspace-switcher';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [AppBloc],
  host: {
    '[class.kiosk]': 'kiosk.active()',
    '[class.own-houses]': 'ownHouses',
    '(document:click)': 'clicked($event)',
    '(document:keydown.escape)': 'closeMenu()',
  },
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    BrandLogo,
    LicenseBanner,
    WorkspaceSwitcher,
    CommandBar,
    CommandTrigger,
    AiChat,
  ],
  template: `
    @if (!kiosk.active() && signedIn()) {
      <header class="top" [class.own]="ownHouses">
        <div class="left">
          <a class="brand" routerLink="/home" [attr.aria-label]="portal + ' home'">
            @if (brand.logo) {
              <img
                class="brand-img"
                [class.has-dark]="!!brand.logoDark"
                [src]="brand.logo"
                alt=""
              />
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
          @if (!ownHouses) {
            <span class="divider" aria-hidden="true"></span>
            <app-workspace-switcher
              [workspaces]="workspaces()"
              [activeSlug]="activeWorkspaceSlug()"
            />
            <nav>
              <a routerLink="/home" routerLinkActive="active">Home</a>
              <a routerLink="/dashboards" routerLinkActive="active">Boards</a>
              <a routerLink="/reports" routerLinkActive="active">Reports</a>
            </nav>
          }
        </div>
        @if (ownHouses) {
          <nav class="main-nav" aria-label="Your houses">
            <a routerLink="/home" routerLinkActive="active">Home</a>
            <a routerLink="/houses" routerLinkActive="active">Houses</a>
            <a routerLink="/calendar" routerLinkActive="active">Calendar</a>
            <a routerLink="/money" routerLinkActive="active">Money</a>
            <a routerLink="/tasks" routerLinkActive="active">Tasks</a>
            <a routerLink="/reviews" routerLinkActive="active">Reviews</a>
          </nav>
        }

        <div class="right">
          @if (ownHouses) {
            <a class="market" routerLink="/market" [class.active]="inMarket()">Market</a>
          }
          <div class="center">
            <app-command-trigger />
          </div>
          @if (canAsk()) {
            <button
              type="button"
              class="btn small ask"
              [class.primary]="!chatOpen()"
              [attr.aria-pressed]="chatOpen()"
              aria-label="Ask about your houses"
              (click)="toggleChat()"
            >
              ✦ <span class="ask-text">Ask</span>
            </button>
          }
          <span role="status">
            @if (ownHouses ? null : ingesting(); as what) {
              <a
                class="ingest fade-in"
                routerLink="/settings/runs"
                [title]="what"
                [attr.aria-label]="what"
              >
                <span class="ingest-dot" aria-hidden="true"></span>
                <span class="ingest-text">Ingesting</span>
              </a>
            }
          </span>
          @if (userName(); as name) {
            <div class="account">
              <button
                class="user"
                aria-label="Account"
                [title]="name"
                [attr.aria-expanded]="menuOpen()"
                (click)="toggleMenu()"
              >
                <span class="avatar">{{ initials() }}</span>
              </button>
              @if (menuOpen()) {
                <div class="menu fade-in">
                  <div class="menu-who">
                    <span class="avatar big">{{ initials() }}</span>
                    <span class="menu-name">{{ name }}</span>
                  </div>
                  <span class="eyebrow">Theme</span>
                  <div class="seg theme" role="group" aria-label="Theme">
                    @for (t of themes; track t) {
                      <button
                        type="button"
                        [class.on]="theme.choice() === t"
                        [attr.aria-pressed]="theme.choice() === t"
                        (click)="theme.set(t)"
                      >
                        {{ t === 'system' ? 'Auto' : t === 'light' ? 'Light' : 'Dark' }}
                      </button>
                    }
                  </div>
                  <span class="menu-sep"></span>
                  <a class="menu-link" routerLink="/settings" (click)="closeMenu()">Settings</a>
                  <button type="button" class="menu-link" (click)="signOut()">Sign out</button>
                </div>
              }
            </div>
          } @else {
            <a class="btn ghost small" routerLink="/settings">Settings</a>
          }
        </div>
      </header>
      <app-license-banner />
      <app-command-bar />
    }
    <main [class.with-chat]="chatOpen()">
      <div class="page">
        <router-outlet />
      </div>
      @defer (when chatOpen()) {
        @if (chatOpen()) {
          <app-ai-chat
            [scope]="questions.scope()"
            [house]="questions.houseName()"
            [keepable]="false"
            (collapse)="toggleChat()"
          />
        }
      }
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
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
      gap: var(--sp-5);
      height: var(--topbar-h);
      padding: 0 var(--sp-6);
      background: color-mix(in srgb, var(--bg) 82%, transparent);
      backdrop-filter: saturate(180%) blur(14px);
      border-bottom: 1px solid color-mix(in srgb, var(--line) 70%, transparent);
    }
    .left {
      display: flex;
      align-items: center;
      gap: var(--sp-3);
      min-width: 0;
    }
    .center {
      display: flex;
      justify-content: center;
      width: clamp(180px, 30vw, 360px);
    }
    @media (max-width: 640px) {
      .center {
        width: 36px;
      }
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      flex: none;
      text-decoration: none;
      font-weight: var(--fw-strong);
      font-size: var(--fs-lg);
      letter-spacing: var(--tracking-tight);
      color: var(--fg);
    }
    .brand-name {
      white-space: nowrap;
    }
    .divider {
      flex: none;
      width: 1px;
      height: 20px;
      background: var(--line-strong);
    }
    nav {
      display: flex;
      gap: 2px;
      min-width: 0;
      overflow-x: auto;
      scrollbar-width: none;
    }
    nav a {
      flex: none;
      padding: 6px 12px;
      border-radius: var(--r-pill);
      text-decoration: none;
      color: var(--fg-2);
      font-weight: var(--fw-medium);
      transition:
        color var(--t-fast) var(--ease),
        background var(--t-fast) var(--ease);
    }
    /* Apart from the houses' own pages. */
    .market {
      flex: none;
      padding: 6px 14px;
      border: 1px solid var(--line);
      border-radius: var(--r-pill);
      text-decoration: none;
      color: var(--fg-2);
      font-weight: var(--fw-medium);
    }
    .market:hover,
    .market.active {
      color: var(--fg);
      background: var(--hover);
    }
    nav a:hover {
      color: var(--fg);
      background: var(--hover);
    }
    nav a.active {
      color: var(--fg);
      background: var(--hover);
    }
    .right {
      display: flex;
      justify-content: flex-end;
      align-items: center;
      gap: var(--sp-2);
    }
    .ingest {
      display: flex;
      align-items: center;
      gap: var(--sp-2);
      padding: 4px 10px;
      border-radius: var(--r-pill);
      color: var(--fg-2);
      font-size: var(--fs-sm);
      text-decoration: none;
    }
    .ingest:hover {
      color: var(--fg);
      background: var(--hover);
    }
    .ingest-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--s1);
      animation: ingest-pulse 1.6s var(--ease) infinite;
    }
    @keyframes ingest-pulse {
      50% {
        opacity: 0.3;
      }
    }
    @media (max-width: 640px) {
      .ingest-text {
        display: none;
      }
    }
    .user {
      border: 0;
      background: none;
      padding: 0;
      cursor: pointer;
      border-radius: 50%;
    }
    .account {
      position: relative;
      display: flex;
    }
    .menu {
      position: absolute;
      top: calc(100% + 10px);
      right: 0;
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: var(--sp-2);
      min-width: 240px;
      padding: var(--sp-3);
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--surface);
      box-shadow: var(--shadow-pop);
    }
    .menu-who {
      display: flex;
      align-items: center;
      gap: var(--sp-3);
      padding: var(--sp-1) var(--sp-1) var(--sp-2);
    }
    .menu-name {
      font-weight: var(--fw-strong);
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .menu .eyebrow {
      padding: 0 var(--sp-1);
    }
    .theme {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
    }
    .menu-sep {
      height: 1px;
      margin: var(--sp-1) 0;
      background: var(--line);
    }
    .menu-link {
      display: block;
      padding: var(--sp-2);
      border: 0;
      border-radius: var(--r-sm);
      background: none;
      text-align: left;
      text-decoration: none;
      color: var(--fg);
      cursor: pointer;
    }
    .menu-link:hover {
      background: var(--hover);
    }
    .avatar {
      display: grid;
      place-items: center;
      width: 34px;
      height: 34px;
      border-radius: 50%;
      background: var(--accent);
      color: var(--accent-fg);
      font-size: var(--fs-xs);
      font-weight: var(--fw-strong);
    }
    .avatar.big {
      width: 40px;
      height: 40px;
      font-size: var(--fs-sm);
    }
    main {
      flex: 1;
      width: 100%;
      max-width: var(--content-max);
      margin: 0 auto;
      padding: var(--sp-6) var(--sp-6) var(--sp-8);
    }
    .page {
      min-width: 0;
    }
    .ask {
      flex: none;
      white-space: nowrap;
    }
    main.with-chat {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(320px, 380px);
      gap: var(--sp-5);
      align-items: start;
    }
    main app-ai-chat {
      position: sticky;
      top: calc(var(--topbar-h) + 16px);
      height: calc(100vh - var(--topbar-h) - 40px);
    }
    @media (max-width: 1100px) {
      main.with-chat {
        display: block;
      }
      main app-ai-chat {
        position: fixed;
        z-index: 60;
        top: auto;
        right: 12px;
        bottom: 12px;
        width: min(420px, calc(100vw - 24px));
        height: min(72vh, 680px);
      }
    }
    :host(.kiosk) main {
      max-width: none;
      padding: var(--sp-4) var(--sp-5) var(--sp-5);
    }
    @media (max-width: 1024px) {
      .top {
        grid-template-columns: minmax(0, 1fr) auto auto;
        gap: var(--sp-3);
        padding: 0 var(--sp-4);
      }
      .divider,
      nav {
        display: none;
      }
      main {
        padding: var(--sp-5) var(--sp-4) var(--sp-7);
      }
    }
    /* A portal for own houses: its few pages are always in sight, on a row of their own when the bar is narrow. */
    .top.own {
      grid-template-columns: auto minmax(0, 1fr) auto;
    }
    .top.own .main-nav {
      display: flex;
    }
    @media (max-width: 1000px) {
      :host(.own-houses) {
        --topbar-h: 104px;
      }
      .top.own {
        grid-template-columns: minmax(0, 1fr) auto;
        align-content: center;
        row-gap: var(--sp-2);
      }
      .top.own .main-nav {
        grid-row: 2;
        grid-column: 1 / -1;
      }
    }
    @media (max-width: 640px) {
      .brand-name,
      .ask-text {
        display: none;
      }
    }
  `,
})
export class App {
  private readonly bloc = inject(AppBloc);
  protected readonly theme = inject(ThemeService);
  protected readonly kiosk = inject(Kiosk);
  private readonly config = inject(PORTAL_CONFIG);
  /** The menu is about the user's houses, with the market apart from them. */
  protected readonly ownHouses = ownHousesPortal(this.config);
  protected readonly brand = this.config.brand;
  protected readonly portal = portalName(this.brand);
  protected readonly themes: readonly ThemeChoice[] = ['system', 'light', 'dark'];

  protected readonly workspaces = this.bloc.workspaces;
  protected readonly activeWorkspaceSlug = this.bloc.activeWorkspaceSlug;
  protected readonly inMarket = this.bloc.inMarket;
  protected readonly signedIn = this.bloc.signedIn;
  protected readonly userName = this.bloc.userName;
  protected readonly initials = this.bloc.initials;
  protected readonly menuOpen = this.bloc.menuOpen;
  protected readonly ingesting = this.bloc.ingesting;
  protected readonly questions = this.bloc.questions;
  protected readonly canAsk = this.questions.here;
  protected readonly chatOpen = this.bloc.chatOpen;

  protected toggleChat(): void {
    this.bloc.add({ type: 'chatToggled', open: !this.chatOpen() });
  }

  protected toggleMenu(): void {
    this.bloc.add({ type: 'menuToggled' });
  }

  protected closeMenu(): void {
    this.bloc.add({ type: 'menuClosed' });
  }

  protected clicked(e: Event): void {
    if (!(e.target as Element).closest('.account')) this.closeMenu();
  }

  protected signOut(): void {
    this.bloc.add({ type: 'signOutPressed' });
  }
}
