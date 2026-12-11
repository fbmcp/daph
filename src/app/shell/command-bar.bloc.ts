// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, Injector } from '@angular/core';
import { Router } from '@angular/router';
import { AssistService } from '../ai/assist';
import { AskPanel } from '../ai/ask-panel';
import { readSaved } from '../ai/saved-questions';
import { Bloc } from '../core/bloc/bloc';
import { Me } from '../core/me';
import { SandboxService } from '../sandbox/sandbox-service';
import { PRESET_META } from '../workspaces/shared/workspace-resolver';
import { WorkspaceStore } from '../workspaces/shared/workspace-store';

/** One line of the command bar: a place to go, or a question for the assistant. */
export interface Command {
  readonly id: string;
  /** The group it is listed under. */
  readonly group: 'Ask' | 'Workspaces' | 'Go to' | 'Settings';
  readonly label: string;
  /** A short grey note after the label. */
  readonly hint: string;
  /** Where it goes; null for a question. */
  readonly link: readonly string[] | null;
}

export interface CommandBarState {
  open: boolean;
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

/** Settings pages, with the same visibility as the settings menu: `admin` for admins, `operator` for operators. */
const SETTINGS: readonly {
  path: string;
  label: string;
  admin?: boolean;
  ai?: boolean;
  operator?: boolean;
}[] = [
  { path: 'workflows', label: 'Workflows' },
  { path: 'groups', label: 'Groups' },
  { path: 'runs', label: 'Runs' },
  { path: 'agents', label: 'Agents' },
  { path: 'sandbox', label: 'Sandbox', operator: true },
  { path: 'activity', label: 'Activity' },
  { path: 'audit', label: 'Audit trail', admin: true },
  { path: 'usage', label: 'Usage', admin: true },
  { path: 'licenses', label: 'Licenses' },
  { path: 'ai-model', label: 'AI model', ai: true },
  { path: 'appearance', label: 'Appearance' },
];

/** Whether every word of the query is in the text, in any order. */
export function matches(text: string, query: string): boolean {
  const hay = text.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}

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
  private readonly sandbox = inject(SandboxService);
  private readonly workspaces = inject(WorkspaceStore).workspaces;

  readonly open = computed(() => this.state().open);
  readonly query = computed(() => this.state().query);
  readonly active = computed(() => this.state().active);

  /** Every place the bar can go to, before filtering. */
  private readonly places = computed<Command[]>(() => {
    const admin = this.me.isAdmin();
    const list: Command[] = [];
    for (const ws of this.workspaces()) {
      const preset = PRESET_META[ws.preset]?.label ?? ws.preset;
      list.push({
        id: 'ws:' + ws.slug,
        group: 'Workspaces',
        label: ws.title,
        hint: preset,
        link: ['/w', ws.slug],
      });
      list.push({
        id: 'wb:' + ws.slug,
        group: 'Workspaces',
        label: ws.title + ' · Workbench',
        hint: 'Slice and dice',
        link: ['/w', ws.slug, 'workbench'],
      });
    }
    list.push(
      { id: 'home', group: 'Go to', label: 'Home', hint: 'All workspaces', link: ['/workspaces'] },
      {
        id: 'boards',
        group: 'Go to',
        label: 'Custom boards',
        hint: 'Your dashboards',
        link: ['/dashboards'],
      },
      {
        id: 'reports',
        group: 'Go to',
        label: 'Reports',
        hint: 'PDF and Word reports',
        link: ['/reports'],
      },
    );
    if (this.me.canChangeWorkflows()) {
      list.push({
        id: 'ingest',
        group: 'Go to',
        label: 'Set up data ingestion',
        hint: 'New workflow',
        link: ['/settings/workflows/new'],
      });
    }
    for (const s of SETTINGS) {
      if (s.admin && !admin) continue;
      if (s.ai && !this.assist.configured) continue;
      if (s.operator && !this.sandbox.visible()) continue;
      list.push({
        id: 'settings:' + s.path,
        group: 'Settings',
        label: s.label,
        hint: 'Settings',
        link: ['/settings', s.path],
      });
    }
    return list;
  });

  /** What the bar lists for the current query: the question first, when the assistant is on. */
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
      this.assist.available() && this.state().open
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
    return [...ask, ...saved, ...found.slice(0, 40)];
  });

  constructor() {
    super({ open: false, query: '', active: 0 });
  }

  protected reduce(state: CommandBarState, event: CommandBarEvent): CommandBarState {
    switch (event.type) {
      case 'opened':
        return state.open ? state : { open: true, query: '', active: 0 };
      case 'closed':
      case 'picked':
        return state.open ? { ...state, open: false } : state;
      case 'toggled':
        return state.open ? { ...state, open: false } : { open: true, query: '', active: 0 };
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
      void this.router.navigate(cmd.link as string[]);
      return;
    }
    // A question: in a workspace, its own chat answers it, in the page's scope. Anywhere else, the chat beside the
    // custom boards does. The chat's code loads only now, so it stays out of the first download.
    const panel = this.injector.get(AskPanel);
    void (this.router.url.startsWith('/w/') ? panel.ask(cmd.label) : panel.askOnBoards(cmd.label));
  }
}
