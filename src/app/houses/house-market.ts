// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The pure side of "my house against its market": what to ask, and what the answer means in words.

import type { House } from '../data/models/houses';
import type {
  HomeComparison,
  HomeKind,
  HomePurpose,
  HomeToCompare,
  SimilarHomes,
} from '../data/models/homes';
import { money, squareMetres, versus } from './houses-model';

/** What the registers call the house: null when they have no word for it. */
export function homeKind(h: House): HomeKind | null {
  return h.type === 'other' ? null : h.type === 'flat' ? 'apartment' : 'house';
}

/** What to ask for a house: only where it is and what it is. Null without an area or a type. */
export function toCompare(h: House): HomeToCompare | null {
  const type = homeKind(h);
  return h.placeId && type
    ? {
        placeId: h.placeId,
        type,
        bedrooms: h.bedrooms ?? null,
        size: h.squareFeet ? squareMetres(h.squareFeet) : null,
        since: h.purchaseDate ?? null,
      }
    : null;
}

/** One amount of a house beside similar homes; all of one unit, the price or the price per m². */
export interface Against {
  mine: number;
  median: number;
  low: number | null;
  high: number | null;
  perMetre: boolean;
}

/**
 * The amount against the similar homes. Homes of about the same size compare by price. In a wider group the size
 * differs, so they compare per m²; without a size only the same bedrooms in the same area are close enough.
 */
export function against(
  amount: number | null | undefined,
  size: number | null,
  s: SimilarHomes | null,
  sizesCompare = true,
): Against | null {
  if (!amount || !s || s.median === null) return null;
  if (s.level === 'size' || ((!size || !sizesCompare) && s.level === 'bedrooms'))
    return { mine: amount, median: s.median, low: s.p25, high: s.p75, perMetre: false };
  if (!size || !sizesCompare || s.medianRate === null) return null;
  return {
    mine: amount / size,
    median: s.medianRate,
    low: s.rateP25,
    high: s.rateP75,
    perMetre: true,
  };
}

/** "214 sales of 2-bedroom apartments of about the same size in Dubai Marina". */
export function similarText(
  s: SimilarHomes,
  purpose: HomePurpose,
  home: HomeToCompare,
  c: HomeComparison,
): string {
  const n = s.homes.toLocaleString('en-GB');
  const beds =
    s.level === 'type' || home.bedrooms === null
      ? ''
      : home.bedrooms === 0
        ? 'studio '
        : `${home.bedrooms >= 7 ? '7' : home.bedrooms}-bedroom `;
  const size = s.level === 'size' ? ' of about the same size' : '';
  const where = s.level === 'city' ? c.city : c.place;
  if (c.asking)
    return `${n} homes ${purpose === 'sale' ? 'for sale' : 'to let'} in ${where} now: ${beds}${home.type}s${size}`;
  const what = purpose === 'sale' ? 'sales' : 'new rents';
  return `${n} ${what} of ${beds}${home.type}s${size} in ${where}, last 12 months`;
}

export interface MarketSide {
  title: string;
  against: Against | null;
  similar: SimilarHomes;
  /** Which homes it is compared with. */
  group: string;
}

export interface HouseMarket {
  verdict: string;
  currency: string;
  /** Against what homes are offered for, not what they went for. */
  asking: boolean;
  sale: MarketSide | null;
  rent: MarketSide | null;
  /** How prices in the area moved since it was bought, and how the house's own value did. */
  since: { market: number; mine: number | null; year: string; atMarket: number | null } | null;
  credit: string;
}

/** The middle figures come in steps of about 2%, so a smaller move than this may be none. */
export const STEADY = 0.03;
/** "+12%"; a share that is measured exactly. */
export const signedPercent = (share: number): string =>
  `${share >= 0 ? '+' : '−'}${Math.abs(share * 100).toFixed(0)}%`;
/** How a market moved: "+12%", or "steady" when the move is too small to tell. */
export const moveText = (share: number): string =>
  Math.abs(share) < STEADY ? 'steady' : signedPercent(share);

const range = (s: SimilarHomes, currency: string): string =>
  s.p25 !== null && s.p75 !== null
    ? `${shortMoney(s.p25, currency)} to ${shortMoney(s.p75, currency)}`
    : money(s.median, currency);

