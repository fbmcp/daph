// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The portal's own types for a user's houses (fbmcp-crud's real-estate API). The repository answers in these, so a
// change in the API shows up as a type error in data/, not as a surprise in a view.
// Days are ISO dates (yyyy-mm-dd); money is in the house's own currency.

export type PropertyType =
  'detached' | 'semi-detached' | 'terraced' | 'townhouse' | 'villa' | 'flat' | 'other';

export type SizeUnit = 'square-feet' | 'square-metres';

export type Tenure = 'freehold' | 'leasehold';

export type RentalMode = 'short-let' | 'long-let' | 'own-use';

export type BookingChannel = 'direct' | 'airbnb' | 'booking' | 'vrbo' | 'other';

export type BookingStatus = 'tentative' | 'confirmed' | 'cancelled';

export type MaintenanceCategory =
  'repair' | 'inspection' | 'cleaning' | 'garden' | 'safety' | 'renovation' | 'other';

export type MaintenancePriority = 'low' | 'normal' | 'high' | 'urgent';

export type MaintenanceStatus = 'planned' | 'in-progress' | 'done' | 'cancelled';

export type Recurrence = 'none' | 'monthly' | 'quarterly' | 'yearly';

export type LedgerKind = 'income' | 'expense';

export type LedgerCategory =
  | 'rent'
  | 'mortgage'
  | 'tax'
  | 'insurance'
  | 'utilities'
  | 'maintenance'
  | 'management'
  | 'furnishing'
  | 'other';

/** Which nights of a range a price is for: the weekend's are Friday's and Saturday's. */
export type NightsOfWeek = 'all' | 'weekend' | 'weekdays';

export interface HouseInput {
  name: string;
  address: string | null;
  postcode: string | null;
  /** The part of the city the house is in, such as Kemptown. */
  neighbourhood: string | null;
  city: string | null;
  country: string | null;
  /** The area it is in, from fbmcp-c's list of places (`HomePlace.id`): what links it to its market. */
  placeId: string | null;
  /** Three capitals, such as AED: what every amount of the house is in. */
  currency: string;
  type: PropertyType;
  tenure: Tenure;
  bedrooms: number | null;
  bathrooms: number | null;
  /** The internal floor area in square feet. */
  squareFeet: number | null;
  /** How its size is shown. */
  sizeUnit: SizeUnit;
  yearBuilt: number | null;
  purchasePrice: number | null;
  purchaseDate: string | null;
  /** What its owner thinks it is worth now. */
  currentValue: number | null;
  rentalMode: RentalMode;
  /** The usual price of a night; `Night` says what one night costs. */
  nightlyRate: number | null;
  monthlyRent: number | null;
  /** The usual shortest stay. */
  minNights: number | null;
  maxGuests: number | null;
  /** An IANA time zone, such as Asia/Dubai. */
  timeZone: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  latitude: number | null;
  longitude: number | null;
  notes: string | null;
  archived: boolean;
}

export interface House extends HouseInput {
  id: string;
  /** It belongs to several owners together; null: to the user alone. */
  ownership: string | null;
  /** The user may delete it, and say who else owns it. */
  manages: boolean;
  address: string;
  /** The outward part of the postcode (SW1A for SW1A 1AA): the key into the market data. */
  postcodeDistrict: string;
  createdAt: string;
  updatedAt: string;
}

/** How to reach a guest or a tenant. It replaces what was there. */
export interface StayContactInput {
  email: string | null;
  /** With its country code: only then is the person recognised by it. */
  phone: string | null;
}

export interface BookingInput {
  guestName: string;
  checkIn: string;
  checkOut: string;
  guests: number | null;
  channel: BookingChannel;
  grossAmount: number;
  fees: number;
  status: BookingStatus;
  notes: string | null;
  /** Null: the contact details stay as they are. */
  contact: StayContactInput | null;
}

