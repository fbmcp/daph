// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable, resource } from '@angular/core';
import { Router } from '@angular/router';
import { Bloc } from '../core/bloc/bloc';
import { houseProblem, HousesRepository } from '../data/houses.repository';
import { Editor, EditorEvent, isEditorEvent, reduceEditor } from './editor';
import { draftProblem, houseDraft, houseInput } from './houses-model';

export interface MyHousesState {
  /** The workspace the page belongs to, for links to a house. */
  slug: string;
  editor: Editor | null;
}

export type MyHousesEvent =
  | { type: 'opened'; slug: string }
  | { type: 'addPressed' }
  | { type: 'savePressed' }
  | { type: 'refreshPressed' }
  | EditorEvent;

/** My houses: the portfolio's figures and timeline, each house's card, and adding a house. */
@Injectable()
export class MyHousesBloc extends Bloc<MyHousesEvent, MyHousesState> {
  private readonly repo = inject(HousesRepository);
  private readonly router = inject(Router);

  readonly summary = resource({ loader: () => this.repo.summary() });
  readonly archived = resource({ loader: () => this.repo.houses(true) });

  constructor() {
    super({ slug: '', editor: null });
  }

  protected reduce(state: MyHousesState, event: MyHousesEvent): MyHousesState {
    if (isEditorEvent(event)) {
      const editor = reduceEditor(state.editor, event);
      return editor === state.editor ? state : { ...state, editor };
    }
    switch (event.type) {
      case 'opened':
        return event.slug === state.slug ? state : { ...state, slug: event.slug };
      case 'addPressed':
        return {
          ...state,
          editor: {
            kind: 'house',
            id: null,
            draft: houseDraft(null),
            problem: null,
            saving: false,
          },
        };
      default:
        return state;
    }
  }

  protected override handle(event: MyHousesEvent, state: MyHousesState): void {
    if (event.type === 'savePressed') void this.save(state);
    if (event.type === 'refreshPressed') {
      void this.repo.summary(true).then(() => this.summary.reload());
      this.archived.reload();
    }
  }

  private async save(state: MyHousesState): Promise<void> {
    const ed = state.editor;
    if (!ed || ed.saving) return;
    const problem = draftProblem('house', ed.draft);
    if (problem) return this.add({ type: 'saveFailed', problem });
    this.add({ type: 'saveStarted' });
    try {
      const house = await this.repo.saveHouse(null, houseInput(ed.draft));
      this.add({ type: 'editorClosed' });
      void this.router.navigate(['/w', state.slug, 'houses', house.id]);
    } catch (e) {
      this.add({ type: 'saveFailed', problem: houseProblem(e, 'The house could not be saved') });
    }
  }
}
