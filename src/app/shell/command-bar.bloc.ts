// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, Injector, resource } from '@angular/core';
import { Router } from '@angular/router';
import { AssistService } from '../ai/assist';
import { AssignedStore } from '../assigned/assigned-store';
import { Bloc } from '../core/bloc/bloc';
import { guestMessages, ownHousesPortal, PORTAL_CONFIG, sharedHouses } from '../core/config';
import { Access } from '../core/access';
import { cap, WORDS } from '../core/words';
import { HousesRepository } from '../data/houses.repository';
import { SandboxService } from '../sandbox/sandbox-service';
import { administrationGroups, mySettings } from '../settings/settings-menu';
import { marketLink } from '../workspaces/shared/market';
import { PRESET_META } from '../workspaces/shared/workspace-resolver';
import { WorkspaceStore } from '../workspaces/shared/workspace-store';
import { houseHint, houseText, matches, personHint } from './people';

/** How many houses, and how many guests and tenants, one search lists. */
const MOST = 8;

/** One line of the command bar: a place to go. */
export interface Command {
  readonly id: string;
  /** The group it is listed under. */
  readonly group:
    | 'Houses'
    | 'Guests and tenants'
    | 'Pages'
    | 'Market'
    | 'Workspaces'
    | 'Go to'
    | 'Settings'
    | 'Administration';
  readonly label: string;
  /** A short grey note after the label. */
  readonly hint: string;
  /** Where it goes. */
  readonly link: readonly string[];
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

const opened = (s: CommandBarState): CommandBarState => ({
  open: true,
  opens: s.opens + 1,
  query: '',
  active: 0,
});

/**
 * The command bar (Cmd-K): one box to jump to any workspace, board or settings page.
 * Root-provided, so the top bar's button and the global shortcut open the same bar.
 */
@Injectable({ providedIn: 'root' })
export class CommandBarBloc extends Bloc<CommandBarEvent, CommandBarState> {
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly assist = inject(AssistService);
  private readonly access = inject(Access);
  private readonly words = inject(WORDS);
  private readonly sandbox = inject(SandboxService);
  private readonly workspaces = inject(WorkspaceStore).workspaces;
  private readonly helps = inject(AssignedStore).helps;

  /** The user's houses come first, and the workspaces are the market. */
  private readonly config = inject(PORTAL_CONFIG);
  readonly ownHouses = ownHousesPortal(this.config);
  private readonly hasMessages = guestMessages(this.config);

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
      const pages = [
        page('home', 'Home', 'What needs you'),
        page('houses', 'Houses', 'Guests, tenants and figures'),
        page('calendar', 'Calendar', 'All houses'),
        page('financials', 'Financials', 'Your money: rents, income and costs'),
        page('tasks', 'Tasks', 'Repairs, checks and cleaning'),
        ...(this.hasMessages ? [page('messages', 'Messages', 'What guests write to you')] : []),
        page('reviews', 'Reviews', 'What guests say'),
      ];
      list.push(...pages.filter((p) => this.access.opens(p.link)));
      if (this.helps())
        list.push(page('assigned', 'My work', 'At the houses of others that you help with'));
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
    const market: Command[] = [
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
    ];
    list.push(...market.filter((m) => this.access.opens(m.link)));
    if (this.access.opens('/runs'))
      list.push({
        id: 'runs',
        group: this.ownHouses ? 'Market' : 'Go to',
        label: cap(this.words.runs),
        hint: 'What was read, and when',
        link: ['/runs'],
      });
    if (this.access.opens('/administration/workflows/new'))
      list.push({
        id: 'ingest',
        group: this.ownHouses ? 'Administration' : 'Go to',
        label: this.words.addSource,
        hint: 'New ' + this.words.workflow,
        link: ['/administration/workflows/new'],
      });
    const people = sharedHouses(this.config) && this.access.opens('/settings/people');
    for (const s of mySettings(people))
      list.push({
        id: 'settings:' + s.path,
        group: 'Settings',
        label: s.label,
        hint: 'Settings',
        link: ['/settings', s.path],
      });
    const administration = administrationGroups(
      {
        opens: (path) => this.access.opens(path),
        sandbox: this.sandbox.visible(),
        ai: this.assist.configured,
        guests: ownHousesPortal(this.config),
        incidents: this.config.incidentsUrl !== '',
        accounts: this.config.accountsUrl !== '',
      },
      this.words,
    ).flatMap((g) => g.links);
    for (const s of administration)
      list.push({
        id: 'administration:' + s.path,
        group: 'Administration',
        label: s.label,
        hint: 'Administration',
        link: ['/administration', s.path],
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
   * What the bar lists for the current query: the user's houses, guests and tenants, then the pages. With nothing
   * typed, the pages of the houses come before the houses.
   */
  readonly commands = computed<Command[]>(() => {
    const q = this.state().query.trim();
    const found = q
      ? this.places().filter((c) => matches(c.label + ' ' + c.hint + ' ' + c.group, q))
      : this.places();
    const pages = found.slice(0, 40);
    if (q) return [...this.houses(), ...this.people(), ...pages];
    const first = pages.filter((c) => c.group === 'Pages');
    return [...first, ...this.houses(), ...pages.filter((c) => c.group !== 'Pages')];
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
    void this.router.navigate(
      cmd.link as string[],
      cmd.query ? { queryParams: cmd.query } : undefined,
    );
  }
}
