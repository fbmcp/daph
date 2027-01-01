// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The open form of a page, as part of its BLoC's state: which record, its draft, and how saving went.

import type { StayContactInput } from '../data/models/houses';
import { contactDraft } from './drafts';
import { Draft, EditorKind } from './fields';

/** `K`: what the page's forms are about; those of a house, unless it says otherwise. */
export interface Editor<K extends string = EditorKind> {
  kind: K;
  /** Null: a new record. */
  id: string | null;
  draft: Draft;
  problem: string | null;
  saving: boolean;
}

export type EditorEvent<K extends string = EditorKind> =
  | { type: 'editorOpened'; kind: K; id: string | null; draft: Draft }
  | { type: 'fieldChanged'; key: string; value: string | boolean }
  /** The contact details of the stay `id` came, maybe after its form was opened. */
  | { type: 'contactRead'; id: string; contact: StayContactInput }
  | { type: 'editorClosed' }
  | { type: 'saveStarted' }
  | { type: 'saveFailed'; problem: string };

/** The editor after an event; the same object when the event changes nothing. */
export function reduceEditor<K extends string>(
  editor: Editor<K> | null,
  event: EditorEvent<K>,
): Editor<K> | null {
  switch (event.type) {
    case 'editorOpened':
      return { kind: event.kind, id: event.id, draft: event.draft, problem: null, saving: false };
    case 'editorClosed':
      return null;
    case 'fieldChanged':
      return editor
        ? { ...editor, draft: { ...editor.draft, [event.key]: event.value }, problem: null }
        : editor;
    case 'contactRead':
      return editor && editor.id === event.id && !('phone' in editor.draft)
        ? { ...editor, draft: { ...editor.draft, ...contactDraft(event.contact) } }
        : editor;
    case 'saveStarted':
      return editor ? { ...editor, saving: true, problem: null } : editor;
    case 'saveFailed':
      return editor ? { ...editor, saving: false, problem: event.problem } : editor;
  }
}

export const isEditorEvent = <K extends string = EditorKind>(e: {
  type: string;
}): e is EditorEvent<K> =>
  [
    'editorOpened',
    'fieldChanged',
    'contactRead',
    'editorClosed',
    'saveStarted',
    'saveFailed',
  ].includes(e.type);
