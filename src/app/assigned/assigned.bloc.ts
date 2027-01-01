// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { AssignedRepository } from '../data/assigned.repository';
import { houseProblem } from '../data/houses.repository';
import type {
  AssignedContact,
  AssignedHouse,
  AssignedTaskInput,
  ProblemInput,
} from '../data/models/assigned';
import { fieldProblem, str } from '../houses/drafts';
import { Editor, EditorEvent, isEditorEvent, reduceEditor } from '../houses/editor';
import { Draft, FIELDS, FieldSpec } from '../houses/fields';
import { firstHouse, houseField } from '../houses/tasks';
import { addDays } from '../houses/words';
import { AHEAD_DAYS, BACK_DAYS, cleaningGroups, localToday, STAY_DAYS } from './assigned-model';
import { AssignedStore } from './assigned-store';

export type AssignedForm = 'task' | 'problem';

/** What was asked for one by one: the contact of a stay, or a code. */
type Asked<T> = Readonly<Record<string, T | 'loading' | undefined>>;

export interface AssignedState {
  editor: Editor<AssignedForm> | null;
  message: { ok: boolean; text: string } | null;
  contacts: Asked<AssignedContact>;
  codes: Asked<{ text: string }>;
  /** The task whose comments are open. */
  comments: string | null;
}

export type AssignedEvent =
  | { type: 'cleanedPressed'; id: string; done: boolean }
  | { type: 'taskDonePressed'; id: string; title: string }
  | { type: 'addTaskPressed' }
  | { type: 'problemPressed'; houseId: string | null }
  | { type: 'savePressed' }
  | { type: 'seenPressed' }
  | { type: 'commentsToggled'; taskId: string }
  | { type: 'contactPressed'; stayId: string }
  | { type: 'contactAnswered'; stayId: string; contact: AssignedContact | undefined }
  | { type: 'codePressed'; id: string }
  | { type: 'codeAnswered'; id: string; code: { text: string } | undefined }
  | { type: 'codeHidden'; id: string }
  | { type: 'refreshPressed' }
  | { type: 'written'; ok: boolean; text: string }
  | EditorEvent<AssignedForm>;

const TASK_KEYS = ['title', 'category', 'priority', 'dueDate', 'vendor', 'notes'];
const TASK_FIELDS = FIELDS.task.filter((f) => TASK_KEYS.includes(f.key));

const PROBLEM_FIELDS: readonly FieldSpec[] = [
  {
    key: 'title',
    label: 'What is wrong',
    type: 'text',
    required: true,
    wide: true,
    hint: 'Such as: The shower drips.',
  },
  { key: 'notes', label: 'More about it', type: 'textarea', wide: true },
  { key: 'urgent', label: 'It cannot wait', type: 'checkbox', wide: true },
];

/** The work of someone who helps with the houses of others. */
@Injectable()
export class AssignedBloc extends Bloc<AssignedEvent, AssignedState> {
  private readonly repo = inject(AssignedRepository);
  private readonly shared = inject(AssignedStore);

  readonly today = localToday();

  readonly houses = this.shared.houses;
  readonly byId = computed(() => new Map(this.list().map((h) => [h.id, h])));
  /** At these the user looks after guests and tasks too. */
  readonly coordinated = computed(() => this.list().filter((h) => h.role === 'coordinator'));
  private readonly any = computed(() => this.list().length > 0 || undefined);
  private readonly coordinates = computed(() => this.coordinated().length > 0 || undefined);
  private readonly opens = computed(() => this.list().some((h) => h.seesCodes) || undefined);

  readonly cleanings = resource({
    params: () => this.any(),
    loader: () =>
      this.repo.cleanings(addDays(this.today, -BACK_DAYS), addDays(this.today, AHEAD_DAYS)),
  });
  readonly groups = computed(() =>
    this.cleanings.hasValue() ? cleaningGroups(this.cleanings.value(), this.today) : null,
  );
  readonly tasks = resource({
    params: () => this.coordinates(),
    loader: () => this.repo.openTasks(),
  });
  readonly stays = resource({
    params: () => this.coordinates(),
    loader: () => this.repo.stays(this.today, addDays(this.today, STAY_DAYS)),
  });
  /** What the codes open. The codes themselves are given out one by one. */
  readonly labels = resource({ params: () => this.opens(), loader: () => this.repo.codes() });
  readonly news = computed(() =>
    (this.shared.notices.hasValue() ? this.shared.notices.value() : []).filter((n) => !n.seen),
  );

  /** The fields of the open form: the house first, where it is not known yet. */
  readonly fields = computed<readonly FieldSpec[]>(() =>
    this.state().editor?.kind === 'task'
      ? [houseField(this.coordinated()), ...TASK_FIELDS]
      : [houseField(this.list()), ...PROBLEM_FIELDS],
  );

  constructor() {
    super({ editor: null, message: null, contacts: {}, codes: {}, comments: null });
    // What the owner changed meanwhile shows when the page opens.
    this.shared.refresh();
  }

  private list(): AssignedHouse[] {
    return this.shared.houses.hasValue() ? this.shared.houses.value() : [];
  }

