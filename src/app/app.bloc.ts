// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, effect, inject, Injectable, Injector, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { AskPanel } from './ai/ask-panel';
import { AssistService } from './ai/assist';
import { forgetChat } from './ai/chat-storage';
import { HouseQuestions } from './ai/house-questions';
import { ActiveRunsService } from './core/active-runs';
import { AuthState, signOut } from './core/auth';
import { Bloc } from './core/bloc/bloc';
import { LiveService } from './core/live';
import { Me } from './core/me';
import { UsageTracker } from './core/usage';
import { SandboxService } from './sandbox/sandbox-service';
import { WorkspaceStore } from './workspaces/shared/workspace-store';

export interface AppState {
  /** The address of the page on screen. */
  url: string;
  /** The account menu is open. */
  menuOpen: boolean;
  /** The chat about the houses is open. */
  chatOpen: boolean;
}

export type AppEvent =
  | { type: 'navigated'; url: string }
  | { type: 'menuToggled' }
  | { type: 'menuClosed' }
  | { type: 'chatToggled'; open: boolean }
  | { type: 'signOutPressed' };

/** The app shell: the header's state, and starting what runs for as long as the app does. */
@Injectable()
export class AppBloc extends Bloc<AppEvent, AppState> {
  private readonly me = inject(Me);
  private readonly injector = inject(Injector);
  private readonly activeRuns = inject(ActiveRunsService);

  /** Until someone is signed in the shell draws no header and reads nothing: the guard is on its way to Keycloak. */
  readonly signedIn = inject(AuthState).signedIn;

  readonly workspaces = inject(WorkspaceStore).workspaces;
  readonly userName = this.me.userName;
  readonly initials = computed(() =>
    (this.userName() ?? '')
      .split(/[.\s_-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join(''),
  );
  readonly menuOpen = computed(() => this.state().menuOpen);
  /** The chat about the user's houses, beside each of their pages. The market has its own. */
  readonly questions = inject(HouseQuestions);
  readonly chatOpen = computed(() => this.questions.here() && this.state().chatOpen);
  /** What is being ingested now, as a sentence; null when nothing is. */
  readonly ingesting = computed(() => {
    const ids = [...new Set(this.activeRuns.runs().map((r) => r.workflowId))];
    return ids.length ? 'Ingestion is running: ' + ids.join(', ') : null;
  });
  readonly activeWorkspaceSlug = computed(() => {
    const m = /^\/w\/([^/?#]+)/.exec(this.state().url);
    return m ? decodeURIComponent(m[1]!) : null;
  });

  /** The market's pages: its cities, and the boards and reports made from them. */
  readonly inMarket = computed(() =>
    /^\/(market|w|dashboards|reports)([/?#]|$)/.test(this.state().url),
  );

  constructor() {
    const router = inject(Router);
    super({ url: router.url, menuOpen: false, chatOpen: false });
    const usage = inject(UsageTracker);
    const sandbox = inject(SandboxService);
    const live = inject(LiveService);
    const assist = inject(AssistService);
    let started = false;
    effect(() => {
      if (started || !this.signedIn()) return;
      started = true;
      void sandbox.check();
      live.start();
      this.activeRuns.start();
      void assist.check();
    });
    effect(() => {
      if (this.me.known()) usage.start();
    });
    // A question typed in the search opens the chat that answers it.
    const panel = inject(AskPanel);
    effect(() => {
      if (!panel.wantOpen() || !this.questions.here()) return;
      untracked(() => {
        panel.wantOpen.set(false);
        this.add({ type: 'chatToggled', open: true });
      });
    });
    router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((e) => this.add({ type: 'navigated', url: e.urlAfterRedirects }));
  }

  protected reduce(state: AppState, event: AppEvent): AppState {
    switch (event.type) {
      case 'navigated':
        return event.url === state.url ? state : { ...state, url: event.url };
      case 'menuToggled':
        return { ...state, menuOpen: !state.menuOpen };
      case 'menuClosed':
        return state.menuOpen ? { ...state, menuOpen: false } : state;
      case 'chatToggled':
        return { ...state, chatOpen: event.open };
      case 'signOutPressed':
        return state;
    }
  }

  protected override handle(event: AppEvent): void {
    if (event.type !== 'signOutPressed') return;
    forgetChat();
    signOut(this.injector);
  }
}
