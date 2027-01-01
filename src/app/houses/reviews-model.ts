// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// What the reviews' views say, as pure functions over fbmcp-crud's answers.

import type { MaintenanceCategory, MaintenanceInput } from '../data/models/houses';
import type { ReviewFilter, ReviewLabel, ReviewSummary } from '../data/models/reviews';
import { addDays } from './words';

/** The subject of a danger. */
export const SAFETY = 'safety';

/** The longest reply that is taken. */
export const MAX_REPLY = 1000;

/** What the owner can pick for a review; any other word or two is fine too. */
export const TOPICS: readonly string[] = [
  'cleanliness',
  'location',
  'check-in',
  'host',
  'wifi',
  'noise',
  'beds',
  'kitchen',
  'bathroom',
  'hot water',
  'heating and cooling',
  'parking',
  'value',
  'not as described',
  SAFETY,
  'appliances',
  'space',
];

export const topicName = (topic: string): string =>
  topic === 'wifi' ? 'Wi-Fi' : topic.charAt(0).toUpperCase() + topic.slice(1);

export const LABEL_NAMES: Record<ReviewLabel, string> = {
  'keeps-coming-up': 'Keeps coming up',
  'goes-wrong': 'Goes wrong',
  'goes-well': 'Goes well',
  none: '',
};

const SCORE = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
export const outOfTen = (score: number): string => `${SCORE.format(score)} out of 10`;

const people = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export const complaintsText = (n: number): string => people(n, 'complaint', 'complaints');
export const praiseText = (n: number): string => people(n, 'guest likes it', 'guests like it');

/** The first sentence about the reviews. */
export function reviewsVerdict(s: ReviewSummary): string {
  if (!s.count) return 'No reviews in the last 12 months.';
  const parts = [`${people(s.count, 'review', 'reviews')} in the last 12 months`];
  if (s.urgent) parts.push(`${people(s.urgent, 'tells of a danger', 'tell of a danger')}`);
  if (s.problems.length)
    parts.push(people(s.problems.length, 'thing keeps coming up', 'things keep coming up'));
  if (s.repliesReady)
    parts.push(people(s.repliesReady, 'reply is ready to read', 'replies are ready to read'));
  return parts.join(', ') + '.';
}

const CATEGORY: Record<string, MaintenanceCategory> = {
  cleanliness: 'cleaning',
  [SAFETY]: 'safety',
  location: 'other',
  'check-in': 'other',
  host: 'other',
  noise: 'other',
  value: 'other',
  'not as described': 'other',
  space: 'other',
  parking: 'other',
};

/** The task for what guests complain about. Once it is done, only later complaints count. */
export function reviewTask(topic: string, today: string): MaintenanceInput {
  const danger = topic === SAFETY;
  return {
    title: danger
      ? 'Check the danger a guest wrote about'
      : `Fix what guests complain about: ${topicName(topic)}`,
    category: CATEGORY[topic] ?? 'repair',
    priority: danger ? 'urgent' : 'normal',
    dueDate: danger ? today : addDays(today, 7),
    status: 'planned',
    recurrence: 'none',
    vendor: null,
    estimatedCost: null,
    actualCost: null,
    completedOn: null,
    notes: null,
    reviewTopic: topic,
  };
}

/** Which reviews an address asks for. What it does not know is left out. */
export function reviewFilter(q: {
  houseId?: string;
  topic?: string;
  good?: string;
  show?: string;
}): ReviewFilter {
  return {
    ...(q.houseId ? { houseId: q.houseId } : {}),
    ...(q.topic ? { topic: q.topic } : {}),
    ...(q.topic && (q.good === 'true' || q.good === 'false') ? { good: q.good === 'true' } : {}),
    ...(q.show === 'urgent' ? { urgent: true } : {}),
    ...(q.show === 'replies' ? { replyReady: true } : {}),
  };
}

/** What the list shows, in words; empty: all of them. */
export function filterText(f: ReviewFilter): string {
  if (f.urgent) return 'Reviews that tell of a danger';
  if (f.replyReady) return 'Reviews with a reply that is ready to read';
  if (!f.topic) return '';
  const what =
    f.good === undefined ? 'Reviews about' : f.good ? 'Guests who like' : 'Complaints about';
  return `${what}: ${topicName(f.topic)}`;
}
