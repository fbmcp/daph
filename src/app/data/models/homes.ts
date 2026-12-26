// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

/** Homes for sale or rent, each counted once whatever the number of agencies that advertise it. */
export interface HomeMarket {
  /** The currency of its prices. */
  market: string;
  homes: number;
}

export interface HomeTotal {
  /** "" when the agencies do not say. */
  value: string;
  homes: number;
  /** Homes that show a price: the price figures are of these. */
  priced: number;
  p25: number | null;
  median: number | null;
  p75: number | null;
  /** The middle price per m² or sq ft. */
  medianRate: number | null;
}

export type HomePurpose = 'sale' | 'rent';
export type HomeGrouping = 'region' | 'area' | 'property_type' | 'bedrooms';

/** An area of a city. Without a position it is in the tables but not on the map. */
export interface HomePlace {
  id: string;
  name: string;
  /** Other names people know it by. */
  also: string[];
  lat: number | null;
  lon: number | null;
}

/** A city with its prices by area: from its register, or what homes are offered for. */
export interface HomeCity {
  id: string;
  name: string;
  currency: string;
  /** Who the figures and the map come from: their licences ask for one line. */
  credit: string;
  /** The prices are what homes are offered for now, not what they went for. */
  asking: boolean;
  kinds: HomePurpose[];
  /** The coast as lines of [longitude, latitude]. */
  outline: (readonly [number, number])[][];
  places: HomePlace[];
}

export type HomeKind = 'apartment' | 'house';
export type HomeState = 'ready' | 'offplan';

export interface AreaQuery {
  city: string;
  kind: HomePurpose;
  /** Null: all homes. */
  type: HomeKind | null;
  state: HomeState | null;
  bedrooms: number | null;
}

/** An area's homes of the last 12 months. The figures are null when it has too few. */
export interface HomeArea {
  placeId: string | null;
  name: string;
  homes: number;
  /** A rent is for a year. */
  median: number | null;
  /** Per m². */
  rate: number | null;
  /** The rate against the 12 months before, as a share. */
  change: number | null;
}

export interface HomeAreas {
  currency: string;
  from: string | null;
  to: string | null;
  areas: HomeArea[];
}

/** A home to compare: only where it is and what it is. */
export interface HomeToCompare {
  placeId: string;
  type: HomeKind;
  bedrooms: number | null;
  /** In m². */
  size: number | null;
  /** The day it was bought. */
  since: string | null;
}

/** What similar homes went for in the last 12 months, or are offered for now. */
export interface SimilarHomes {
  /**
   * Which homes count as similar: same area, type, bedrooms and about the same size (`size`), any size (`bedrooms`), any
   * bedrooms (`type`), or anywhere in the city (`city`).
   */
  level: 'size' | 'bedrooms' | 'type' | 'city';
  homes: number;
  p25: number | null;
  median: number | null;
  p75: number | null;
  rateP25: number | null;
  medianRate: number | null;
  rateP75: number | null;
}

export interface HomeComparison {
  place: string;
  city: string;
  currency: string;
  credit: string;
  /** The prices are what homes are offered for now, not what they went for. */
  asking: boolean;
  sale: SimilarHomes | null;
  /** For a year. */
  rent: SimilarHomes | null;
  /** The middle price per m² of the area around the day it was bought, and now. */
  since: { then: number; now: number } | null;
}
