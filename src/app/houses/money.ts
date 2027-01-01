// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// What the Financials page says, as pure functions over fbmcp-crud's answers.

import type { Rent, Tenancy } from '../data/models/houses';
import type { CurrencyMoney, HouseFigures, MoneyPart } from '../data/models/portfolio';
import type { KpiCardItem } from '../ui/widgets/kpi-ribbon';
import { addDays, day, label, percent, shiftMonth, wholeMoney } from './words';

export type MoneyPeriod = 'month' | 'year' | 'last-year' | '12-months';

export const MONEY_PERIODS: readonly { id: MoneyPeriod; label: string }[] = [
  { id: 'month', label: 'This month' },
  { id: 'year', label: 'This year' },
  { id: 'last-year', label: 'Last year' },
  { id: '12-months', label: '12 months' },
];

/** The first day of a period and the day after its last one: whole months, this month included as on Home. */
export function periodRange(p: MoneyPeriod, today: string): { from: string; to: string } {
  const month = today.slice(0, 7);
  const year = Number(today.slice(0, 4));
  const next = shiftMonth(month, 1) + '-01';
  switch (p) {
    case 'month':
      return { from: month + '-01', to: next };
    case 'year':
      return { from: `${year}-01-01`, to: next };
    case 'last-year':
      return { from: `${year - 1}-01-01`, to: `${year}-01-01` };
    case '12-months':
      return { from: shiftMonth(month, -11) + '-01', to: next };
  }
}

export const rangeText = (r: { from: string; to: string }): string => {
  const last = addDays(r.to, -1);
  return `${day(r.from, last)} to ${day(last)}`;
};

/** A rent that is not paid. */
export interface OpenRent {
  tenancy: Tenancy;
  rent: Rent;
  houseName: string;
  currency: string;
}

/** Every rent that is not paid, up to each tenant's next one, the oldest first. */
export function openRents(
  tenancies: readonly Tenancy[],
  houses: ReadonlyMap<string, HouseFigures>,
): OpenRent[] {
  return tenancies
    .flatMap((tenancy) => {
      const house = houses.get(tenancy.houseId);
      return house
        ? tenancy.rents
            .filter((r) => !r.paidOn)
            .map((rent) => ({ tenancy, rent, houseName: house.name, currency: house.currency }))
        : [];
    })
    .sort((a, b) => a.rent.dueOn.localeCompare(b.rent.dueOn));
}

/** The page's first sentence, on the rents; null when no rent is asked for. */
export function rentsVerdict(open: readonly OpenRent[], today: string): string | null {
  if (!open.length) return null;
  const late = open.filter((r) => r.rent.overdue);
  if (late.length === 1) return `The rent of ${late[0]!.tenancy.tenantName} is overdue.`;
  if (late.length) return `${late.length} rents are overdue.`;
  if (open[0]!.rent.dueOn <= today)
    return `The rent of ${open[0]!.tenancy.tenantName} is due today.`;
  return 'Every rent that was due is paid.';
}

export function moneyFigures(m: CurrencyMoney): KpiCardItem[] {
  return [
    {
      id: 'income',
      label: 'Income',
      value: wholeMoney(m.income, m.currency),
      clickable: false,
    },
    { id: 'costs', label: 'Costs', value: wholeMoney(m.costs, m.currency), clickable: false },
    {
      id: 'profit',
      label: 'Profit',
      value: wholeMoney(m.net, m.currency),
      tone: m.net < 0 ? 'danger' : 'neutral',
      sub:
        m.net > 0 && m.income > 0
          ? `${percent(m.net / m.income)} of the income is left`
          : undefined,
      clickable: false,
    },
  ];
}

/** One line of "where it comes from" or "where it goes", with its bar against the largest line. */
export interface PartLine {
  id: string;
  label: string;
  amount: string;
  share: number;
}

export function partLines(parts: readonly MoneyPart[], currency: string): PartLine[] {
  const top = Math.max(1, ...parts.map((p) => p.amount));
  return parts.map((p) => ({
    id: p.category ?? 'bookings',
    label: p.category ? label(p.category) : 'Bookings',
    amount: wholeMoney(p.amount, currency),
    share: Math.max(0, p.amount / top) * 100,
  }));
}
