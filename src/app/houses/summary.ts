// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// What the figures of the houses say: the strips, the first sentence, and the state on a card.

import type {
  HouseFigures,
  PortfolioSummary,
  RoiFigures,
  UpcomingItem,
} from '../data/models/portfolio';
import type { KpiCardItem } from '../ui/widgets/kpi-ribbon';
import { label, money, percent } from './words';

/** One line of the timeline, as a sentence. */
export function upcomingText(u: UpcomingItem): string {
  switch (u.kind) {
    case 'check-in':
      return `${u.title} checks in`;
    case 'check-out':
      return `${u.title} checks out`;
    case 'move-in':
      return `${u.title} moves in`;
    case 'move-out':
      return `${u.title} moves out`;
    case 'rent':
      return `Rent from ${u.title} is ${u.overdue ? 'overdue' : 'due'}`;
    default:
      return u.overdue ? `${u.title} is overdue` : `${u.title} is due`;
  }
}

/** The change of this month's income against last month's, as "+12%"; null without last month. */
export function change(
  now: number,
  before: number,
): { text: string; tone: 'ok' | 'danger' | 'neutral' } | null {
  if (!before) return null;
  const d = (now - before) / Math.abs(before);
  const text = `${d >= 0 ? '+' : '−'}${Math.abs(d * 100).toFixed(0)}%`;
  return { text, tone: Math.abs(d) < 0.005 ? 'neutral' : d > 0 ? 'ok' : 'danger' };
}

/** Without costs it is another figure, so it has another name. */
export const roiLabel = (r: RoiFigures): string => (r.costs ? 'ROI' : 'ROI before costs');

/** The headline figures of a summary (all houses, or one). */
export function summaryKpis(
  s: PortfolioSummary,
  currency: string,
  oneHouse = false,
): KpiCardItem[] {
  const vs = change(s.incomeMonth, s.incomeLastMonth);
  const items: KpiCardItem[] = [];
  if (!oneHouse) {
    items.push({
      id: 'houses',
      label: 'Houses',
      value: String(s.houseCount),
      sub: s.checkInsWeek ? `${s.checkInsWeek} check-ins this week` : 'No check-ins this week',
      clickable: false,
    });
  }
  items.push(
    {
      id: 'occupancy',
      label: 'Occupancy this month',
      value: percent(s.occupancyMonth),
      sub: s.occupancy12m === null ? 'No short lets' : `${percent(s.occupancy12m)} over 12 months`,
      clickable: false,
    },
    {
      id: 'income',
      label: 'Income this month',
      value: money(s.incomeMonth, currency),
      delta: vs?.text,
      tone: vs?.tone ?? 'neutral',
      sub: `${money(s.incomeLastMonth, currency)} last month`,
      clickable: false,
    },
    {
      id: 'net',
      label: 'Net this year',
      value: money(s.netYtd, currency),
      tone: s.netYtd < 0 ? 'danger' : 'neutral',
      sub: `${money(s.incomeYtd, currency)} in, ${money(s.costsYtd, currency)} out`,
      clickable: false,
    },
  );
  // One house shows its return with the amounts behind it, on its page.
  if (!oneHouse && s.roi) {
    items.push({
      id: 'roi',
      label: roiLabel(s.roi),
      value: percent(s.roi.rate, 1),
      tone: s.roi.rate < 0 ? 'danger' : 'neutral',
      sub: `${s.roi.houses} ${s.roi.houses === 1 ? 'house' : 'houses'}, last 12 full months`,
      clickable: false,
    });
  }
  items.push({
    id: 'maintenance',
    label: 'Maintenance',
    value: s.overdueTasks ? `${s.overdueTasks} overdue` : 'On track',
    tone: s.overdueTasks ? 'danger' : s.dueSoonTasks ? 'warn' : 'ok',
    sub: s.dueSoonTasks ? `${s.dueSoonTasks} due in the next 2 weeks` : 'Nothing due in 2 weeks',
    clickable: false,
  });
  return items;
}

/** How many rents are overdue, by house. */
export function lateRents(s: PortfolioSummary): Map<string, number> {
  const byHouse = new Map<string, number>();
  for (const u of s.upcoming)
    if (u.kind === 'rent' && u.overdue) byHouse.set(u.houseId, (byHouse.get(u.houseId) ?? 0) + 1);
  return byHouse;
}

/** One sentence on what needs the user, before any figure. */
export function verdict(s: PortfolioSummary): string {
  const parts: string[] = [];
  const guests = s.houses.reduce((sum, h) => sum + h.requests, 0);
  if (guests)
    parts.push(`${guests} ${guests === 1 ? 'guest waits' : 'guests wait'} for your answer`);
  const twice = s.houses.filter((h) => h.doubleBookings).map((h) => h.name);
  if (twice.length)
    parts.push(
      twice.length === 1
        ? `${twice[0]} is double booked`
        : `${twice.length} houses are double booked`,
    );
  const stuck = s.houses.filter((h) => h.channelProblem).length;
  if (stuck) parts.push(`the platforms need you for ${stuck} ${stuck === 1 ? 'house' : 'houses'}`);
  if (s.overdueTasks)
    parts.push(`${s.overdueTasks} overdue maintenance ${s.overdueTasks === 1 ? 'task' : 'tasks'}`);
  const rents = [...lateRents(s).values()].reduce((sum, n) => sum + n, 0);
  if (rents) parts.push(`${rents} overdue ${rents === 1 ? 'rent' : 'rents'}`);
  if (s.checkInsWeek)
    parts.push(
      `${s.checkInsWeek} ${s.checkInsWeek === 1 ? 'guest arrives' : 'guests arrive'} this week`,
    );
  if (s.dueSoonTasks)
    parts.push(
      `${s.dueSoonTasks} ${s.dueSoonTasks === 1 ? 'task is' : 'tasks are'} due within 2 weeks`,
    );
  if (!parts.length) return 'Nothing needs you this week.';
  const text = parts.join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1) + '.';
}

/** A house's state on its card, the most pressing thing first. */
export function houseState(
  h: HouseFigures,
  rentsLate: number,
): { text: string; tone: 'bad' | 'warn' | 'ok' } {
  if (h.requests)
    return {
      text: `${h.requests} ${h.requests === 1 ? 'guest waits' : 'guests wait'}`,
      tone: 'bad',
    };
  if (h.doubleBookings) return { text: 'Double booked', tone: 'bad' };
  if (h.channelProblem) return { text: 'Platforms need you', tone: 'bad' };
  const late = h.overdueTasks + rentsLate;
  if (late) return { text: `${late} overdue`, tone: 'bad' };
  if (h.openTasks) return { text: `${h.openTasks} open`, tone: 'warn' };
  return { text: 'On track', tone: 'ok' };
}

/** Where a card opens: the tab that solves what it says; null: the overview. */
export function firstTab(h: HouseFigures): 'platforms' | 'bookings' | null {
  if (h.requests) return 'platforms';
  if (h.doubleBookings) return 'bookings';
  return h.channelProblem ? 'platforms' : null;
}

export const text = (v: string | number | null | undefined): string =>
  v === null || v === undefined ? '' : String(v);

/** The tallest bar of the monthly chart, so each month's bars share one scale. */
export function monthScale(s: PortfolioSummary): number {
  return Math.max(1, ...s.months.flatMap((m) => [m.income, m.costs]));
}
