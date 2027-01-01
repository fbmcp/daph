// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { houseProblem } from '../data/houses.repository';
import type { HouseCode } from '../data/models/team';
import { TeamRepository } from '../data/team.repository';
import { fieldProblem, str } from './drafts';
import { Editor, EditorEvent, isEditorEvent, reduceEditor } from './editor';
import type { FieldSpec } from './fields';

export interface HouseCodesState {
  houseId: string | null;
  editor: Editor<'code'> | null;
  /** The code that is readable on screen. */
  shown: string | null;
  problem: string | null;
}

export type HouseCodesEvent =
  | { type: 'opened'; houseId: string }
  | { type: 'shownToggled'; id: string }
  | { type: 'editPressed'; code: HouseCode | null }
  | { type: 'savePressed' }
  | { type: 'deletePressed'; id: string }
  | { type: 'retryPressed' }
  | { type: 'written' }
  | { type: 'failed'; problem: string }
  | EditorEvent<'code'>;

/** The codes of one house. */
@Injectable()
export class HouseCodesBloc extends Bloc<HouseCodesEvent, HouseCodesState> {
  private readonly team = inject(TeamRepository);

  readonly fields: readonly FieldSpec[] = [
    {
      key: 'label',
      label: 'What it opens',
      type: 'text',
      required: true,
      wide: true,
      hint: 'Such as: Front door.',
    },
    { key: 'code', label: 'Code', type: 'text', required: true, wide: true },
  ];

  readonly codes = resource({
    params: () => this.state().houseId ?? undefined,
    loader: ({ params }) => this.team.codes(params),
  });

  constructor() {
    super({ houseId: null, editor: null, shown: null, problem: null });
  }

  protected reduce(state: HouseCodesState, event: HouseCodesEvent): HouseCodesState {
    if (isEditorEvent<'code'>(event)) {
      const editor = reduceEditor(state.editor, event);
      return editor === state.editor ? state : { ...state, editor };
    }
    switch (event.type) {
      case 'opened':
        return event.houseId === state.houseId
          ? state
          : { houseId: event.houseId, editor: null, shown: null, problem: null };
      case 'shownToggled':
        return { ...state, shown: state.shown === event.id ? null : event.id };
      case 'editPressed':
        return {
          ...state,
          problem: null,
          editor: {
            kind: 'code',
            id: event.code?.id ?? null,
            draft: { label: event.code?.label ?? '', code: event.code?.code ?? '' },
            problem: null,
            saving: false,
          },
        };
      case 'deletePressed':
        return { ...state, editor: null };
      case 'failed':
        return { ...state, problem: event.problem };
      default:
        return state;
    }
  }

  protected override handle(event: HouseCodesEvent, state: HouseCodesState): void {
    switch (event.type) {
      case 'savePressed':
        void this.save(state);
        break;
      case 'deletePressed':
        if (state.houseId)
          this.team.deleteCode(state.houseId, event.id).then(
            () => this.add({ type: 'written' }),
            (e: unknown) =>
              this.add({ type: 'failed', problem: houseProblem(e, 'It could not be deleted') }),
          );
        break;
      case 'retryPressed':
      case 'written':
        this.codes.reload();
        break;
    }
  }

  private async save({ houseId, editor: ed }: HouseCodesState): Promise<void> {
    if (!houseId || !ed || ed.saving) return;
    const problem = fieldProblem(this.fields, ed.draft);
    if (problem) return this.add({ type: 'saveFailed', problem });
    this.add({ type: 'saveStarted' });
    try {
      const code = { label: str(ed.draft, 'label'), code: str(ed.draft, 'code') };
      await this.team.saveCode(houseId, ed.id, code);
      this.add({ type: 'editorClosed' });
      this.add({ type: 'written' });
    } catch (e) {
      this.add({ type: 'saveFailed', problem: houseProblem(e, 'It could not be saved') });
    }
  }
}
