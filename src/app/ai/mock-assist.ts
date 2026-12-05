// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The demo assistant (mock mode only): picks a tile from words in the question and answers from the demo
// data. It shows how AI mode feels without a model; it understands only a few kinds of question.

import { Injector } from '@angular/core';
import { Api } from '../api/generated/api';
import { checkTile } from '../api/generated/functions';
import { TileSpec } from '../api/generated/models';
import { AssistEvent, ChatMessage } from './assist';
import { Chart, chartsFor, defaultWidth, percentChange, signed } from '../dashboards/tile-data';
import { TileLoader } from '../dashboards/tile-loader';

const WORKFLOWS: Record<string, string> = {
  atm: 'atm-errors',
  printer: 'printer-faults',
  network: 'network-timeouts',
  timeout: 'network-timeouts',
};

/** One part of a question: the tile it gets, the steps to show, its sentence and follow-up questions. */
interface Part {
  spec: TileSpec;
  steps: string[];
  words: (spec: TileSpec) => Promise<string>;
  next: string[];
}

export async function* answer(
  injector: Injector,
  messages: ChatMessage[],
  signal: AbortSignal,
): AsyncGenerator<AssistEvent> {
  const question = messages.at(-1)?.content.toLowerCase() ?? '';
  const range = rangeOf(question);
  const loader = injector.get(TileLoader);
  const api = injector.get(Api);

  const wait = (ms: number) =>
    new Promise<void>((resolve, reject) => {
      const t = setTimeout(resolve, ms);
      signal.addEventListener('abort', () => {
        clearTimeout(t);
        reject(new DOMException('Stopped', 'AbortError'));
      });
    });

  yield { type: 'step', text: 'Looking up the workflows' };
  await wait(450);

  // "An overview per terminal and a line graph of the exceptions" is two parts: each gets its own tile.
  const texts = partsOf(question);
  const fallback = workflowOf(question) ?? 'atm-errors';
  const parts = texts.map((q) => {
    const p = partFor(q, workflowOf(q) ?? fallback, range, loader);
    // "a line graph of ...", "as a pie": the chart, when it fits the data.
    const chart = chartWord(q);
    if (chart && chartsFor(p.spec.kind).includes(chart)) p.spec = { ...p.spec, chart };
    return p;
  });
  for (const p of parts) for (const text of p.steps) yield { type: 'step', text };
  await wait(700);

  const sentences: string[] = [];
  for (const p of parts) {
    // The real service checks every spec at fbmcp-c before showing it; the demo does the same.
    const checked = await api.invoke(checkTile, { body: p.spec });
    yield {
      type: 'tile',
      tile: {
        id: 't' + Math.random().toString(16).slice(2, 12),
        width: parts.length > 1 ? 6 : defaultWidth(checked),
        spec: checked,
      },
    };
    sentences.push(await p.words(checked));
  }

  const next = [...new Set(parts.flatMap((p) => p.next))].slice(0, 2);
  const text =
    sentences.join('\n\n') +
    ' This is the demo assistant: it knows only a few kinds of question.\n\n' +
    next.map((q) => `Follow-up: ${q}`).join('\n');
  for (const piece of text.match(/\S+\s*/g) ?? []) {
    await wait(18);
    yield { type: 'text', delta: piece };
  }
  yield { type: 'done' };
}

/** The parts of a question, split at "and", "also", "plus", ";" and ", and"; at most 3. */
export function partsOf(question: string): string[] {
  const parts = question
    .split(/\s*(?:,\s*and|;|,?\s+and also|,?\s+and|,?\s+also|,?\s+plus|,?\s+as well as)\s+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 2);
  return parts.length ? parts.slice(0, 3) : [question];
}

/** The chart a question names, if any. */
export function chartWord(q: string): Chart | null {
  const words: [RegExp, Chart][] = [
    [/donut|doughnut|ring/, 'donut'],
    [/\bpie\b|share|proportion|percentage/, 'pie'],
    [/histogram|distribution|spread/, 'histogram'],
    [/heat ?map/, 'heatmap'],
    [/\btable\b|spreadsheet/, 'table'],
    [/area/, 'area'],
    [/\bline\b|lines/, 'line'],
    [/\bbars?\b|column/, 'bar'],
  ];
  return words.find(([re]) => re.test(q))?.[1] ?? null;
}

function workflowOf(q: string): string | undefined {
  return Object.entries(WORKFLOWS).find(([k]) => q.includes(k))?.[1];
}

