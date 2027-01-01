// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AssignedStore } from '../assigned/assigned-store';
import { Access } from '../core/access';
import { AuthState } from '../core/auth';
import { Bloc } from '../core/bloc/bloc';
import { forgetInvitation, keepInvitation, waitingInvitation } from '../core/invitation';
import { Session } from '../core/session';
import { HousesRepository } from '../data/houses.repository';
import { httpStatus } from '../data/problem';
import { TeamRepository } from '../data/team.repository';

export interface InvitationState {
  /** `none`: no invitation here. `over`: it is used, taken back or too old. `refused`: not with this account. */
  step: 'none' | 'asking' | 'accepting' | 'over' | 'refused' | 'failed';
  /** Why it was refused. */
  problem: string | null;
}

export type InvitationEvent =
  | { type: 'signInPressed' }
  | { type: 'acceptPressed' }
  | { type: 'declinePressed' }
  | { type: 'otherAccountPressed' }
  | { type: 'ended'; step: 'over' | 'refused' | 'failed'; problem?: string };

/** An invitation to help with somebody's houses, or to own them together. The link in the email leads here, also before there is an account. */
@Injectable()
export class InvitationBloc extends Bloc<InvitationEvent, InvitationState> {
  private readonly team = inject(TeamRepository);
  private readonly router = inject(Router);
  private readonly session = inject(Session);
  private readonly assigned = inject(AssignedStore);
  private readonly access = inject(Access);
  private readonly houses = inject(HousesRepository);

  readonly signedIn = inject(AuthState).signedIn;

  constructor() {
    const secret = inject(ActivatedRoute).snapshot.fragment;
    if (secret) keepInvitation(secret);
    super({ step: waitingInvitation() ? 'asking' : 'none', problem: null });
    // It does not stay in the address or the history.
    if (secret) void this.router.navigate([], { replaceUrl: true });
  }

  protected reduce(state: InvitationState, event: InvitationEvent): InvitationState {
    switch (event.type) {
      case 'acceptPressed':
        return { step: 'accepting', problem: null };
      case 'ended':
        return { step: event.step, problem: event.problem ?? null };
      default:
        return state;
    }
  }

  protected override handle(event: InvitationEvent): void {
    switch (event.type) {
      case 'signInPressed':
        void this.session.signIn('/invitation');
        break;
      case 'acceptPressed':
        void this.accept();
        break;
      case 'declinePressed':
        forgetInvitation();
        void this.router.navigateByUrl('/home');
        break;
      case 'otherAccountPressed':
        void this.session.signOut();
        break;
      case 'ended':
        if (event.step === 'over') forgetInvitation();
        break;
    }
  }

  private async accept(): Promise<void> {
    const token = waitingInvitation();
    if (!token) return this.add({ type: 'ended', step: 'over' });
    try {
      const role = await this.team.accept(token);
      forgetInvitation();
      if (role !== 'co-owner') {
        this.assigned.refresh();
        return void (await this.router.navigateByUrl('/assigned'));
      }
      this.houses.forget();
      // Owning a house makes a full user. If that does not show now, it does at the next sign-in.
      if (!this.access.may('data.read')) await this.access.renew().catch(() => undefined);
      await this.router.navigateByUrl('/houses');
    } catch (e) {
      const body = (e as { error?: unknown } | null)?.error;
      if (httpStatus(e) === 404) this.add({ type: 'ended', step: 'over' });
      else if (httpStatus(e) === 409 && typeof body === 'string')
        this.add({ type: 'ended', step: 'refused', problem: body });
      else this.add({ type: 'ended', step: 'failed' });
    }
  }
}
