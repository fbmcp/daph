// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, linkedSignal, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { houseProblem, HousesRepository } from '../data/houses.repository';
import type {
  CodeView,
  CoOwner,
  HouseRole,
  Invitation,
  MemberHouse,
  Ownership,
  TeamPerson,
} from '../data/models/team';
import type { Page } from '../data/pages';
import { httpStatus } from '../data/problem';
import { TeamRepository } from '../data/team.repository';

type Access = Omit<MemberHouse, 'houseId'>;
export type Right = 'seesContacts' | 'seesCodes';

const withRole = (now: Access | undefined, role: HouseRole): Access => ({
  role,
  // An owner sees everything, so there is nothing to give them.
  seesCodes: role !== 'co-owner' && (now?.seesCodes ?? false),
  // Only a coordinator can have it.
  seesContacts: role === 'coordinator' && (now?.seesContacts ?? false),
});

/** What the form holds: for a new person, or for the houses of one who helps already. */
export interface AccessDraft {
  /** Null: an invitation. */
  id: string | null;
  /** For someone who helps already: whose houses these are; null: the user's alone. */
  ownership: string | null;
  email: string;
  name: string;
  /** What an invitation is for, at every house in it. Later it can differ from house to house. */
  usual: Access;
  /** What they may do at each house; houses that are not in it they do not see. */
  houses: ReadonlyMap<string, Access>;
}

export interface PeopleState {
  draft: AccessDraft | null;
  saving: boolean;
  problem: string | null;
  message: { ok: boolean; text: string } | null;
  /** How many looks at codes are read. */
  views: number;
}

export type PeopleEvent =
  | { type: 'invitePressed' }
  | { type: 'personPressed'; person: TeamPerson }
  | { type: 'emailTyped'; email: string }
  | { type: 'nameTyped'; name: string }
  /** For an invitation: the same at all its houses. */
  | { type: 'usualRolePicked'; role: HouseRole }
  | { type: 'usualRightToggled'; right: Right }
  | { type: 'houseToggled'; houseId: string }
  /** For one house of someone who helps already. `role` null: they no longer see it. */
  | { type: 'rolePicked'; houseId: string; role: HouseRole | null }
  | { type: 'rightToggled'; houseId: string; right: Right }
  | { type: 'savePressed' }
  | { type: 'closed' }
  | { type: 'removePressed'; person: TeamPerson }
  | { type: 'cancelPressed'; invitation: Invitation }
  /** Another owner, or the user themselves, owns these houses no more. */
  | { type: 'ownerRemoved'; ownership: Ownership; owner: CoOwner }
  | { type: 'morePressed' }
  | { type: 'retryPressed' }
  | { type: 'refused'; problem: string }
  | { type: 'written'; ok: boolean; text: string };

const FIRST_VIEWS = 20;
const USUAL: Access = { role: 'cleaner', seesContacts: false, seesCodes: false };

/** The people who help with the user's houses: what each may see, and who is invited. */
@Injectable()
export class PeopleBloc extends Bloc<PeopleEvent, PeopleState> {
  private readonly repo = inject(TeamRepository);
  private readonly houseRepo = inject(HousesRepository);

  readonly team = resource({ loader: () => this.repo.team() });
  /** The archived ones too: whoever helps there keeps it for when the house is used again. */
  readonly houses = resource({ loader: () => this.houseRepo.houses() });
  readonly names = computed(
    () => new Map((this.houses.hasValue() ? this.houses.value() : []).map((h) => [h.id, h.name])),
  );
  readonly codeViews = resource({
    params: () => ({ count: this.state().views }),
    loader: ({ params }) => this.repo.codeViews(params.count),
  });
  /** The looks as they were last read: they stay while more are read. */
  readonly looks = linkedSignal<Page<CodeView> | null, Page<CodeView> | null>({
    source: () => (this.codeViews.hasValue() ? this.codeViews.value() : null),
    computation: (now, before) => now ?? before?.value ?? null,
  }).asReadonly();

  constructor() {
    super({ draft: null, saving: false, problem: null, message: null, views: FIRST_VIEWS });
  }