function partFor(question: string, workflow: string, range: string, loader: TileLoader): Part {
  // The demo's business rules belong to atm-errors (mock-api.ts): a payment sequence and a card-read duration.
  const rule = /card|read/.test(question)
    ? 'card-read'
    : /payment|flow/.test(question)
      ? 'payment'
      : null;
  if (rule && /how long|duration|slow|fast|takes?\b|p95|percentile/.test(question)) {
    return {
      spec: {
        kind: 'ruleDurations',
        title: `How long a ${rule} takes`,
        workflow: 'atm-errors',
        rule,
        range,
      },
      steps: [
        'Looking up the rules, atm-errors',
        `Counting rule outcomes, atm-errors, ${rule}, ${range}`,
        `Reading rule durations over time, atm-errors, ${rule}, ${range}`,
      ],
      next: [`How many ${rule} instances failed?`, `Which sources are slowest at ${rule}?`],
      words: async (s) => {
        const v = await loader.load(s);
        if (v.kind !== 'chart' || v.chart.series.length === 0)
          return `No ${rule} took place in that period.`;
        const p95 = Array.from(v.chart.series[1].counts).filter(Number.isFinite);
        const worst = Math.max(...p95);
        return `**A ${rule} usually takes a few seconds.** The p95 peaked at **${worst.toFixed(1)} s** in this period; the lines show p50, p95 and p99.`;
      },
    };
  }
  if (rule) {
    return {
      spec: {
        kind: 'ruleOutcomes',
        title: `${rule} outcomes`,
        workflow: 'atm-errors',
        rule,
        range,
      },
      steps: [
        'Looking up the rules, atm-errors',
        `Counting rule outcomes, per outcome, atm-errors, ${rule}, ${range}`,
      ],
      next: [`How long does a ${rule} take?`, `Show the ${rule} outcomes as a donut`],
      words: async (s) => {
        const v = await loader.load(s);
        if (v.kind !== 'chart' || v.chart.series.length === 0)
          return `No ${rule} took place in that period.`;
        const sums = v.chart.series.map((x) => ({
          label: x.label,
          n: Array.from(x.counts).reduce((a, c) => a + c, 0),
        }));
        const total = sums.reduce((a, x) => a + x.n, 0);
        const completed = sums.find((x) => x.label === 'completed')?.n ?? 0;
        const problems = sums.filter((x) => x.label !== 'completed' && x.n > 0);
        return `**${((100 * completed) / Math.max(1, total)).toFixed(1)}% of ${total.toLocaleString()} ${rule} instances completed.** ${problems.map((x) => `${x.n.toLocaleString()} ${x.label}`).join(', ')}.`;
      },
    };
  }
  if (/fault|categor|why|cause|kind|type/.test(question)) {
    return {
      spec: {
        kind: 'categories',
        title: `Top faults, ${workflow}`,
        workflow,
        category: 'fault',
        range,
      },
      steps: [`Counting category values, fault, ${workflow}, ${range}`],
      next: [`Show ${workflow} faults per day`, `Which sources had the most ${workflow}?`],
      words: async (s) => {
        const v = await loader.load(s);
        if (v.kind !== 'rank' || v.rows.length === 0) return 'There were no faults in that period.';
        const [a, b] = v.rows;
        return `The most common fault was **${a.name}** (${a.value.toLocaleString()} matches)${b ? `, then ${b.name} (${b.value.toLocaleString()})` : ''}.`;
      },
    };
  }
  if (
    /trend|over time|timeline|per day|daily|chart|line|graph|exception|histogram|heat ?map|area/.test(
      question,
    )
  ) {
    return {
      spec: { kind: 'timeline', title: 'Matches over time', range, by: 'workflow' },
      steps: [`Counting matches, per workflow and day, ${range}`],
      next: [
        'Which sources had more errors than last week?',
        'What are the most common categories?',
      ],
      words: async () => '**Here are the matches over time**, one color per workflow.',
    };
  }
  if (/latency|duration|slow/.test(question)) {
    const attr = question.includes('latency') ? 'latency' : 'duration_ms';
    return {
      spec: {
        kind: 'attribute',
        title: `Average ${attr}, ${workflow}`,
        workflow,
        attr,
        agg: 'avg',
        range,
      },
      steps: [`Reading the attribute ${attr}, ${workflow}, ${range}`],
      next: [`Which sources had the most ${workflow}?`],
      words: async () => `This is the average **${attr}** of the matched lines over time.`,
    };
  }
  if (/terminal|source|which|where|worst|most|overview/.test(question)) {
    const compare = /last|before|previous|than|more|compare/.test(question)
      ? 'previousPeriod'
      : null;
    return {
      spec: {
        kind: 'terminals',
        title: `Sources with most ${workflow}`,
        workflow,
        range,
        compare,
      },
      steps: [
        `Counting matches, per source, ${workflow}, ${range}`,
        ...(compare ? [`Counting matches, per source, ${workflow}, the period before`] : []),
      ],
      next: ['What are the most common categories?', `Show ${workflow} per day this month`],
      words: async (s) => {
        const v = await loader.load(s);
        if (v.kind !== 'rank' || v.rows.length === 0)
          return 'No source had matches in that period.';
        const top = v.rows[0];
        const up = v.rows.filter((r) => (r.delta ?? 0) > 0).length;
        return s.compare
          ? `**${up} of the top ${v.rows.length}** sources had more matches than the period before. The most was **${top.name}**: ${top.value.toLocaleString()} (${signed(top.delta ?? 0)}).`
          : `The most was **${top.name}** with ${top.value.toLocaleString()} matches.`;
      },
    };
  }
  return {
    spec: {
      kind: 'total',
      title: `${workflow} matches`,
      workflow,
      range,
      compare: 'previousPeriod',
    },
    steps: [
      `Counting matches, ${workflow}, ${range}`,
      `Counting matches, ${workflow}, the period before`,
    ],
    next: [`Which sources had more ${workflow} than last week?`],
    words: async (s) => {
      const v = await loader.load(s);
      if (v.kind !== 'total') return '';
      const change =
        v.total.previous === null ? null : percentChange(v.total.total, v.total.previous);
      return `There were **${v.total.total.toLocaleString()}** matches${change ? ` (${change} on the period before)` : ''}.`;
    },
  };
}

function rangeOf(q: string): string {
  if (q.includes('today')) return 'today';
  if (q.includes('yesterday')) return 'yesterday';
  if (/month|30 days/.test(q)) return 'last_30d';
  if (/24 hours|last day/.test(q)) return 'last_24h';
  return 'last_7d';
}
