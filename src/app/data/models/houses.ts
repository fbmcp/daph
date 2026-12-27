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
export type UpcomingKind =
  'check-in' | 'check-out' | 'maintenance' | 'move-in' | 'move-out' | 'rent';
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
  address: string;
  /** The outward part of the postcode (SW1A for SW1A 1AA): the key into the market data. */
  postcodeDistrict: string;
  createdAt: string;
  updatedAt: string;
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
}

export interface Booking extends BookingInput {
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
  createdAt: string;
  updatedAt: string;
}

/** How to reach a platform's guest. */
export interface BookingContact {
  email: string | null;
  phone: string | null;
  /** What the guest or the platform wrote with the booking. */
  message: string | null;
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
export interface Tenancy extends TenancyInput {
  id: string;
  houseId: string;
  /** Oldest first, up to the first one that is still to come and not paid. */
  rents: Rent[];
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

export interface UpcomingItem {
  date: string;
  kind: UpcomingKind;
  houseId: string;
  houseName: string;
  itemId: string;
  title: string;
  overdue: boolean;
}

export interface MonthFigures {
  /** yyyy-mm */
  month: string;
  income: number;
  costs: number;
  net: number;
  occupancy: number | null;
}

/**
 * What a purchase earned over the last 12 full months, before the mortgage. There is none when the owner has not
 * entered enough for one; the pages then leave it out and say nothing.
 */
export interface RoiFigures {
  income: number;
  /** All costs but the mortgage. */
  costs: number;
  net: number;
  purchasePrice: number;
  /** Net over the purchase price. */
  rate: number;
  mortgage: number;
  /** How many houses these figures are of. */
  houses: number;
}

export interface HouseFigures {
  id: string;
  name: string;
  postcode: string | null;
  placeId: string | null;
  currency: string;
  rentalMode: RentalMode;
  archived: boolean;
  occupancyMonth: number | null;
  incomeMonth: number;
  incomeYtd: number;
  netYtd: number;
  net12m: number;
  roi: RoiFigures | null;
  openTasks: number;
  overdueTasks: number;
  /** Guests at the platforms who wait for an answer. */
  requests: number;
  /** How many of its bookings, now or to come, share a night with another one or a tenancy. */
  doubleBookings: number;
  /** Something with the platforms needs the owner, or keeps failing. */
  channelProblem: boolean;
  /** Reviews that tell of a danger the owner has not dealt with. */
  urgentReviews: number;
  /** What guests keep complaining about, without what a task is open for. */
  reviewProblems: string[];
  /** Replies to reviews that wait to be read and posted. */
  repliesReady: number;
  next: UpcomingItem | null;
}

/** 'keeps-coming-up': 3 complaints or more. 'goes-well': 3 or more praise it, and they are 8 in 10. */
export type ReviewLabel = 'none' | 'goes-well' | 'goes-wrong' | 'keeps-coming-up';
/** 'sent': the platform has it but does not show it yet. */
export type ReplyState = 'none' | 'ready' | 'sending' | 'sent' | 'posted' | 'discarded';

export interface ReviewTopic {
  topic: string;
  good: boolean;
  /** The guest's words; null when the owner added the subject. */
  quote: string | null;
}

export interface ReviewReply {
  state: ReplyState;
  /** While it is not posted. */
  text: string | null;
  /** Null while it is not translated, and when it is in English. */
  english: string | null;
  /** The owner wrote or changed it. */
  edited: boolean;
  /** The guest changed the review after that. */
  outdated: boolean;
  /** Why it could not be posted. */
  error: string | null;
  at: string | null;
  /** The platform still takes a reply. */
  canPost: boolean;
}

export interface Review {
  id: string;
  houseId: string;
  houseName: string;
  checkIn: string | null;
  checkOut: string | null;
  platform: string;
  guestName: string | null;
  /** Null when the guest gave only a score, or the review is hidden. */
  text: string | null;
  english: string | null;
  language: string | null;
  /** Out of 10. */
  score: number | null;
  /** Hidden until the owner has reviewed the guest too. */
  hidden: boolean;
  writtenAt: string;
  /** Its subjects were looked for. */
  sorted: boolean;
  urgent: boolean;
  topics: ReviewTopic[];
  reply: ReviewReply;
}

export interface ReviewTopicCount {
  /** Null: of all houses together, which has no label. */
  houseId: string | null;
  houseName: string | null;
  topic: string;
  praise: number;
  complaints: number;
  label: ReviewLabel;
  hasTask: boolean;
}

/** The last 12 months, without the hidden reviews. */
export interface ReviewSummary {
  /** This portal reads reviews. */
  available: boolean;
  count: number;
  /** With a text, but not sorted yet: the figures will still change. */
  unsorted: number;
  urgent: number;
  repliesReady: number;
  platforms: { platform: string; count: number; score: number | null }[];
  /** The most complaints first. */
  topics: ReviewTopicCount[];
  /** What keeps coming up, house by house. */
  problems: ReviewTopicCount[];
}

export interface ReviewFilter {
  houseId?: string;
  topic?: string;
  good?: boolean;
  urgent?: boolean;
  replyReady?: boolean;
}

/**
 * The figures of all of a user's active houses, or of one house. Income is confirmed bookings (net, spread over their
 * nights) plus ledger income; costs are ledger expenses. Money is never added across currencies: it is of the houses in
 * `currency`, while the counts, the occupancy and the timeline are of all of them. `months` runs oldest first and ends with this month.
 */
export interface PortfolioSummary {
  asOf: string;
  currency: string | null;
  /** Every currency the houses are in, the one of most houses first. */
  currencies: string[];
  houseCount: number;
  occupancyMonth: number | null;
  occupancy12m: number | null;
  incomeMonth: number;
  incomeLastMonth: number;
  incomeYtd: number;
  costsMonth: number;
  costsYtd: number;
  netYtd: number;
  overdueTasks: number;
  dueSoonTasks: number;
  checkInsWeek: number;
  months: MonthFigures[];
  upcoming: UpcomingItem[];
  houses: HouseFigures[];
  /** Of the houses in `currency` that have one. */
  roi: RoiFigures | null;
}

/** The money of a period, of the houses in one currency. It counts as in `PortfolioSummary`. */
export interface CurrencyMoney {
  currency: string;
  income: number;
  costs: number;
  net: number;
  months: MonthFigures[];
  /** What the income and the costs are made of, the largest first. */
  incomeParts: MoneyPart[];
  costParts: MoneyPart[];
  houses: HouseMoney[];
}

export interface MoneyPart {
  /** Null: bookings. */
  category: LedgerCategory | null;
  amount: number;
}

export interface HouseMoney {
  id: string;
  name: string;
  income: number;
  costs: number;
  net: number;
}

/** What an account on a platform does for a house; "reading": the bookings it already had are on their way. */
export type PlatformAccountState = 'off' | 'wrong-amount' | 'reading' | 'selling';

export interface PlatformAccount {
  id: string;
  /** Such as Airbnb. */
  platform: string;
  state: PlatformAccountState;
  error: string | null;
}

/** A guest on a platform who waits for an answer. */
export interface PlatformRequest {
  id: string;
  /** A stay, a change to one they have, or a question. */
  kind: 'booking' | 'change' | 'inquiry';
  guestName: string;
  /** Null: the platform's dates could not be read. */
  checkIn: string | null;
  checkOut: string | null;
  guests: number | null;
  amount: number | null;
  currency: string | null;
  /** When the platform stops waiting; null: it does not say. */
  answerBy: string | null;
  /** Why it cannot be accepted. */
  clash: string | null;
}

/** How a house stands on the platforms. */
export interface PlatformStatus {
  /** Whether this installation can sell on platforms at all. */
  available: boolean;
  /** Null: the house was never put on them. */
  state: 'open' | 'closed' | null;
  /** An account can be linked now. */
  ready: boolean;
  /** Its free nights are open there. */
  live: boolean;
  /** Changes are on their way. */
  waiting: boolean;
  lastSentAt: string | null;
  lastReceivedAt: string | null;
  lastCheckedAt: string | null;
  error: string | null;
  /** The details the platforms need and the house does not have. */
  missing: { field: string; text: string }[];
  accounts: PlatformAccount[];
  requests: PlatformRequest[];
}

export type DeclineReason =
  'dates-not-available' | 'not-a-good-fit' | 'waiting-for-better-reservation' | 'not-comfortable';

export interface PlatformAnswer {
  accept: boolean;
  reason?: DeclineReason;
  /** What the guest reads with a no. */
  message?: string;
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
