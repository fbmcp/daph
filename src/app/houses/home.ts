// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// What Home says about the user's houses, as pure functions over fbmcp-crud's answers.

import type { CalendarHouse, CalendarStay, RentalMode, Tenancy } from '../data/models/houses';
import type { HouseFigures, PortfolioSummary, UpcomingItem } from '../data/models/portfolio';
import { change, upcomingText } from './summary';
import { addDays, percent, when, wholeMoney } from './words';
import { SAFETY, topicName } from './reviews-model';

/** One thing that needs the user, with the page that solves it. */
export interface Need {
  id: string;
  houseId: string;
  houseName: string;
  /** The tab of the house's page that solves it. */
  tab: 'platforms' | 'bookings' | 'maintenance' | 'reviews';
  text: string;
  /** Since when; empty when it is not about a day. */
  since: string;
  /** What the button says. */
  action: string;
  /** Which reviews the link opens. */
  query?: { show?: 'urgent' | 'replies' | 'waiting'; topic?: string; good?: boolean };
  /** What guests complain about: a task for it can be made right here. */
  topic?: string;
}

/** The guests who wait for an answer to a message, over all houses; null when nobody does. */
export const messagesNeed = (waiting: number, urgent = 0): Need | null =>
  waiting
    ? {
        id: MESSAGES,
        houseId: '',
        houseName: 'Messages',
        tab: 'bookings',
        text: urgent
          ? 'A guest writes about something dangerous. Answer right away'
          : waiting === 1
            ? 'A guest waits for your answer to a message'
            : `${waiting} guests wait for your answers to their messages`,
        since: '',
        action: waiting === 1 ? 'Read it' : 'Read them',
        query: { show: 'waiting' },
      }
    : null;
const MESSAGES = 'messages';

/** Where a need is solved: the house's page, or the page of all reviews when it is about several houses. */
export const needLink = (n: Need): string[] =>
  n.houseId ? ['/houses', n.houseId] : [n.id === MESSAGES ? '/messages' : '/reviews'];
export const needQuery = (n: Need): Record<string, string | boolean> => ({
  ...(n.houseId ? { tab: n.tab } : {}),
  ...n.query,
});

/** What needs the user, the most pressing first: guests who wait, clashes, the platforms, rents, then tasks. */
export function needs(s: PortfolioSummary): Need[] {
  const of = (
    h: HouseFigures,
    kind: string,
    tab: Need['tab'],
    text: string,
    action: string,
  ): Need => ({
    id: `${kind}:${h.id}`,
    houseId: h.id,
    houseName: h.name,
    tab,
    text,
    since: '',
    action,
  });
  const late = (kind: UpcomingItem['kind'], tab: Need['tab'], action: string): Need[] =>
    s.upcoming
      .filter((u) => u.overdue && u.kind === kind)
      .map((u) => ({
        id: `${u.kind}:${u.itemId}:${u.date}`,
        houseId: u.houseId,
        houseName: u.houseName,
        tab,
        text: upcomingText(u),
        since: when(u.date, s.asOf),
        action,
      }));
  const answered = s.houses.filter((h) => h.repliesReady);
  const replies = answered.reduce((sum, h) => sum + h.repliesReady, 0);
  return [
    ...s.houses
      .filter((h) => h.requests)
      .map((h) =>
        of(
          h,
          'request',
          'platforms',
          h.requests === 1
            ? 'A guest waits for your answer'
            : `${h.requests} guests wait for your answer`,
          'Answer',
        ),
      ),
    ...s.houses
      .filter((h) => h.doubleBookings)
      .map((h) => of(h, 'double', 'bookings', 'Two stays share the same nights', 'See the stays')),
    ...s.houses
      .filter((h) => h.urgentReviews)
      .map((h) => ({
        ...of(
          h,
          'danger',
          'reviews',
          h.urgentReviews === 1
            ? 'A guest wrote about a danger'
            : `${h.urgentReviews} guests wrote about a danger`,
          'Read it',
        ),
        query: { show: 'urgent' as const },
        topic: SAFETY,
      })),
    // A guest who waits is on the same tab, so the house is listed once.
    ...s.houses
      .filter((h) => h.channelProblem && !h.requests)
      .map((h) =>
        of(h, 'platforms', 'platforms', 'Airbnb or Booking.com needs you', 'See the problem'),
      ),
    ...late('rent', 'bookings', 'See the rent'),
    ...late('maintenance', 'maintenance', 'See the task'),
    ...s.houses.flatMap((h) =>
      h.reviewProblems.map((topic) => ({
        ...of(
          h,
          `review:${topic}`,
          'reviews',
          `Guests keep complaining about: ${topicName(topic)}`,
          'Read them',
        ),
        query: { topic, good: false },
        topic,
      })),
    ),
    // One line for all houses: they are read one after the other.
    ...(replies
      ? [
          {
            id: 'replies',
            houseId: answered.length === 1 ? answered[0]!.id : '',
            houseName: answered.length === 1 ? answered[0]!.name : `${answered.length} houses`,
            tab: 'reviews' as const,
            text:
              replies === 1
                ? 'A reply to a review is ready to read'
                : `${replies} replies to reviews are ready to read`,
            since: '',
            action: replies === 1 ? 'Read it' : 'Read them',
            query: { show: 'replies' as const },
          },
        ]
      : []),
  ];
}

