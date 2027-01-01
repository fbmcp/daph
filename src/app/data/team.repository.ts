// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { CrudApi } from '../crud-api/crud-api';
import {
  acceptInvitation,
  addTaskNote,
  cancelInvitation,
  createCode,
  deleteCode,
  getTeam,
  inviteToTeam,
  listCleanings,
  listCodes,
  listCodeViews,
  listTaskNotes,
  removeCoOwner,
  removeTeamPerson,
  setCleaningDone,
  updateCode,
  updateTeamPerson,
} from '../crud-api/generated/functions';
import type {
  Cleaning,
  CodeInput,
  CodeView,
  HouseCode,
  HouseRole,
  Invitation,
  InvitationInput,
  TaskComment,
  Team,
  TeamPerson,
  TeamPersonInput,
} from './models/team';
import { firstRows, Page } from './pages';

/** The people who help with the user's houses, and what an owner has to do with their work. */
@Injectable({ providedIn: 'root' })
export class TeamRepository {
  private readonly api = inject(CrudApi);

  team(): Promise<Team> {
    return this.api.invoke(getTeam, {});
  }

  /** Sends the email. The service asks for the second step first when the last one was a while ago. */
  invite(body: InvitationInput): Promise<Invitation> {
    return this.api.invoke(inviteToTeam, { body });
  }

  cancelInvitation(id: string): Promise<void> {
    return this.api.invoke(cancelInvitation, { id });
  }

  /** Accepts an invitation that somebody sent to the signed-in user, and says what they are there from now on. */
  async accept(token: string): Promise<HouseRole> {
    return (await this.api.invoke(acceptInvitation, { body: { token } })).role;
  }

  savePerson(id: string, body: TeamPersonInput): Promise<TeamPerson> {
    return this.api.invoke(updateTeamPerson, { id, body });
  }

  /** It counts from their next request on. */
  removePerson(id: string): Promise<void> {
    return this.api.invoke(removeTeamPerson, { id });
  }

  /** Takes houses from someone who owns them together with others; the user can do it for themselves too. */
  removeOwner(id: string): Promise<void> {
    return this.api.invoke(removeCoOwner, { id });
  }

  /** The latest `count` looks at a code. */
  codeViews(count: number): Promise<Page<CodeView>> {
    return firstRows(count, (page, pageSize) => this.api.invoke(listCodeViews, { page, pageSize }));
  }

  codes(houseId: string): Promise<HouseCode[]> {
    return this.api.invoke(listCodes, { houseId });
  }

  saveCode(houseId: string, id: string | null, body: CodeInput): Promise<HouseCode> {
    return id
      ? this.api.invoke(updateCode, { houseId, id, body })
      : this.api.invoke(createCode, { houseId, body });
  }

  deleteCode(houseId: string, id: string): Promise<void> {
    return this.api.invoke(deleteCode, { houseId, id });
  }

  /** The cleanings of all houses from a day until before another one. */
  cleanings(from: string, to: string): Promise<Cleaning[]> {
    return this.api.invoke(listCleanings, { from, to });
  }

  cleaned(id: string, done: boolean): Promise<Cleaning> {
    return this.api.invoke(setCleaningDone, { id, body: { done } });
  }

  comments(houseId: string, taskId: string): Promise<TaskComment[]> {
    return this.api.invoke(listTaskNotes, { houseId, id: taskId });
  }

  comment(houseId: string, taskId: string, text: string): Promise<TaskComment> {
    return this.api.invoke(addTaskNote, { houseId, id: taskId, body: { text } });
  }
}
