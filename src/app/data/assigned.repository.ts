// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { CrudApi } from '../crud-api/crud-api';
import {
  addAssignedTask,
  addAssignedTaskNote,
  finishAssignedTask,
  getAssignedContact,
  listAssignedCleanings,
  listAssignedCodes,
  listAssignedHouses,
  listAssignedStays,
  listAssignedTaskNotes,
  listAssignedTasks,
  listNotices,
  markNoticesSeen,
  reportProblem,
  setAssignedCleaningDone,
  viewAssignedCode,
} from '../crud-api/generated/functions';
import type {
  AssignedCleaning,
  AssignedCode,
  AssignedContact,
  AssignedHouse,
  AssignedStay,
  AssignedTask,
  AssignedTaskInput,
  Notice,
  ProblemInput,
} from './models/assigned';
import type { TaskComment } from './models/team';
import { ALL_ROWS, firstRows } from './pages';

/** The houses of others that the signed-in user helps with. The service gives each person only what their role may see. */
@Injectable({ providedIn: 'root' })
export class AssignedRepository {
  private readonly api = inject(CrudApi);

  houses(): Promise<AssignedHouse[]> {
    return this.api.invoke(listAssignedHouses, {});
  }

  /** From a day until before another one. */
  cleanings(from: string, to: string): Promise<AssignedCleaning[]> {
    return this.api.invoke(listAssignedCleanings, { from, to });
  }

  cleaned(id: string, done: boolean): Promise<AssignedCleaning> {
    return this.api.invoke(setAssignedCleaningDone, { id, body: { done } });
  }

  /** From a day until before another one, at the houses that the user coordinates. */
  stays(from: string, to: string): Promise<AssignedStay[]> {
    return this.api.invoke(listAssignedStays, { from, to });
  }

  /** Read only when asked for, one stay at a time. */
  contact(stayId: string): Promise<AssignedContact> {
    return this.api.invoke(getAssignedContact, { id: stayId });
  }

  codes(): Promise<AssignedCode[]> {
    return this.api.invoke(listAssignedCodes, {});
  }

  /** The owner sees that the user looked. */
  async code(id: string): Promise<string> {
    return (await this.api.invoke(viewAssignedCode, { id })).code;
  }

  async openTasks(): Promise<AssignedTask[]> {
    const { items } = await firstRows<AssignedTask>(ALL_ROWS, (page, pageSize) =>
      this.api.invoke(listAssignedTasks, { open: true, page, pageSize }),
    );
    return items;
  }

  addTask(houseId: string, body: AssignedTaskInput): Promise<AssignedTask> {
    return this.api.invoke(addAssignedTask, { houseId, body });
  }

  finishTask(id: string): Promise<void> {
    return this.api.invoke(finishAssignedTask, { id });
  }

  report(houseId: string, body: ProblemInput): Promise<void> {
    return this.api.invoke(reportProblem, { houseId, body });
  }

  async comments(taskId: string): Promise<TaskComment[]> {
    return (await this.api.invoke(listAssignedTaskNotes, { id: taskId })).map(comment);
  }

  async comment(taskId: string, text: string): Promise<TaskComment> {
    return comment(await this.api.invoke(addAssignedTaskNote, { id: taskId, body: { text } }));
  }

  /** What changed lately, the newest first. */
  notices(): Promise<Notice[]> {
    return this.api.invoke(listNotices, {});
  }

  seen(upTo: string): Promise<void> {
    return this.api.invoke(markNoticesSeen, { body: { upTo } });
  }
}

/** Helpers learn no names of each other: only whether it was the owner. */
const comment = (n: {
  id: string;
  text: string;
  writtenAt: string;
  author: 'you' | 'owner' | 'someone';
}): TaskComment => ({
  id: n.id,
  text: n.text,
  writtenAt: n.writtenAt,
  yours: n.author === 'you',
  author: n.author === 'owner' ? 'The owner' : null,
});
