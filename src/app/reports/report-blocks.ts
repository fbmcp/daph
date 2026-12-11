// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { DashboardTile, TileSpec } from '../data/dashboard-types';
import type { ReportBlock, ReportContent, ReportDocument } from '../data/models/reports';
import { withoutNotes } from '../ai/chat-memory';

/** A new block id: short, unique enough within one report. */
export function blockId(): string {
  return 'b' + crypto.randomUUID().replace(/-/g, '').slice(0, 10);
}

export const heading = (text: string, level: 1 | 2 | 3 = 1): ReportBlock => ({
  id: blockId(),
  type: 'heading',
  text: text.replace(/\s+/g, ' ').trim().slice(0, 200) || 'Section',
  level,
});

export const paragraph = (text: string, ai = false, sources: string[] = []): ReportBlock => ({
  id: blockId(),
  type: 'text',
  text,
  ...(ai ? { ai: true } : {}),
  ...(sources.length ? { sources: sources.slice(0, 50) } : {}),
});

export const chart = (spec: TileSpec, caption?: string): ReportBlock => ({
  id: blockId(),
  type: 'chart',
  title: spec.title,
  spec,
  ...(caption ? { text: caption } : {}),
});

export const pageBreak = (): ReportBlock => ({ id: blockId(), type: 'pageBreak' });

/** An assistant answer as report blocks: the question as a heading, the finding, then its charts. */
export function blocksFromAnswer(
  question: string,
  text: string,
  steps: string[],
  tiles: DashboardTile[],
): ReportBlock[] {
  const out: ReportBlock[] = [heading(question, 2)];
  const finding = withoutNotes(text);
  if (finding) out.push(paragraph(finding, true, steps));
  for (const t of tiles) out.push(chart(t.spec));
  return out;
}

/** A report's content for saving, from what is loaded. */
export function contentOf(r: ReportDocument): ReportContent {
  return {
    title: r.title,
    preset: r.preset,
    range: r.range,
    from: r.from,
    to: r.to,
    blocks: r.blocks,
    status: r.status,
    visibility: r.visibility,
  };
}

/** An empty report. */
export function emptyReport(title: string, preset: string | null = null): ReportContent {
  return {
    title: title.slice(0, 120) || 'New report',
    preset,
    range: 'last_7d',
    from: null,
    to: null,
    blocks: [],
    status: 'draft',
    visibility: 'private',
  };
}

/** A starting point for a report: a title and its sections, each a heading and the question it answers. */
export interface ReportTemplate {
  id: string;
  preset: string | null;
  title: string;
  description: string;
  range: string;
  sections: { heading: string; ask: string }[];
}

/** The templates per vertical. A template is only headings with empty text; "Draft with AI" fills them. */
export const TEMPLATES: ReportTemplate[] = [
  {
    id: 'weekly-operations',
    preset: 'monitoring',
    title: 'Weekly operations',
    description: 'What needed attention, the worst sources, and the most common faults this week.',
    range: 'last_7d',
    sections: [
      { heading: 'Summary', ask: 'What changed this week compared with the week before?' },
      { heading: 'What needs attention', ask: 'Which workflows look unusual and why?' },
      { heading: 'Worst sources', ask: 'Which terminals had the most errors, and is it new?' },
      { heading: 'Most common faults', ask: 'Which fault categories were most common?' },
      { heading: 'What to watch', ask: 'What should the team look at next week?' },
    ],
  },
  {
    id: 'term-report',
    preset: 'schools',
    title: 'Term report',
    description: 'Grades by school and subject, absences, and students who need support.',
    range: 'last_90d',
    sections: [
      { heading: 'Summary', ask: 'How did grades and attendance look this term?' },
      { heading: 'Grades by school', ask: 'What is the average grade per school?' },
      { heading: 'Grades by subject', ask: 'Which subjects have the lowest averages?' },
      { heading: 'Attendance', ask: 'Which classes have the most absences?' },
      {
        heading: 'Students who need support',
        ask: 'How many students have low grades and many absences?',
      },
    ],
  },
  {
    id: 'monthly-occupancy',
    preset: 'hotels',
    title: 'Monthly occupancy',
    description: 'Occupancy, revenue, channels and cancellations for the month.',
    range: 'last_30d',
    sections: [
      { heading: 'Summary', ask: 'How did occupancy and revenue change compared with last month?' },
      {
        heading: 'Occupancy and rates',
        ask: 'What were occupancy, ADR and RevPAR over the month?',
      },
      { heading: 'Channels', ask: 'Which booking channels brought the most revenue?' },
      {
        heading: 'Cancellations',
        ask: 'Is the cancellation rate going up, and from which channels?',
      },
    ],
  },
  {
    id: 'market-review',
    preset: 'financial',
    title: 'Market review',
    description: 'Price moves, volumes and unusual days.',
    range: 'last_30d',
    sections: [
      { heading: 'Summary', ask: 'What were the main price moves this month?' },
      { heading: 'Biggest movers', ask: 'Which symbols rose or fell the most?' },
      { heading: 'Volume', ask: 'How did trading volume change per symbol?' },
      { heading: 'Unusual days', ask: 'Which days had unusual prices or volumes?' },
    ],
  },
  {
    id: 'price-report',
    preset: 'real-estate',
    title: 'Price report',
    description: 'Price levels and trends by area and property type.',
    range: 'last_365d',
    sections: [
      { heading: 'Summary', ask: 'How have prices changed over the period?' },
      { heading: 'By property type', ask: 'What is the typical price per property type?' },
      { heading: 'By area', ask: 'Which areas are most and least expensive, and which sell most?' },
      { heading: 'New builds', ask: 'How do new builds compare with older homes?' },
    ],
  },
  {
    id: 'overview',
    preset: null,
    title: 'Data overview',
    description: 'A short overview of all workflows.',
    range: 'last_7d',
    sections: [
      { heading: 'Summary', ask: 'What changed the most across my data this week?' },
      { heading: 'What needs attention', ask: 'Which workflows look unusual and why?' },
      { heading: 'Trends', ask: 'How did the main workflows trend over the period?' },
    ],
  },
];

/** A report made from a template: its title, range and one heading plus an empty paragraph per section. */
export function fromTemplate(t: ReportTemplate): ReportContent {
  return {
    ...emptyReport(t.title, t.preset),
    range: t.range,
    blocks: t.sections.flatMap((s) => [
      heading(s.heading, 1),
      { ...paragraph(''), text: '', title: s.ask },
    ]),
  };
}
