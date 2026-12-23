// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { DashboardTile, TileSpec } from '../data/dashboard-types';
import type { ReportBlock, ReportContent, ReportDocument, ReportKpi } from '../data/models/reports';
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

export const kpisBlock = (kpis: ReportKpi[], title?: string): ReportBlock => ({
  id: blockId(),
  type: 'kpis',
  ...(title ? { title } : {}),
  kpis: kpis.slice(0, 8),
});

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
    id: 'monthly-owners-pack',
    preset: 'hotels',
    title: "Monthly owner's pack",
    description:
      'Executive summary, RevPAR/TRevPAR/GOPPAR, USALI P&L flow-through and property benchmarking.',
    range: 'last_30d',
    sections: [
      {
        heading: 'Executive summary',
        ask: 'How did occupancy, RevPAR, revenue and GOP change compared with last year?',
      },
      {
        heading: 'Occupancy, ADR and RevPAR',
        ask: 'What were occupancy, ADR, RevPAR and TRevPAR across the portfolio?',
      },
      {
        heading: 'USALI P&L and flow-through',
        ask: 'How did departmental profit, GOP margin, EBITDA and NOI perform?',
      },
      {
        heading: 'Commercial mix and cancellations',
        ask: 'Which channels and market segments drove revenue, and where is cancellation risk highest?',
      },
      {
        heading: 'Property benchmarking',
        ask: 'Which properties led or lagged on RevPAR, GOPPAR and NOI?',
      },
    ],
  },
  {
    id: 'weekly-revenue-pace',
    preset: 'hotels',
    title: 'Weekly revenue & pace brief',
    description: 'On-the-books pace, channel pickup, compression dates and daily PMS flows.',
    range: 'last_7d',
    sections: [
      {
        heading: 'Pickup and pace summary',
        ask: 'How did on-the-books bookings, revenue and pickup ADR move over the last 7 and 30 days?',
      },
      {
        heading: 'Channel pickup',
        ask: 'Which distribution channels and segments generated the strongest net pickup?',
      },
      {
        heading: 'Compression and soft dates',
        ask: 'Which upcoming stay dates are compressed above 85% occupancy or soft below 50%?',
      },
      {
        heading: 'Daily PMS flows and wash',
        ask: 'How are arrivals, departures, cancellations and no-shows trending?',
      },
    ],
  },
  {
    id: 'commercial-channel-audit',
    preset: 'hotels',
    title: 'Commercial & channel audit',
    description:
      'Direct vs. OTA mix, rate dispersion (p10–p90), and lead-time cancellation exposure.',
    range: 'last_90d',
    sections: [
      {
        heading: 'Channel & segment mix',
        ask: 'How is revenue split across direct, OTA, corporate and wholesale channels?',
      },
      {
        heading: 'Rate dispersion and leakage',
        ask: 'Where is ADR dispersion widest (p10 vs. median vs. p90), and which segments show rate leakage?',
      },
      {
        heading: 'Cancellation & deposit risk',
        ask: 'Which lead-time bands and deposit types carry the highest cancellation rates?',
      },
      {
        heading: 'Recommended actions',
        ask: 'What pricing, channel-mix or cancellation-policy changes should revenue management prioritize?',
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

/**
 * Hydrates a report template with the active workspace scope (custom dates, entity suffix, and live headline figures)
 * so executives can jump straight from a dashboard into a pre-scoped PDF/DOCX briefing.
 */
export function fromTemplateWithContext(
  t: ReportTemplate,
  opts: {
    titleSuffix?: string;
    from?: string;
    to?: string;
    kpis?: ReportKpi[];
    summaryNote?: string;
  },
): ReportContent {
  const base = fromTemplate(t);
  const title = opts.titleSuffix ? `${t.title} — ${opts.titleSuffix}` : t.title;
  const prefix: ReportBlock[] = [];
  if (opts.summaryNote?.trim()) {
    prefix.push(paragraph(opts.summaryNote.trim()));
  }
  if (opts.kpis?.length) {
    prefix.push(kpisBlock(opts.kpis, 'Key figures'));
  }
  const hasFixed = !!(opts.from && opts.to);
  return {
    ...base,
    title: title.slice(0, 120),
    range: hasFixed ? null : base.range,
    from: hasFixed ? opts.from! : null,
    to: hasFixed ? opts.to! : null,
    blocks: [...prefix, ...base.blocks],
  };
}
