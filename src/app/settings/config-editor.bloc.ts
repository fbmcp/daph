// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, Injectable } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { Schema } from './config-schema';

export interface EditorState {
  mode: 'form' | 'json';
  /** fbmcp-w's workflow schema; null until it is loaded. */
  schema: Schema | null;
}

export type EditorEvent =
  { type: 'modePicked'; mode: EditorState['mode'] } | { type: 'schemaLoaded'; schema: Schema };

@Injectable()
export class ConfigEditorBloc extends Bloc<EditorEvent, EditorState> {
  readonly mode = computed(() => this.state().mode);
  readonly schema = computed(() => this.state().schema);

  constructor() {
    super({ mode: 'form', schema: null });
    // Loaded when the editor first shows: it is 35 KB.
    void import('./workflow.schema.json').then((m) =>
      this.add({ type: 'schemaLoaded', schema: m.default as unknown as Schema }),
    );
  }

  protected reduce(state: EditorState, event: EditorEvent): EditorState {
    return event.type === 'modePicked'
      ? { ...state, mode: event.mode }
      : { ...state, schema: event.schema };
  }
}