  protected reduce(state: PeopleState, event: PeopleEvent): PeopleState {
    const { draft } = state;
    const change = (next: Partial<AccessDraft>): PeopleState =>
      draft ? { ...state, problem: null, draft: { ...draft, ...next } } : state;
    switch (event.type) {
      case 'invitePressed':
        return {
          ...state,
          problem: null,
          message: null,
          draft: {
            id: null,
            ownership: null,
            email: '',
            name: '',
            usual: USUAL,
            houses: new Map(),
          },
        };
      case 'personPressed': {
        const { id, ownership, email, name, houses } = event.person;
        return {
          ...state,
          problem: null,
          message: null,
          draft: {
            id,
            ownership,
            email,
            name: name ?? '',
            usual: USUAL,
            houses: new Map(houses.map(({ houseId, ...may }) => [houseId, may])),
          },
        };
      }
      case 'emailTyped':
        return change({ email: event.email });
      case 'nameTyped':
        return change({ name: event.name });
      case 'usualRolePicked':
        return change({
          usual: withRole(draft?.usual, event.role),
          // Houses can be shared that the user manages, and others not: they are picked anew.
          ...((event.role === 'co-owner') !== (draft?.usual.role === 'co-owner') && {
            houses: new Map(),
          }),
        });
      case 'usualRightToggled':
        return draft
          ? change({ usual: { ...draft.usual, [event.right]: !draft.usual[event.right] } })
          : state;
      case 'houseToggled': {
        const houses = new Map(draft?.houses);
        if (!houses.delete(event.houseId)) houses.set(event.houseId, USUAL);
        return change({ houses });
      }
      case 'rolePicked': {
        const houses = new Map(draft?.houses);
        if (event.role) houses.set(event.houseId, withRole(houses.get(event.houseId), event.role));
        else houses.delete(event.houseId);
        return change({ houses });
      }
      case 'rightToggled': {
        const houses = new Map(draft?.houses);
        const now = houses.get(event.houseId);
        if (!now) return state;
        houses.set(event.houseId, { ...now, [event.right]: !now[event.right] });
        return change({ houses });
      }
      case 'savePressed':
        return draft && !state.saving ? { ...state, saving: true, problem: null } : state;
      case 'refused':
        return { ...state, saving: false, problem: event.problem };
      case 'closed':
        return { ...state, draft: null, saving: false, problem: null };
      case 'written':
        return {
          ...state,
          draft: event.ok ? null : draft,
          saving: false,
          message: { ok: event.ok, text: event.text },
        };
      case 'morePressed':
        return { ...state, views: state.views * 5 };
      default:
        return state;
    }
  }

  override add(event: PeopleEvent): void {
    // One at a time, so pressing twice sends one email.
    if (event.type === 'savePressed' && this.state().saving) return;
    super.add(event);
  }

  protected override handle(event: PeopleEvent, state: PeopleState): void {
    switch (event.type) {
      case 'savePressed':
        if (state.draft) void this.save(state.draft);
        break;
      case 'removePressed':
        void this.write(async () => {
          await this.repo.removePerson(event.person.id);
          return `${event.person.name ?? event.person.email} sees nothing of your houses any more.`;
        });
        break;
      case 'cancelPressed':
        void this.write(async () => {
          await this.repo.cancelInvitation(event.invitation.id);
          return `The invitation to ${event.invitation.email} does not work any more.`;
        });
        break;
      case 'ownerRemoved':
        void this.write(async () => {
          const { owner } = event;
          await this.repo.removeOwner(owner.id);
          if (!owner.you)
            return `${owner.email} owns these houses no more. Change the codes of doors and lockers that they know, and look below whether everyone who helps there should go on.`;
          this.houseRepo.forget();
          this.houses.reload();
          return 'These houses are not yours any more.';
        });
        break;
      case 'retryPressed':
        this.houses.reload();
        this.team.reload();
        this.codeViews.reload();
        break;
      case 'written':
        this.team.reload();
        break;
    }
  }

  private async save(d: AccessDraft): Promise<void> {
    const houses = [...d.houses].map(([houseId, may]) => ({ houseId, ...may }));
    const name = d.name.trim() || null;
    if (!d.id && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email.trim()))
      return this.add({ type: 'refused', problem: 'Enter their email address.' });
    if (!d.id && !houses.length)
      return this.add({ type: 'refused', problem: 'Pick at least one house for them.' });
    try {
      if (d.id) {
        await this.repo.savePerson(d.id, { name, houses });
        this.add({ type: 'written', ok: true, text: 'Saved. It counts from now on.' });
      } else {
        const email = d.email.trim();
        await this.repo.invite({ email, name, houseIds: [...d.houses.keys()], ...d.usual });
        const text =
          `The invitation is on its way to ${email}. It works once, for 7 days.` +
          (d.usual.role === 'co-owner' ? ' Nothing changes until they accept.' : '');
        this.add({ type: 'written', ok: true, text });
      }
    } catch (e) {
      this.add({ type: 'refused', problem: peopleProblem(e) });
    }
  }

  private async write(call: () => Promise<string>): Promise<void> {
    try {
      this.add({ type: 'written', ok: true, text: await call() });
    } catch (e) {
      this.add({ type: 'written', ok: false, text: peopleProblem(e) });
    }
  }
}

function peopleProblem(e: unknown): string {
  // The question whether it is still them was closed.
  if (httpStatus(e) === 403) return 'Nothing was changed: this needs you to sign in again first.';
  if (httpStatus(e) === 503)
    return 'The email could not be sent. Please try again in a few minutes.';
  return houseProblem(e, 'It could not be saved');
}