export interface Booking extends Omit<BookingInput, 'contact'> {
  id: string;
  houseId: string;
  nights: number;
  netAmount: number;
  /** The platform it came from, such as Airbnb. It changes only there; null: it was entered here. */
  source: string | null;
  /** The platform's number for it. */
  reservationCode: string | null;
  /** The currency of its money when a platform gave one; null: the house's. */
  currency: string | null;
  /** It shares a night with another booking or a tenancy. */
  doubleBooked: boolean;
  /** The guest's details were deleted. */
  forgotten: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Everything that is kept about one guest or tenant, for the person themselves. */
export interface GuestCopy {
  /** The latest first. */
  stays: GuestStay[];
}

export interface GuestStay {
  id: string;
  kind: 'booking' | 'tenancy';
  house: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  from: string;
  to: string | null;
  guests: number | null;
  status: string | null;
  platform: string | null;
  reservationCode: string | null;
  /** What the guest or the platform wrote with the booking. */
  platformNotes: string | null;
  notes: string | null;
  /** The price of the stay, or the monthly rent. */
  amount: number;
  deposit: number | null;
  currency: string;
  addedAt: string;
  reviews: GuestStayReview[];
  /** The rents that were paid. */
  payments: GuestPayment[];
}

export interface GuestStayReview {
  platform: string;
  name: string | null;
  text: string | null;
  score: number | null;
  writtenAt: string;
  reply: string | null;
}

export interface GuestPayment {
  date: string;
  amount: number;
  description: string | null;
}

/** Who stays: how to reach them, and their other stays with the same owner. */
export interface StayContact {
  /** What the guest or tenant can give to say which stay is theirs. */
  code: string;
  email: string | null;
  phone: string | null;
  /** What the guest or the platform wrote with the booking. */
  message: string | null;
  /** The latest first. */
  otherStays: OtherStay[];
  /** The latest stay of others with the same phone, email or full name: the owner says whether it is the same person. */
  maybeSame: OtherStay[];
}

export interface OtherStay {
  id: string;
  kind: 'booking' | 'tenancy';
  houseId: string;
  houseName: string;
  name: string;
  from: string;
  /** Null: no end is agreed. */
  to: string | null;
  cancelled: boolean;
}

export interface TenancyInput {
  tenantName: string;
  startsOn: string;
  /** The day the tenant moves out; null: no end is agreed. */
  endsOn: string | null;
  monthlyRent: number;
  deposit: number | null;
  /** The day of the month the rent is due; in a shorter month, its last day. */
  rentDay: number;
  notes: string | null;
  /** Null: the contact details stay as they are. */
  contact: StayContactInput | null;
}

/** One month's rent of a tenancy. */
export interface Rent {
  dueOn: string;
  /** What was paid, or the monthly rent while it is not. */
  amount: number;
  /** Null: not paid. */
  paidOn: string | null;
  overdue: boolean;
}

/** A long let. It holds the house's nights as a booking does. */
export interface Tenancy extends Omit<TenancyInput, 'contact'> {
  id: string;
  houseId: string;
  /** Oldest first, up to the first one that is still to come and not paid. */
  rents: Rent[];
  /** The tenant's details were deleted. */
  forgotten: boolean;
  createdAt: string;
  updatedAt: string;
}

/** A price, a shortest stay, or both, for the nights of a range. What is null stays as it is. */
export interface PricesInput {
  from: string;
  /** The last night, included. */
  to: string;
  nights: NightsOfWeek;
  price: number | null;
  minNights: number | null;
  /** Takes the nights back to the house's usual price and shortest stay first. */
  reset: boolean;
}

/** What one night costs. */
export interface Night {
  night: string;
  price: number | null;
  minNights: number;
  /** It has a price or a shortest stay of its own. */
  own: boolean;
}

export interface MaintenanceInput {
  title: string;
  category: MaintenanceCategory;
  priority: MaintenancePriority;
  dueDate: string;
  status: MaintenanceStatus;
  vendor: string | null;
  estimatedCost: number | null;
  actualCost: number | null;
  completedOn: string | null;
  recurrence: Recurrence;
  notes: string | null;
  /** What guests complained about, when it is for that. Absent: it stays as it is. */
  reviewTopic?: string | null;
}

export interface MaintenanceTask extends MaintenanceInput {
  id: string;
  houseId: string;
  /** Still open and due before today. */
  overdue: boolean;
  /** Who of the people who help added it; null: the owner, or someone who does not help any more. */
  addedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

/** A saved task, and the next one when the save finished a recurring task. */
export interface MaintenanceSaved {
  task: MaintenanceTask;
  next: MaintenanceTask | null;
}

export interface LedgerInput {
  date: string;
  kind: LedgerKind;
  category: LedgerCategory;
  amount: number;
  description: string | null;
}

export interface LedgerEntry extends LedgerInput {
  id: string;
  houseId: string;
  /** Set when a finished maintenance task wrote this entry. */
  maintenanceTaskId: string | null;
  /** Set when this is the rent of a tenancy. */
  tenancyId: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Who may be told: only confirmed guests and tenants, or anyone who asks. */
export type FactAudience = 'booked' | 'anyone';

/** Something guests and tenants should know about a house, in the owner's words. */
export interface FactInput {
  /** The fact, or the answer to the question. */
  text: string;
  question: string | null;
  caveat: string | null;
  topic: string | null;
  audience: FactAudience;
}

export interface HouseFact extends FactInput {
  id: string;
  houseId: string;
  createdAt: string;
  updatedAt: string;
}

/** All of a house's entries, and how many characters they have and may have together. */
export interface HouseFacts {
  items: HouseFact[];
  used: number;
  limit: number;
}

/** A booking or a tenancy in the calendar of all houses. */
export interface CalendarStay {
  id: string;
  kind: 'booking' | 'tenancy';
  name: string;
  from: string;
  /** The day it ends, which is free again; null: no end. */
  to: string | null;
  tentative: boolean;
  channel: BookingChannel | null;
  source: string | null;
  doubleBooked: boolean;
}

/** A guest or a tenant, with the stay that is theirs. */
export interface Person {
  id: string;
  kind: 'booking' | 'tenancy';
  houseId: string;
  name: string;
  from: string;
  /** Null: no end is agreed. */
  to: string | null;
  cancelled: boolean;
}

export interface CalendarHouse {
  id: string;
  name: string;
  rentalMode: RentalMode;
  stays: CalendarStay[];
}
