// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The words of the Messages page, as pure functions.

import type { Conversation, DraftWarning, GuestMessage } from '../data/models/messages';
import { day } from './words';

/** The most characters one message can have. */
export const MAX_MESSAGE = 10_000;

const TIME = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

/** The user's own day of a moment, as `YYYY-MM-DD`. */
const localDay = (d: Date): string =>
  [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');

/** "14:05" today, else "3 Mar, 14:05". */
export function moment(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const on = localDay(d);
  const today = localDay(now);
  return on === today ? TIME.format(d) : `${day(on, today)}, ${TIME.format(d)}`;
}

const dates = (from: string | null, to: string | null, today: string): string =>
  [from, to]
    .filter((d) => d !== null)
    .map((d) => day(d, today))
    .join(' → ');

/** What a message says when it has no words. */
export function messageText(m: GuestMessage, today = localDay(new Date())): string {
  if (m.text) return m.text;
  if (m.inquiry) {
    const { checkIn, checkOut, guests } = m.inquiry;
    const about = [
      dates(checkIn, checkOut, today),
      guests ? `${guests} ${guests === 1 ? 'guest' : 'guests'}` : '',
    ].filter(Boolean);
    return about.length ? `Asks about a stay: ${about.join(', ')}` : 'Asks about a stay';
  }
  return m.files ? (m.files === 1 ? 'Sent a file' : `Sent ${m.files} files`) : 'An empty message';
}

export const guestName = (c: Conversation): string => c.guestName ?? 'Guest';

/** Which stay it is about, in one line. */
export function stayText(c: Conversation, today = localDay(new Date())): string {
  const b = c.booking;
  if (!b) return 'No booking yet';
  const text = dates(b.checkIn, b.checkOut, today);
  return b.status === 'cancelled' ? `${text} · cancelled` : text;
}

/** Whether one of the owner's messages arrived; empty when it did. */
export function stateText(m: GuestMessage, platform: string): string {
  switch (m.state) {
    case 'sending':
      return 'Being sent…';
    case 'unsure':
      return `${platform} did not confirm it. We are checking whether it arrived.`;
    case 'not-sent':
      return 'Not sent. Send it again if you still want to.';
    default:
      return '';
  }
}

/** What the owner should look at before they send a suggested answer. */
export const WARNINGS: Readonly<Record<DraftWarning, string>> = {
  money: 'It speaks about money. Is it what you want to agree to?',
  cancelling: 'It speaks about cancelling. Is it what you want to agree to?',
  code: 'It gives a code or password, or speaks about one. Should this guest have it?',
  private:
    'It gives something that you wrote only for guests with a booking. Should this guest have it?',
  number: 'It has a number that is not in what you wrote about the house. Is it right?',
};

/** Pictures that can be shown in the page. Anything else is only downloaded, never opened here. */
const PICTURES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
export const isPicture = (type: string): boolean => PICTURES.has(type);

/** The house, the platform and the stay a conversation is about. */
export const aboutText = (c: Conversation): string =>
  [c.houseName, c.platform, stayText(c)].filter(Boolean).join(' · ');
