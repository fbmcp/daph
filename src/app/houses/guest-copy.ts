// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The copy of what is known about one guest or tenant, which the owner gives to the person who asked for it.

import type { GuestCopy, GuestStay } from '../data/models/houses';
import type { ConversationDetail } from '../data/models/messages';
import { exactMoney, label } from './words';

const WHO = { guest: 'Guest', owner: 'Owner', platform: 'Platform' } as const;

/** What was said about one stay. */
export interface StayMessages {
  stayId: string;
  conversations: ConversationDetail[];
}

const lines = (rows: readonly (readonly [string, string | number | null])[]): string[] =>
  rows.filter(([, v]) => v !== null && v !== '').map(([k, v]) => `${k}: ${v}`);

const block = (title: string, rows: string[]): string[] =>
  rows.length ? ['', title, ...rows.map((r) => '  ' + r.replaceAll('\n', '\n  '))] : [];

/** The day and the minute of a moment, the same for every reader. */
const at = (iso: string): string => iso.slice(0, 16).replace('T', ' ') + ' UTC';

function stayText(s: GuestStay, said: readonly ConversationDetail[]): string[] {
  const money = (v: number | null) => (v === null ? null : exactMoney(v, s.currency));
  return [
    `${s.house}, ${s.from} to ${s.to ?? 'no end'}`,
    ...lines([
      ['Name', s.name],
      ['Email', s.email],
      ['Phone', s.phone],
      ['Guests', s.guests],
      ['State', label(s.status?.toLowerCase())],
      ['Booked on', s.platform],
      ['Booking number', s.reservationCode],
      [s.kind === 'tenancy' ? 'Monthly rent' : 'Price', money(s.amount)],
      ['Deposit', money(s.deposit)],
      ['Written with the booking', s.platformNotes],
      ["The owner's notes", s.notes],
      ['Kept since', at(s.addedAt)],
    ]),
    ...block(
      'Payments',
      s.payments.map((p) => [p.date, money(p.amount), p.description].filter(Boolean).join(', ')),
    ),
    ...block(
      'Reviews',
      s.reviews.flatMap((r) => [
        [at(r.writtenAt), r.platform, r.name, r.score].filter((v) => v !== null).join(', '),
        ...(r.text ? [r.text] : []),
        ...(r.reply ? ['Answer: ' + r.reply] : []),
      ]),
    ),
    ...said.flatMap((c) =>
      block('Messages', [
        ...(c.total > c.messages.length
          ? [`The newest ${c.messages.length} of ${c.total}. The platform has all of them.`]
          : []),
        ...c.messages.map(
          (m) =>
            `${at(m.at)}, ${WHO[m.from]}: ${m.text ?? ''}` +
            (m.files
              ? ` [${m.files} ${m.files === 1 ? 'picture or file' : 'pictures or files'}]`
              : ''),
        ),
      ]),
    ),
  ];
}

/** The copy for a person to read. */
export function readableCopy(
  copy: GuestCopy,
  messages: readonly StayMessages[],
  today: string,
): string {
  const stays = copy.stays.map((s) =>
    stayText(s, messages.find((m) => m.stayId === s.id)?.conversations ?? []).join('\n'),
  );
  return (
    [`What is kept about you, on ${today}`, ...stays].join('\n\n' + '-'.repeat(40) + '\n\n') + '\n'
  );
}

/** The same for other programs. */
export const copyForPrograms = (copy: GuestCopy, messages: readonly StayMessages[]): string =>
  JSON.stringify(
    {
      stays: copy.stays.map((s) => ({
        ...s,
        messages: (messages.find((m) => m.stayId === s.id)?.conversations ?? []).flatMap((c) =>
          c.messages.map(({ at, from, text, files }) => ({ at, from, text, files })),
        ),
      })),
    },
    null,
    2,
  );