  protected reduce(state: AssignedState, event: AssignedEvent): AssignedState {
    if (isEditorEvent<AssignedForm>(event)) {
      const editor = reduceEditor(state.editor, event);
      return editor === state.editor ? state : { ...state, editor };
    }
    const open = (kind: AssignedForm, draft: Draft): AssignedState => ({
      ...state,
      message: null,
      editor: { kind, id: null, draft, problem: null, saving: false },
    });
    switch (event.type) {
      case 'addTaskPressed':
        return open('task', {
          house: firstHouse(this.coordinated()),
          title: '',
          category: 'repair',
          priority: 'normal',
          dueDate: this.today,
          vendor: '',
          notes: '',
        });
      case 'problemPressed':
        return open('problem', {
          house: event.houseId ?? firstHouse(this.list()),
          title: '',
          notes: '',
          urgent: false,
        });
      case 'commentsToggled':
        return { ...state, comments: state.comments === event.taskId ? null : event.taskId };
      case 'contactPressed':
        return { ...state, contacts: { ...state.contacts, [event.stayId]: 'loading' } };
      case 'contactAnswered':
        return { ...state, contacts: { ...state.contacts, [event.stayId]: event.contact } };
      case 'codePressed':
        return { ...state, codes: { ...state.codes, [event.id]: 'loading' } };
      case 'codeAnswered':
        return { ...state, codes: { ...state.codes, [event.id]: event.code } };
      case 'codeHidden':
        return { ...state, codes: { ...state.codes, [event.id]: undefined } };
      case 'written':
        return { ...state, message: { ok: event.ok, text: event.text } };
      default:
        return state;
    }
  }

  protected override handle(event: AssignedEvent, state: AssignedState): void {
    switch (event.type) {
      case 'cleanedPressed':
        void this.write(async () => {
          await this.repo.cleaned(event.id, event.done);
          this.cleanings.reload();
          return event.done ? 'The cleaning is done. The owner sees it.' : 'It is open again.';
        });
        break;
      case 'taskDonePressed':
        void this.write(async () => {
          await this.repo.finishTask(event.id);
          this.tasks.reload();
          return `“${event.title}” is done.`;
        });
        break;
      case 'seenPressed': {
        const newest = this.news()[0];
        if (newest)
          void this.repo.seen(newest.createdAt).then(
            () => this.shared.notices.reload(),
            () => this.add({ type: 'written', ok: false, text: 'It could not be saved.' }),
          );
        break;
      }
      case 'contactPressed':
        this.repo.contact(event.stayId).then(
          (contact) => this.add({ type: 'contactAnswered', stayId: event.stayId, contact }),
          (e: unknown) => {
            this.add({ type: 'contactAnswered', stayId: event.stayId, contact: undefined });
            this.refused(e, 'The contact could not be loaded');
          },
        );
        break;
      case 'codePressed':
        this.repo.code(event.id).then(
          (text) => this.add({ type: 'codeAnswered', id: event.id, code: { text } }),
          (e: unknown) => {
            this.add({ type: 'codeAnswered', id: event.id, code: undefined });
            this.refused(e, 'The code could not be loaded');
          },
        );
        break;
      case 'savePressed':
        void this.save(state.editor);
        break;
      case 'refreshPressed':
        this.shared.refresh();
        this.cleanings.reload();
        this.tasks.reload();
        this.stays.reload();
        this.labels.reload();
        break;
    }
  }

  private async save(ed: Editor<AssignedForm> | null): Promise<void> {
    if (!ed || ed.saving) return;
    const d = ed.draft;
    const houseId = str(d, 'house');
    const problem = houseId ? fieldProblem(this.fields(), d) : 'Pick a house.';
    if (problem) return this.add({ type: 'saveFailed', problem });
    this.add({ type: 'saveStarted' });
    try {
      if (ed.kind === 'task') await this.repo.addTask(houseId, taskInput(d));
      else await this.repo.report(houseId, problemInput(d));
      this.add({ type: 'editorClosed' });
      const text = ed.kind === 'task' ? 'The task is added.' : 'Thank you. The owner sees it.';
      this.add({ type: 'written', ok: true, text });
      this.tasks.reload();
    } catch (e) {
      this.add({ type: 'saveFailed', problem: helperProblem(e, 'It could not be saved') });
    }
  }

  private async write(call: () => Promise<string>): Promise<void> {
    try {
      this.add({ type: 'written', ok: true, text: await call() });
    } catch (e) {
      this.refused(e, 'It could not be saved');
    }
  }

  private refused(e: unknown, fallback: string): void {
    this.add({ type: 'written', ok: false, text: helperProblem(e, fallback) });
  }
}

/** Also when the owner took the house back a moment ago. */
const helperProblem = (e: unknown, fallback: string): string =>
  (e as { status?: number } | null)?.status === 404
    ? 'This is not shared with you any more.'
    : houseProblem(e, fallback);

const taskInput = (d: Draft): AssignedTaskInput => ({
  title: str(d, 'title'),
  category: str(d, 'category') as AssignedTaskInput['category'],
  priority: str(d, 'priority') as AssignedTaskInput['priority'],
  dueDate: str(d, 'dueDate'),
  vendor: str(d, 'vendor') || null,
  notes: str(d, 'notes') || null,
});

const problemInput = (d: Draft): ProblemInput => ({
  title: str(d, 'title'),
  notes: str(d, 'notes') || null,
  urgent: d['urgent'] === true,
});
