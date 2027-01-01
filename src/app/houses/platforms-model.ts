// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { RentalMode } from '../data/models/houses';
import type {
  DeclineReason,
  PlatformAccount,
  PlatformRequest,
  PlatformStatus,
} from '../data/models/platforms';
import { day, exactMoney } from './words';

export const DECLINE_REASONS: { id: DeclineReason; label: string }[] = [
  { id: 'dates-not-available', label: 'The dates are not available' },
  { id: 'not-a-good-fit', label: 'The house does not fit what they need' },
  { id: 'waiting-for-better-reservation', label: 'I am waiting for a better booking' },
  { id: 'not-comfortable', label: 'I am not comfortable with this booking' },
];

/** Whether a house's page offers the platforms: they are for short stays, but a house already on them keeps the tab. */
export const showsPlatforms = (s: PlatformStatus | null, mode: RentalMode | undefined): boolean =>
  !!s?.available && (mode === 'short-let' || s.state !== null);

/** One sentence on how the house stands, before any detail. */
export function platformVerdict(s: PlatformStatus): string {
  if (s.state === null) return 'This house is not on Airbnb or Booking.com yet.';
  if (s.state === 'closed')
    return s.waiting
      ? 'The house is being taken off the platforms.'
      : 'The house is off the platforms: no night can be booked there.';
  if (!s.ready) return 'The house is being set up. This takes about a minute.';
  if (!s.accounts.length) return 'The house is ready. Link your Airbnb or Booking.com account.';
  const selling = s.accounts.filter((a) => a.state === 'selling').map((a) => a.platform);
  if (selling.length) return `The house is on ${[...new Set(selling)].join(' and ')}.`;
  if (s.accounts.some((a) => a.state === 'reading'))
    return 'Your existing bookings are being read. The nights open after that.';
  return 'An account is linked, but it needs one more step.';
}

export function accountText(a: PlatformAccount): { word: string; tone: string; help: string } {
  if (a.error) return { word: 'Problem', tone: 'bad', help: a.error };
  switch (a.state) {
    case 'selling':
      return { word: 'On', tone: 'ok', help: 'It sells the free nights.' };
    case 'reading':
      return {
        word: 'Reading bookings',
        tone: '',
        help: 'The nights stay closed until the bookings it already has are here.',
      };
    case 'wrong-amount':
      return {
        word: 'Needs a setting',
        tone: 'bad',
        help: 'Open the accounts, and in its settings choose “Payout Amount” as the booking amount. Otherwise your income here would be wrong.',
      };
    case 'off':
      return {
        word: 'Off',
        tone: '',
        help: 'Open the accounts, match it to this house and switch it on.',
      };
  }
}

const KINDS: Record<PlatformRequest['kind'], string> = {
  booking: 'wants to book',
  change: 'wants to change a booking',
  inquiry: 'asks about a stay',
};

export const requestTitle = (r: PlatformRequest): string => `${r.guestName} ${KINDS[r.kind]}`;

/** "4 Mar → 7 Mar · 2 guests · £420.50 · answer by 14:05". */
export function requestFacts(r: PlatformRequest, today: string, now: Date): string {
  return [
    r.checkIn
      ? `${day(r.checkIn, today)}${r.checkOut ? ` → ${day(r.checkOut, today)}` : ''}`
      : 'See the dates on Airbnb',
    r.guests ? `${r.guests} ${r.guests === 1 ? 'guest' : 'guests'}` : '',
    r.amount !== null && r.currency ? exactMoney(r.amount, r.currency) : '',
    r.answerBy ? `answer by ${moment(r.answerBy, now)}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

const TIME = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
const DAY_TIME = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

/** A moment in the reader's time: only the time when it is today. */
export function moment(iso: string, now: Date): string {
  const at = new Date(iso);
  return (at.toDateString() === now.toDateString() ? TIME : DAY_TIME).format(at);
}

/** The address when it may be shown inside the portal: the account page, over https. */
export function accountPageUrl(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.pathname === '/auth/exchange' ? u.href : null;
  } catch {
    return null;
  }
}
