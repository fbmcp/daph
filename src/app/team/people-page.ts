// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import type { CoOwner, Ownership, TeamPerson } from '../data/models/team';
import { MoreRows } from '../ui/more-rows';
import { AccessForm, INVITED_AS } from './access-form';
import { PeopleBloc } from './people.bloc';

const time = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** Settings > People and access: who helps with the user's houses, and what each of them sees. */
@Component({
  selector: 'app-people-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [PeopleBloc],
  imports: [AccessForm, MoreRows],
  template: `
    <div class="head">
      <div>
        <h2>People and access</h2>
        <p class="muted">
          Ask others to help with your houses, or own houses together with someone. Who helps sees
          only the houses you pick, and only what their work needs.
        </p>
      </div>
      @if (houses().length && !state().draft) {
        <button type="button" class="btn primary" (click)="bloc.add({ type: 'invitePressed' })">
          + Invite someone
        </button>
      }
    </div>

    @if (state().message; as m) {
      <p [class.ok]="m.ok" [class.error-box]="!m.ok" role="status">{{ m.text }}</p>
    }

    @if (state().draft; as d) {
      <app-access-form
        [draft]="d"
        [houses]="houses()"
        [saving]="state().saving"
        [problem]="state().problem"
        (changed)="bloc.add($event)"
      />
    }

    @if (bloc.team.error() || bloc.houses.error()) {
      <div class="error-box">
        The list could not be loaded.
        <button type="button" class="btn small" (click)="bloc.add({ type: 'retryPressed' })">
          Try again
        </button>
      </div>
    } @else if (bloc.team.hasValue() && bloc.houses.hasValue()) {
      @for (o of bloc.team.value().ownerships; track o.id) {
        <section class="panel" aria-label="Houses you own with others">
          <h3>You own {{ namesOf(o.houseIds) }} together</h3>
          <table class="table">
            <thead>
              <tr>
                <th>Owner</th>
                <th>Since</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (c of o.owners; track c.id) {
                <tr>
                  <td>
                    {{ c.email }}{{ c.you ? ' (you)' : '' }}
                    @if (c.manages) {
                      <span class="faint line"
                        >Adds and removes owners, and can delete a house</span
                      >
                    }
                  </td>
                  <td>{{ time(c.addedAt) }}</td>
                  <td class="acts">
                    @if (o.owners.length > 1 && (c.you || o.manages)) {
                      <button
                        type="button"
                        class="btn ghost small danger"
                        [attr.aria-label]="
                          c.you ? 'Stop owning ' + namesOf(o.houseIds) : 'Remove owner ' + c.email
                        "
                        (click)="removeOwner(o, c)"
                      >
                        {{ c.you ? 'Stop owning' : 'Remove' }}
                      </button>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </section>
      }

      <section class="panel" aria-label="People who help">
        <table class="table">
          <thead>
            <tr>
              <th>Person</th>
              <th>Houses</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (p of bloc.team.value().people; track p.id) {
              <tr>
                <td>
                  {{ p.name ?? p.email }}
                  @if (p.name) {
                    <span class="faint line">{{ p.email }}</span>
                  }
                </td>
                <td>
                  @for (line of linesOf(p); track line.houseId) {
                    <span class="line">
                      {{ line.house }} <span class="faint">{{ line.may }}</span>
                    </span>
                  } @empty {
                    <span class="faint">No house</span>
                  }
                </td>
                <td class="acts">
                  <button
                    type="button"
                    class="btn small"
                    [attr.aria-label]="'Change what ' + (p.name ?? p.email) + ' sees'"
                    (click)="bloc.add({ type: 'personPressed', person: p })"
                  >
                    Change
                  </button>
                  <button
                    type="button"
                    class="btn ghost small danger"
                    [attr.aria-label]="'Remove ' + (p.name ?? p.email)"
                    (click)="remove(p)"
                  >
                    Remove
                  </button>
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="3" class="muted">
                  {{
                    houses().length
                      ? 'Nobody helps you yet.'
                      : 'Add a house first. Then you can ask others to help with it.'
                  }}
                </td>
              </tr>
            }
          </tbody>
        </table>
      </section>

      @if (bloc.team.value().invitations.length) {
        <section class="panel" aria-label="Open invitations">
          <table class="table">
            <thead>
              <tr>
                <th>Invited</th>
                <th>As</th>
                <th>Works until</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (i of bloc.team.value().invitations; track i.id) {
                <tr>
                  <td>
                    {{ i.name ?? i.email }}
                    @if (i.name) {
                      <span class="faint line">{{ i.email }}</span>
                    }
                  </td>
                  <td>
                    {{ roleName(i.role) }}
                    <span class="faint line">{{ namesOf(i.houseIds) }}</span>
                  </td>
                  <td>{{ time(i.expiresAt) }}</td>
                  <td class="acts">
                    <button
                      type="button"
                      class="btn small"
                      [attr.aria-label]="'Take back the invitation to ' + i.email"
                      (click)="bloc.add({ type: 'cancelPressed', invitation: i })"
                    >
                      Take back
                    </button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </section>
      }
    } @else {
      <div class="skeleton" style="height: 120px"></div>
    }

    @if (views(); as v) {
      @if (v.total) {
        <section class="panel" aria-label="Who looked at codes">
          <h3>Who looked at codes</h3>
          <table class="table">
            <thead>
              <tr>
                <th>When</th>
                <th>Who</th>
                <th>Code</th>
              </tr>
            </thead>
            <tbody>
              @for (x of v.items; track x.id) {
                <tr>
                  <td>{{ time(x.at) }}</td>
                  <td>{{ x.person ?? 'Someone who no longer helps' }}</td>
                  <td>
                    {{ x.code ?? 'A deleted code' }}
                    <span class="faint line">{{ bloc.names().get(x.houseId) }}</span>
                  </td>
                </tr>
              }
            </tbody>
          </table>
          <app-more-rows
            [shown]="v.items.length"
            [total]="v.total"
            [loading]="bloc.codeViews.isLoading()"
            [words]="{ what: 'looks' }"
            (more)="bloc.add({ type: 'morePressed' })"
          />
        </section>
      }
    } @else if (bloc.codeViews.error()) {
      <p class="error-box" role="alert">Who looked at codes could not be loaded.</p>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .head {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
    }
    .head p {
      margin: 4px 0 0;
      max-width: 62ch;
    }
    p {
      margin: 0;
    }
    h3 {
      margin: 0;
      padding: 12px 12px 4px;
      font-size: var(--fs-md);
    }
    .ok {
      color: var(--ok);
    }
    .danger {
      color: var(--danger);
    }
    .line {
      display: block;
    }
    .acts {
      text-align: right;
      white-space: nowrap;
    }
  `,
})
export class PeoplePage {
  protected readonly bloc = inject(PeopleBloc);
  protected readonly state = this.bloc.state;
  protected readonly time = time;

