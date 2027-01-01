// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// What a form sends to the API.

import type {
  BookingInput,
  FactInput,
  HouseInput,
  LedgerInput,
  MaintenanceInput,
  MaintenanceTask,
  PricesInput,
  StayContactInput,
  TenancyInput,
} from '../data/models/houses';
import { str, taskDraft } from './drafts';
import { type Draft, findPlace, type PlaceOption } from './fields';
import { text } from './summary';
import { SQ_FT_PER_SQ_M } from './words';

const optStr = (d: Draft, k: string): string | null => str(d, k) || null;

const optNum = (d: Draft, k: string): number | null =>
  str(d, k) === '' ? null : Number(str(d, k));

const num = (d: Draft, k: string): number => Number(str(d, k) || 0);

export function houseInput(d: Draft, places: readonly PlaceOption[] = []): HouseInput {
  const size = optNum(d, 'size');
  const metres = str(d, 'sizeUnit') === 'square-metres';
  return {
    name: str(d, 'name'),
    placeId: findPlace(str(d, 'place'), places)?.id ?? optStr(d, 'place'),
    currency: str(d, 'currency'),
    postcode: optStr(d, 'postcode'),
    address: optStr(d, 'address'),
    neighbourhood: optStr(d, 'neighbourhood'),
    city: optStr(d, 'city'),
    country: optStr(d, 'country'),
    type: str(d, 'type') as HouseInput['type'],
    tenure: str(d, 'tenure') as HouseInput['tenure'],
    bedrooms: optNum(d, 'bedrooms'),
    bathrooms: optNum(d, 'bathrooms'),
    squareFeet: size === null ? null : Math.round(metres ? size * SQ_FT_PER_SQ_M : size),
    sizeUnit: str(d, 'sizeUnit') as HouseInput['sizeUnit'],
    yearBuilt: optNum(d, 'yearBuilt'),
    rentalMode: str(d, 'rentalMode') as HouseInput['rentalMode'],
    nightlyRate: optNum(d, 'nightlyRate'),
    monthlyRent: optNum(d, 'monthlyRent'),
    minNights: optNum(d, 'minNights'),
    maxGuests: optNum(d, 'maxGuests'),
    timeZone: optStr(d, 'timeZone'),
    contactEmail: optStr(d, 'contactEmail'),
    contactPhone: optStr(d, 'contactPhone'),
    latitude: optNum(d, 'latitude'),
    longitude: optNum(d, 'longitude'),
    purchasePrice: optNum(d, 'purchasePrice'),
    purchaseDate: optStr(d, 'purchaseDate'),
    currentValue: optNum(d, 'currentValue'),
    notes: optStr(d, 'notes'),
    archived: d['archived'] === true,
  };
}

const contactInput = (d: Draft): StayContactInput | null =>
  'phone' in d ? { phone: optStr(d, 'phone'), email: optStr(d, 'email') } : null;

export function bookingInput(d: Draft): BookingInput {
  return {
    contact: contactInput(d),
    guestName: str(d, 'guestName'),
    status: str(d, 'status') as BookingInput['status'],
    checkIn: str(d, 'checkIn'),
    checkOut: str(d, 'checkOut'),
    guests: optNum(d, 'guests'),
    channel: str(d, 'channel') as BookingInput['channel'],
    grossAmount: num(d, 'grossAmount'),
    fees: num(d, 'fees'),
    notes: optStr(d, 'notes'),
  };
}

export function tenancyInput(d: Draft): TenancyInput {
  return {
    contact: contactInput(d),
    tenantName: str(d, 'tenantName'),
    startsOn: str(d, 'startsOn'),
    endsOn: optStr(d, 'endsOn'),
    monthlyRent: num(d, 'monthlyRent'),
    deposit: optNum(d, 'deposit'),
    rentDay: num(d, 'rentDay'),
    notes: optStr(d, 'notes'),
  };
}

export function pricesInput(d: Draft): PricesInput {
  return {
    from: str(d, 'from'),
    to: str(d, 'to'),
    nights: str(d, 'nights') as PricesInput['nights'],
    price: optNum(d, 'price'),
    minNights: optNum(d, 'minNights'),
    reset: d['reset'] === true,
  };
}

export function taskInput(d: Draft): MaintenanceInput {
  return {
    title: str(d, 'title'),
    category: str(d, 'category') as MaintenanceInput['category'],
    priority: str(d, 'priority') as MaintenanceInput['priority'],
    dueDate: str(d, 'dueDate'),
    status: str(d, 'status') as MaintenanceInput['status'],
    recurrence: str(d, 'recurrence') as MaintenanceInput['recurrence'],
    vendor: optStr(d, 'vendor'),
    estimatedCost: optNum(d, 'estimatedCost'),
    actualCost: optNum(d, 'actualCost'),
    completedOn: optStr(d, 'completedOn'),
    notes: optStr(d, 'notes'),
  };
}

export function entryInput(d: Draft): LedgerInput {
  return {
    date: str(d, 'date'),
    kind: str(d, 'kind') as LedgerInput['kind'],
    category: str(d, 'category') as LedgerInput['category'],
    amount: num(d, 'amount'),
    description: optStr(d, 'description'),
  };
}

export function factInput(d: Draft): FactInput {
  return {
    text: str(d, 'text'),
    question: optStr(d, 'question'),
    caveat: optStr(d, 'caveat'),
    topic: optStr(d, 'topic'),
    audience: str(d, 'audience') as FactInput['audience'],
  };
}

/** A task as "done today", keeping everything else: the one-click "Mark done". */
export function doneInput(t: MaintenanceTask, today: string): MaintenanceInput {
  return { ...taskInput(taskDraft(t, today)), status: 'done', completedOn: today };
}
