// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, DestroyRef, effect, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { AssignedStore } from './assigned/assigned-store';
import { Access } from './core/access';
import { ActiveRunsService } from './core/active-runs';
import { AuthState } from './core/auth';
import { Bloc } from './core/bloc/bloc';
import { ownHousesPortal, PORTAL_CONFIG } from './core/config';
import { Session } from './core/session';
import { UsageTracker } from './core/usage';
import { SandboxService } from './sandbox/sandbox-service';
import { WorkspaceStore } from './workspaces/shared/workspace-store';

export interface AppState {
  /** The address of the page on screen. */
  url: string;
  /** The account menu is open. */
  menuOpen: boolean;
}

export type AppEvent =
  | { type: 'navigated'; url: string }
  | { type: 'menuToggled' }
  | { type: 'menuClosed' }
  | { type: 'signOutPressed' };

/** The app shell: the header's state, and starting what runs for as long as the app does. */
@Injectable()
export class AppBloc extends Bloc<AppEvent, AppState> {
  private readonly access = inject(Access);
  private readonly session = inject(Session);
  private readonly activeRuns = inject(ActiveRunsService);

  /** Until someone is signed in the shell draws no header and reads nothing: the guard is on its way to the sign-in page. */
  readonly signedIn = inject(AuthState).signedIn;

  readonly workspaces = inject(WorkspaceStore).workspaces;
  readonly userName = this.access.userName;
  readonly initials = computed(() =>
    (this.userName() ?? '')
      .split(/[.\s_-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join(''),
  );
  /** The user pressed Sign out and is still signed in. */
  readonly signOutFailed = this.session.signOutFailed.asReadonly();
  readonly menuOpen = computed(() => this.state().menuOpen);
  /** What is being ingested now, as a sentence; null when nothing is. */
  readonly ingesting = computed(() => {
    const ids = [...new Set(this.activeRuns.runs().map((r) => r.workflowId))];
    return ids.length ? 'Ingestion is running: ' + ids.join(', ') : null;
  });
  readonly activeWorkspaceSlug = computed(() => {
    const m = /^\/w\/([^/?#]+)/.exec(this.state().url);
    return m ? decodeURIComponent(m[1]!) : null;
  });

  private readonly assigned = inject(AssignedStore);
  /**
   * The pages about the user's own houses and the market. Only someone who helps with the houses of others has none; until
   * it is known who the user is, they are there.
   */
  readonly owns = computed(() => this.userName() === null || this.access.may('data.read'));
  readonly helps = this.assigned.helps;
  /** What changed in their work since they last looked. */
  readonly news = this.assigned.unseen;

  /** Where the account menu leads besides the user's own settings. */
  readonly runs = computed(() => this.access.opens('/runs'));
  readonly administration = computed(() => this.access.opens('/administration'));

  /** The market's pages: its cities, and the boards and reports made from them. */
  readonly inMarket = computed(() =>
    /^\/(market|w|dashboards|reports)([/?#]|$)/.test(this.state().url),
  );

  constructor() {
    const router = inject(Router);
    super({ url: router.url, menuOpen: false });
    const usage = inject(UsageTracker);
    const sandbox = inject(SandboxService);
    // Owners of houses are not told about ingestion, so nothing asks for it.
    const ownHouses = ownHousesPortal(inject(PORTAL_CONFIG));
    const ref = inject(DestroyRef);
    let started = false;
    effect(() => {
      if (started || !this.signedIn()) return;
      started = true;
      void sandbox.check();
    });
    let watching = false;
    effect(() => {
      if (watching || ownHouses || !this.signedIn()) return;
      if (!this.access.may('operations.read')) return;
      watching = true;
      this.activeRuns.watch(ref);
    });
    effect(() => {
      if (this.userName() !== null && this.access.may('own.manage')) usage.start();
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
      case 'signOutPressed':
        return state;
    }
  }

  protected override handle(event: AppEvent): void {
    if (event.type !== 'signOutPressed') return;
    void this.session.signOut();
  }
}
