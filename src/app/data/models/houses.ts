// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The portal's own types for a user's houses (fbmcp-crud's real-estate API). The repository answers in these, so a
// change in the API shows up as a type error in data/, not as a surprise in a view.
// Days are ISO dates (yyyy-mm-dd); money is in the workspace's currency.

export type PropertyType = 'detached' | 'semi-detached' | 'terraced' | 'flat' | 'other';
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
export type UpcomingKind = 'check-in' | 'check-out' | 'maintenance';

export interface HouseInput {
  name: string;
  address: string | null;
  postcode: string;
  /** The part of the city the house is in, such as Kemptown. */
  neighbourhood: string | null;
  city: string | null;
  country: string | null;
  type: PropertyType;
  tenure: Tenure;
  bedrooms: number | null;
  bathrooms: number | null;
  /** The internal floor area in square feet. */
  squareFeet: number | null;
  yearBuilt: number | null;
  purchasePrice: number | null;
  purchaseDate: string | null;
  rentalMode: RentalMode;
  nightlyRate: number | null;
  monthlyRent: number | null;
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
  createdAt: string;
  updatedAt: string;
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

export interface HouseFigures {
  id: string;
  name: string;
  postcode: string;
  rentalMode: RentalMode;
  archived: boolean;
  occupancyMonth: number | null;
  incomeMonth: number;
  incomeYtd: number;
  netYtd: number;
  net12m: number;
  /** Net income of the last 12 months over the purchase price. */
  yield: number | null;
  openTasks: number;
  overdueTasks: number;
  next: UpcomingItem | null;
}

/**
 * The figures of all of a user's active houses, or of one house. Income is confirmed bookings (net, spread over their
 * nights) plus ledger income; costs are ledger expenses. `months` runs oldest first and ends with this month.
 */
export interface PortfolioSummary {
  asOf: string;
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
}
