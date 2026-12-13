// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The open form of a page, as part of its BLoC's state: which record, its draft, and how saving went.

import { Draft, EditorKind } from './houses-model';

export interface Editor {
  kind: EditorKind;
  /** Null: a new record. */
  id: string | null;
  draft: Draft;
  problem: string | null;
  saving: boolean;
}

export type EditorEvent =
  | { type: 'editorOpened'; kind: EditorKind; id: string | null; draft: Draft }
  | { type: 'fieldChanged'; key: string; value: string | boolean }
  | { type: 'editorClosed' }
  | { type: 'saveStarted' }
  | { type: 'saveFailed'; problem: string };

/** The editor after an event; the same object when the event changes nothing. */
export function reduceEditor(editor: Editor | null, event: EditorEvent): Editor | null {
  switch (event.type) {
    case 'editorOpened':
      return { kind: event.kind, id: event.id, draft: event.draft, problem: null, saving: false };
    case 'editorClosed':
      return null;
    case 'fieldChanged':
      return editor
        ? { ...editor, draft: { ...editor.draft, [event.key]: event.value }, problem: null }
        : editor;
    case 'saveStarted':
      return editor ? { ...editor, saving: true, problem: null } : editor;
    case 'saveFailed':
      return editor ? { ...editor, saving: false, problem: event.problem } : editor;
  }
}

export const isEditorEvent = (e: { type: string }): e is EditorEvent =>
  ['editorOpened', 'fieldChanged', 'editorClosed', 'saveStarted', 'saveFailed'].includes(e.type);
