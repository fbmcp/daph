// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { houseProblem, HousesRepository } from '../data/houses.repository';
import type { MaintenanceTask } from '../data/models/houses';
import { Editor, EditorEvent, isEditorEvent, reduceEditor } from './editor';
import { draftProblem, taskDraft } from './drafts';
import { doneInput, taskInput } from './inputs';
import { addDays, day } from './words';
import { DONE_DAYS, taskGroups } from './tasks';

export interface HousesTasksState {
  /** Its draft also holds the house, as `house`. */
  editor: Editor | null;
  /** The last thing done, or why it failed. */
  message: { ok: boolean; text: string } | null;
  /** The task whose comments are open. */
  comments: string | null;
}

export type HousesTasksEvent =
  | { type: 'addPressed'; houseId: string }
  | { type: 'editPressed'; task: MaintenanceTask }
  | { type: 'savePressed' }
  | { type: 'deletePressed'; houseId: string; id: string }
  | { type: 'markDonePressed'; task: MaintenanceTask }
  | { type: 'commentsToggled'; taskId: string }
  | { type: 'refreshPressed' }
  | { type: 'written'; ok: boolean; text: string }
  | EditorEvent;

const today = (): string => new Date().toISOString().slice(0, 10);

/** The maintenance of all houses, and the form on it. */
@Injectable()
export class HousesTasksBloc extends Bloc<HousesTasksEvent, HousesTasksState> {
  private readonly repo = inject(HousesRepository);

  /** The houses' names and currencies, and the data clock's today. */
  readonly summary = resource({ loader: () => this.repo.summary() });
  readonly asOf = computed(() => (this.summary.hasValue() ? this.summary.value().asOf : undefined));
  readonly tasks = resource({
    params: () => this.asOf(),
    loader: ({ params }) => this.repo.allMaintenance(addDays(params, -DONE_DAYS)),
  });
  readonly groups = computed(() =>
    this.tasks.hasValue() ? taskGroups(this.tasks.value(), this.asOf() ?? today()) : null,
  );
  readonly houses = computed(
    () =>
      new Map((this.summary.hasValue() ? this.summary.value().houses : []).map((h) => [h.id, h])),
  );

  constructor() {
    super({ editor: null, message: null, comments: null });
  }

  protected reduce(state: HousesTasksState, event: HousesTasksEvent): HousesTasksState {
    if (isEditorEvent(event)) {
      const editor = reduceEditor(state.editor, event);
      return editor === state.editor ? state : { ...state, editor };
    }
    switch (event.type) {
      case 'addPressed':
      case 'editPressed': {
        const task = event.type === 'editPressed' ? event.task : null;
        const house = event.type === 'editPressed' ? event.task.houseId : event.houseId;
        return {
          ...state,
          message: null,
          editor: {
            kind: 'task',
            id: task?.id ?? null,
            draft: { ...taskDraft(task, today()), house },
            problem: null,
            saving: false,
          },
        };
      }
      case 'deletePressed':
        return { ...state, editor: null };
      case 'commentsToggled':
        return { ...state, comments: state.comments === event.taskId ? null : event.taskId };
      case 'written':
        return { ...state, message: { ok: event.ok, text: event.text } };
      default:
        return state;
    }
  }

  protected override handle(event: HousesTasksEvent, state: HousesTasksState): void {
    switch (event.type) {
      case 'savePressed':
        void this.save(state.editor);
        break;
      case 'deletePressed':
        void this.write(async () => {
          await this.repo.deleteMaintenance(event.houseId, event.id);
          return 'The task is deleted.';
        });
        break;
      case 'markDonePressed': {
        const { task } = event;
        void this.write(async () => {
          const { next } = await this.repo.saveMaintenance(
            task.houseId,
            task.id,
            doneInput(task, today()),
          );
          return (
            `“${task.title}” is done.` + (next ? ` The next one is due ${day(next.dueDate)}.` : '')
          );
        });
        break;
      }
      case 'written':
        if (event.ok) this.tasks.reload();
        break;
      case 'refreshPressed':
        this.summary.reload();
        this.tasks.reload();
        break;
    }
  }

  private async save(ed: Editor | null): Promise<void> {
    if (!ed || ed.saving) return;
    const houseId = String(ed.draft['house']);
    const problem = houseId ? draftProblem('task', ed.draft) : 'Pick a house.';
    if (problem) return this.add({ type: 'saveFailed', problem });
    this.add({ type: 'saveStarted' });
    try {
      const { next } = await this.repo.saveMaintenance(houseId, ed.id, taskInput(ed.draft));
      this.add({ type: 'editorClosed' });
      this.add({
        type: 'written',
        ok: true,
        text: 'The task is saved.' + (next ? ` The next one is due ${day(next.dueDate)}.` : ''),
      });
    } catch (e) {
      this.add({ type: 'saveFailed', problem: houseProblem(e, 'The task could not be saved') });
    }
  }

  private async write(call: () => Promise<string>): Promise<void> {
    try {
      this.add({ type: 'written', ok: true, text: await call() });
    } catch (e) {
      this.add({ type: 'written', ok: false, text: houseProblem(e, 'It could not be saved') });
    }
  }
}
