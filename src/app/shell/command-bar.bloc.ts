// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, Injector, resource } from '@angular/core';
import { Router } from '@angular/router';
import { AssistService } from '../ai/assist';
import { AskPanel } from '../ai/ask-panel';
import { HouseQuestions } from '../ai/house-questions';
import { readSaved } from '../ai/saved-questions';
import { Bloc } from '../core/bloc/bloc';
import { ownHousesPortal, PORTAL_CONFIG } from '../core/config';
import { Me } from '../core/me';
import { WORDS } from '../core/words';
import { HousesRepository } from '../data/houses.repository';
import { SandboxService } from '../sandbox/sandbox-service';
import { settingsGroups } from '../settings/settings-menu';
import { marketLink } from '../workspaces/shared/market';
import { PRESET_META } from '../workspaces/shared/workspace-resolver';
import { WorkspaceStore } from '../workspaces/shared/workspace-store';
import { houseHint, houseText, matches, personHint } from './people';

/** How many houses, and how many guests and tenants, one search lists. */
const MOST = 8;

/** One line of the command bar: a place to go, or a question for the assistant. */
export interface Command {
  readonly id: string;
  /** The group it is listed under. */
  readonly group:
    | 'Ask'
    | 'Houses'
    | 'Guests and tenants'
    | 'Pages'
    | 'Market'
    | 'Workspaces'
    | 'Go to'
    | 'Settings';
  readonly label: string;
  /** A short grey note after the label. */
  readonly hint: string;
  /** Where it goes; null for a question. */
  readonly link: readonly string[] | null;
  readonly query?: Record<string, string>;
}

export interface CommandBarState {
  open: boolean;
  /** How often it was opened: each time, the lists are read again. */
  opens: number;
  query: string;
  /** The highlighted line, as an index into the filtered list. */
  active: number;
}

export type CommandBarEvent =
  | { type: 'opened' }
  | { type: 'closed' }
  | { type: 'toggled' }
  | { type: 'typed'; query: string }
  | { type: 'moved'; by: number }
  | { type: 'hovered'; index: number }
  | { type: 'picked'; index?: number };