/** The next seven days, today included. What is overdue is in `needs`. */
export const nextWeek = (s: PortfolioSummary): UpcomingItem[] =>
  s.upcoming.filter((u) => !u.overdue && u.date < addDays(s.asOf, 7));

/** One of Home's figures. Money is never added across currencies, so it has a line for each. */
export interface HomeFigure {
  id: string;
  label: string;
  lines: { value: string; note: string; tone: 'ok' | 'danger' | 'neutral' }[];
}

/** The rent of one currency that is due by the end of this month and not paid. */
export interface RentToCollect {
  currency: string;
  amount: number;
  count: number;
}

export interface HomeRents {
  open: RentToCollect[];
  /** The first unpaid rent after this month. */
  nextDue: string | null;
}

export function homeRents(
  tenancies: readonly { currency: string; tenancy: Tenancy }[],
  asOf: string,
): HomeRents {
  const open = new Map<string, RentToCollect>();
  let nextDue: string | null = null;
  for (const { currency, tenancy } of tenancies)
    for (const r of tenancy.rents) {
      if (r.paidOn) continue;
      if (r.dueOn.slice(0, 7) > asOf.slice(0, 7)) {
        if (!nextDue || r.dueOn < nextDue) nextDue = r.dueOn;
        continue;
      }
      const sum = open.get(currency) ?? { currency, amount: 0, count: 0 };
      open.set(currency, { currency, amount: sum.amount + r.amount, count: sum.count + 1 });
    }
  return { open: [...open.values()], nextDue };
}

/**
 * Home's four figures. `summaries` has one per currency, the one of most houses first: its money is of the houses in
 * that currency, its counts are of all of them. `rents`: null while there is no tenant (or they could not be read);
 * the arrivals then take the fourth place.
 */
export function homeFigures(
  summaries: readonly PortfolioSummary[],
  rents: HomeRents | null,
): HomeFigure[] {
  const all = summaries[0];
  if (!all) return [];
  const cur = (s: PortfolioSummary): string => s.currency ?? 'EUR';
  const income: HomeFigure = {
    id: 'income',
    label: 'Income this month',
    lines: summaries.map((s) => {
      const vs = change(s.incomeMonth, s.incomeLastMonth);
      return {
        value: wholeMoney(s.incomeMonth, cur(s)),
        note: vs ? `${vs.text} on last month` : '',
        tone: vs?.tone ?? 'neutral',
      };
    }),
  };
  const profit: HomeFigure = {
    id: 'profit',
    label: 'Profit this year',
    lines: summaries.map((s) => ({
      value: wholeMoney(s.netYtd, cur(s)),
      note: `${wholeMoney(s.costsYtd, cur(s))} costs`,
      tone: s.netYtd < 0 ? 'danger' : 'neutral',
    })),
  };
  const nights: HomeFigure = {
    id: 'nights',
    label: 'Nights booked this month',
    lines: [
      {
        value: percent(all.occupancyMonth),
        note:
          all.occupancy12m === null ? 'No short lets' : `${percent(all.occupancy12m)} over a year`,
        tone: 'neutral',
      },
    ],
  };
  const last: HomeFigure = rents
    ? {
        id: 'rents',
        label: 'Rent to collect this month',
        lines: rents.open.length
          ? rents.open.map((r) => ({
              value: wholeMoney(r.amount, r.currency),
              note: `${r.count} ${r.count === 1 ? 'rent' : 'rents'} not paid`,
              tone: 'neutral' as const,
            }))
          : [
              {
                value: 'All paid',
                note: rents.nextDue ? `Next is due ${when(rents.nextDue, all.asOf)}` : '',
                tone: 'neutral',
              },
            ],
      }
    : {
        id: 'arrivals',
        label: 'Arrivals this week',
        lines: [{ value: String(all.checkInsWeek), note: '', tone: 'neutral' }],
      };
  return [income, profit, nights, last];
}

/** Who is in a house today, and who comes next. */
export interface HouseNow {
  now: string;
  next: string | null;
}

const EMPTY: Record<RentalMode, string> = {
  'short-let': 'Empty tonight',
  'long-let': 'No tenant',
  'own-use': 'For your own use',
};

const holds = (s: CalendarStay, today: string): boolean =>
  s.from <= today && (s.to === null || s.to > today);

export function houseNow(h: CalendarHouse, today: string): HouseNow {
  const here = h.stays.find((s) => holds(s, today) && !s.tentative);
  const next = h.stays
    .filter((s) => s.from > today)
    .reduce<CalendarStay | null>((a, b) => (!a || b.from < a.from ? b : a), null);
  return {
    now: !here
      ? EMPTY[h.rentalMode]
      : here.kind === 'tenancy'
        ? `${here.name} lives here`
        : `${here.name} is here`,
    next: next
      ? `${next.name} ${next.kind === 'tenancy' ? 'moves in' : 'arrives'} ${when(next.from, today)}`
      : null,
  };
}
