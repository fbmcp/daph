// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, Injectable } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { parseJsonField } from './config-schema';

export interface NodeState {
  /** Whether the node is open without a click, as its inputs say. */
  openByDefault: boolean;
  /** What the user's click chose; null: as the default says. */
  openPicked: boolean | null;
  /** The JSON being typed; null: the value as it is. */
  draft: string | null;
  jsonError: string | null;
}

export type NodeEvent =
  | { type: 'inputsChanged'; openByDefault: boolean }
  | { type: 'openToggled' }
  | { type: 'jsonTyped'; text: string }
  | { type: 'jsonLeft' };

/** One field of the config form. */
@Injectable()
export class ConfigNodeBloc extends Bloc<NodeEvent, NodeState> {
  readonly open = computed(() => this.state().openPicked ?? this.state().openByDefault);
  readonly draft = computed(() => this.state().draft);
  readonly jsonError = computed(() => this.state().jsonError);

  constructor() {
    super({ openByDefault: false, openPicked: null, draft: null, jsonError: null });
  }

  protected reduce(state: NodeState, event: NodeEvent): NodeState {
    switch (event.type) {
      case 'inputsChanged':
        // The click wins until what it was made over changes.
        return event.openByDefault === state.openByDefault
          ? state
          : { ...state, openByDefault: event.openByDefault, openPicked: null };
      case 'openToggled':
        return { ...state, openPicked: !(state.openPicked ?? state.openByDefault) };
      case 'jsonTyped':
        return { ...state, draft: event.text, jsonError: parseJsonField(event.text).error ?? null };
      case 'jsonLeft':
        return { ...state, draft: null };
    }
  }
}