  protected readonly houses = computed(() =>
    this.bloc.houses.hasValue() ? this.bloc.houses.value() : [],
  );
  /** While more are read, those before stay. */
  protected readonly views = this.bloc.looks;

  protected roleName(role: string): string {
    return INVITED_AS.find((r) => r.id === role)?.name ?? role;
  }

  protected namesOf(houseIds: readonly string[]): string {
    return houseIds.map((id) => this.bloc.names().get(id) ?? 'A deleted house').join(', ');
  }

  protected linesOf(p: TeamPerson) {
    return p.houses.map((h) => ({
      houseId: h.houseId,
      house: this.bloc.names().get(h.houseId) ?? 'A deleted house',
      may: [
        this.roleName(h.role),
        h.seesContacts ? 'contacts of guests' : '',
        h.seesCodes ? 'codes' : '',
      ]
        .filter(Boolean)
        .join(', '),
    }));
  }

  protected removeOwner(ownership: Ownership, owner: CoOwner): void {
    const houses = this.namesOf(ownership.houseIds);
    const question = owner.you
      ? `Stop owning ${houses}? You see nothing of it from then on, and only the other owners can let you in again.`
      : `Remove ${owner.email} as an owner of ${houses}? They see nothing of it from then on. Everything in it stays with you.`;
    if (confirm(question)) this.bloc.add({ type: 'ownerRemoved', ownership, owner });
  }

  protected remove(person: TeamPerson): void {
    const who = person.name ?? person.email;
    if (confirm(`Remove ${who}? They see nothing of your houses from then on.`))
      this.bloc.add({ type: 'removePressed', person });
  }
}