/** The pages whose questions are about the market. */
const MARKET = /^\/(market|w|dashboards|reports)([/?#]|$)/;

const opened = (s: CommandBarState): CommandBarState => ({
  open: true,
  opens: s.opens + 1,
  query: '',
  active: 0,
});

/**
 * The command bar (Cmd-K): one box to jump to any workspace, board or settings page, or to ask the assistant.
 * Root-provided, so the top bar's button and the global shortcut open the same bar.
 */
@Injectable({ providedIn: 'root' })
export class CommandBarBloc extends Bloc<CommandBarEvent, CommandBarState> {
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly assist = inject(AssistService);
  private readonly me = inject(Me);
  private readonly houseQuestions = inject(HouseQuestions);
  private readonly words = inject(WORDS);
  private readonly sandbox = inject(SandboxService);
  private readonly workspaces = inject(WorkspaceStore).workspaces;

  /** The user's houses come first, and the workspaces are the market. */
  private readonly config = inject(PORTAL_CONFIG);
  readonly ownHouses = ownHousesPortal(this.config);

  /** The user's houses, guests and tenants: read each time the bar opens, so a new booking is found. */
  private readonly mine = resource({
    // Not by `open`: picking a line closes the bar, and the line must still be there to go to.
    params: () => (this.ownHouses && this.state().opens) || undefined,
    loader: async () => {
      const repo = this.injector.get(HousesRepository);
      const [houses, people] = await Promise.all([repo.houses(false), repo.people()]);
      return { houses, people };
    },
  });
  readonly searching = computed(() => this.mine.isLoading());
  readonly searchFailed = computed(() => !!this.mine.error());

  readonly open = computed(() => this.state().open);
  readonly query = computed(() => this.state().query);
  readonly active = computed(() => this.state().active);

  /** Every place the bar can go to, before filtering. */
  private readonly places = computed<Command[]>(() => {
    const list: Command[] = [];
    if (this.ownHouses) {
      const page = (id: string, label: string, hint: string): Command => ({
        id,
        group: 'Pages',
        label,
        hint,
        link: ['/' + id],
      });
      list.push(
        page('home', 'Home', 'What needs you'),
        page('houses', 'Houses', 'Guests, tenants and figures'),
        page('calendar', 'Calendar', 'All houses'),
        page('money', 'Money', 'Rents, income and costs'),
        page('tasks', 'Tasks', 'Repairs, checks and cleaning'),
        page('reviews', 'Reviews', 'What guests say'),
      );
    }
    for (const ws of this.workspaces()) {
      const preset = PRESET_META[ws.preset]?.label ?? ws.preset;
      list.push({
        id: 'ws:' + ws.slug,
        group: this.ownHouses ? 'Market' : 'Workspaces',
        label: ws.title,
        hint: this.ownHouses ? 'Market prices' : preset,
        link: this.ownHouses ? marketLink(ws) : ['/w', ws.slug],
      });
    }
    if (!this.ownHouses)
      list.push({
        id: 'home',
        group: 'Go to',
        label: 'Home',
        hint: 'All workspaces',
        link: ['/home'],
      });
    list.push(
      {
        id: 'boards',
        group: this.ownHouses ? 'Market' : 'Go to',
        label: 'Custom boards',
        hint: 'Your dashboards',
        link: ['/dashboards'],
      },
      {
        id: 'reports',
        group: this.ownHouses ? 'Market' : 'Go to',
        label: 'Reports',
        hint: 'PDF and Word reports',
        link: ['/reports'],
      },
    );
    if (this.me.canChangeWorkflows()) {
      list.push({
        id: 'ingest',
        group: this.ownHouses ? 'Settings' : 'Go to',
        label: this.words.addSource,
        hint: 'New ' + this.words.workflow,
        link: ['/settings/workflows/new'],
      });
    }
    const pages = settingsGroups(
      {
        sandbox: this.sandbox.visible(),
        admin: this.me.isAdmin(),
        operator: this.me.canChangeWorkflows(),
        ai: this.assist.configured,
        incidents: this.config.incidentsUrl !== '',
        ownHouses: this.ownHouses,
        separateUsers: this.config.separateUsers,
      },
      this.words,
    ).flatMap((g) => g.links);
    for (const s of pages)
      list.push({
        id: 'settings:' + s.path,
        group: 'Settings',
        label: s.label,
        hint: 'Settings',
        link: ['/settings', s.path],
      });
    return list;
  });

  private readonly houses = computed<Command[]>(() => {
    const q = this.state().query.trim();
    const mine = this.mine.hasValue() ? this.mine.value() : null;
    return (mine?.houses ?? [])
      .filter((h) => !q || matches(houseText(h), q))
      .slice(0, MOST)
      .map((h) => ({
        id: 'house:' + h.id,
        group: 'Houses' as const,
        label: h.name,
        hint: houseHint(h),
        link: ['/houses', h.id],
      }));
  });

  /** Guests and tenants, by their own name only: the name of a house would list everyone who ever stayed in it. */
  private readonly people = computed<Command[]>(() => {
    const q = this.state().query.trim();
    const mine = this.mine.hasValue() ? this.mine.value() : null;
    if (!q || !mine) return [];
    const names = new Map(mine.houses.map((h) => [h.id, h.name]));
    return mine.people
      .filter((p) => matches(p.name, q))
      .slice(0, MOST)
      .map((p) => ({
        id: 'person:' + p.id,
        group: 'Guests and tenants' as const,
        label: p.name,
        hint: personHint(p, names.get(p.houseId) ?? ''),
        link: ['/houses', p.houseId],
        query: { tab: 'bookings' },
      }));
  });

  /**
   * What the bar lists for the current query: the user's houses, guests and tenants, then the question when the
   * assistant is on, then the pages. With nothing typed, the pages of the houses come before the houses.
   */
  readonly commands = computed<Command[]>(() => {
    const q = this.state().query.trim();
    const found = q
      ? this.places().filter((c) => matches(c.label + ' ' + c.hint + ' ' + c.group, q))
      : this.places();
    const ask: Command[] =
      q && this.assist.available()
        ? [{ id: 'ask', group: 'Ask', label: q, hint: 'Ask the assistant', link: null }]
        : [];
    // The questions the user saved in the chat, read when the bar opens.
    const saved: Command[] =
      this.assist.available() && this.state().opens
        ? readSaved()
            .filter((s) => !q || matches(s, q))
            .slice(0, 5)
            .map((s, i) => ({
              id: 'saved-' + i,
              group: 'Ask',
              label: s,
              hint: 'Saved question',
              link: null,
            }))
        : [];
    const pages = found.slice(0, 40);
    if (q) return [...this.houses(), ...this.people(), ...ask, ...saved, ...pages];
    const first = pages.filter((c) => c.group === 'Pages');
    return [...saved, ...first, ...this.houses(), ...pages.filter((c) => c.group !== 'Pages')];
  });

  constructor() {
    super({ open: false, opens: 0, query: '', active: 0 });
  }

  protected reduce(state: CommandBarState, event: CommandBarEvent): CommandBarState {
    switch (event.type) {
      case 'opened':
        return state.open ? state : opened(state);
      case 'closed':
      case 'picked':
        return state.open ? { ...state, open: false } : state;
      case 'toggled':
        return state.open ? { ...state, open: false } : opened(state);
      case 'typed':
        return { ...state, query: event.query, active: 0 };
      case 'moved': {
        const n = this.commands().length;
        if (!n) return state;
        return { ...state, active: (state.active + event.by + n) % n };
      }
      case 'hovered':
        return state.active === event.index ? state : { ...state, active: event.index };
    }
  }

  protected override handle(event: CommandBarEvent, state: CommandBarState): void {
    if (event.type !== 'picked') return;
    const cmd = this.commands()[event.index ?? state.active];
    if (!cmd) return;
    if (cmd.link) {
      void this.router.navigate(
        cmd.link as string[],
        cmd.query ? { queryParams: cmd.query } : undefined,
      );
      return;
    }
    // A question about the houses goes to their chat, unless a page of the market is showing.
    if (this.houseQuestions.possible() && !MARKET.test(this.router.url)) {
      void this.houseQuestions.ask(cmd.label);
      return;
    }
    // A question: in a workspace, its own chat answers it, in the page's scope. Anywhere else, the chat beside the
    // custom boards does. The chat's code loads only now, so it stays out of the first download.
    const panel = this.injector.get(AskPanel);
    void (this.router.url.startsWith('/w/') ? panel.ask(cmd.label) : panel.askOnBoards(cmd.label));
  }
}