/** Money for the ends of a range: a small amount in full, because "AED 21k" hides the difference. */
export const shortMoney = (v: number, currency: string): string =>
  Math.abs(v) < 100_000
    ? `${money(0, currency).replace('0', '')}${Math.round(v).toLocaleString('en-GB')}`
    : money(v, currency);

/** The comparison in words and figures. The market is null when nothing similar was sold or rented. */
export function houseMarket(h: House, home: HomeToCompare, c: HomeComparison): HouseMarket | null {
  if (!c.sale && !c.rent) return null;
  // Amounts in another currency are not converted: then only the market shows.
  const same = h.currency === c.currency;
  const yearly = h.rentalMode === 'long-let' && h.monthlyRent ? h.monthlyRent * 12 : null;
  const sale = against(same ? h.currentValue : null, home.size, c.sale);
  const rent = against(
    same ? yearly : null,
    home.size,
    c.rent,
    c.asking || home.type === 'apartment',
  );
  const where = (s: SimilarHomes) => (s.level === 'city' ? c.city : c.place);

  const said: string[] = [];
  const [prices, rents] = c.asking ? ['the asking price of ', 'the asking rent of '] : ['', ''];
  const [sell, let_] = c.asking
    ? ['are offered for', 'are offered to let for']
    : ['sell for', 'rent for'];
  if (sale)
    said.push(`Your home is ${verdictOf(sale)} ${prices}similar homes in ${where(c.sale!)}.`);
  else if (c.sale)
    said.push(`Similar homes in ${where(c.sale)} ${sell} ${range(c.sale, c.currency)}.`);
  // The two sides pick their group on their own: the rent says its place unless the sentence before did.
  const told = !!c.sale && !!c.rent && where(c.sale) === where(c.rent);
  if (rent)
    said.push(
      told
        ? `Its rent is ${verdictOf(rent)} ${rents}similar homes.`
        : `Its rent is ${verdictOf(rent)} ${rents}similar homes in ${where(c.rent!)}.`,
    );
  else if (c.rent) {
    const cost = `${range(c.rent, c.currency)} a year`;
    said.push(
      told ? `They ${let_} ${cost}.` : `Similar homes in ${where(c.rent)} ${let_} ${cost}.`,
    );
  }

  const moved = c.since ? c.since.now / c.since.then - 1 : null;
  return {
    verdict: said.join(' '),
    currency: c.currency,
    asking: c.asking,
    sale: c.sale && {
      title: sale ? 'Worth now' : c.asking ? 'What others ask' : 'What it could sell for',
      against: sale,
      similar: c.sale,
      group: similarText(c.sale, 'sale', home, c),
    },
    rent: c.rent && {
      title: rent
        ? 'Rent, a year'
        : c.asking
          ? 'What others ask as rent, a year'
          : 'What it could rent for, a year',
      against: rent,
      similar: c.rent,
      group: similarText(c.rent, 'rent', home, c),
    },
    since:
      moved === null || !h.purchaseDate
        ? null
        : {
            market: moved,
            mine: h.purchasePrice && h.currentValue ? h.currentValue / h.purchasePrice - 1 : null,
            year: h.purchaseDate.slice(0, 4),
            atMarket: same && h.purchasePrice ? h.purchasePrice * (1 + moved) : null,
          },
    // The figures here are the register's; the map's part of the credit belongs to the map.
    credit: c.asking ? '' : (c.credit.split(' · ')[0] ?? ''),
  };
}

const verdictOf = (a: Against): string => versus(a.mine, a.median);

/** The short form on a house's card: "8% above similar homes". */
export function marketHint(m: HouseMarket | null): string | null {
  if (!m) return null;
  const [price, rent, sell] = m.asking
    ? ['asking prices nearby', 'asking rents nearby', 'are offered for']
    : ['similar homes', 'similar homes', 'sell for'];
  if (m.sale?.against) return `${capital(verdictOf(m.sale.against))} ${price}`;
  if (m.rent?.against) return `Rent ${verdictOf(m.rent.against)} ${rent}`;
  return m.sale ? `Similar homes ${sell} ${range(m.sale.similar, m.currency)}` : null;
}

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
