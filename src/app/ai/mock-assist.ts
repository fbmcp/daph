// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The demo assistant (mock mode only): picks a tile from words in the question and answers from the demo
// data. It shows how AI mode feels without a model; it understands only a few kinds of question.

import { Injector } from '@angular/core';
import { Api } from '../api/generated/api';
import { checkTile } from '../api/generated/functions';
import { TileSpec } from '../api/generated/models';
import { AssistEvent, ChatMessage } from './assist';
import { defaultWidth, percentChange, signed } from './tile-data';
import { TileLoader } from './tile-loader';

const WORKFLOWS: Record<string, string> = {
  atm: 'atm-errors',
  printer: 'printer-faults',
  network: 'network-timeouts',
  timeout: 'network-timeouts',
};

export async function* answer(
  injector: Injector,
  messages: ChatMessage[],
  signal: AbortSignal,
): AsyncGenerator<AssistEvent> {
  const question = messages.at(-1)?.content.toLowerCase() ?? '';
  const workflow = Object.entries(WORKFLOWS).find(([k]) => question.includes(k))?.[1] ?? 'atm-errors';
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

  let spec: TileSpec;
  let words: (spec: TileSpec) => Promise<string>;
  if (/fault|categor|why|cause|kind|type/.test(question)) {
    spec = { kind: 'categories', title: `Top faults, ${workflow}`, workflow, category: 'fault', range };
    yield { type: 'step', text: `Counting category values, fault, ${workflow}, ${range}` };
    words = async (s) => {
      const v = await loader.load(s);
      if (v.kind !== 'rank' || v.rows.length === 0) return 'There were no faults in that period.';
      const [a, b] = v.rows;
      return `The most common fault was **${a.name}** (${a.value.toLocaleString()} matches)${b ? `, then ${b.name} (${b.value.toLocaleString()})` : ''}.`;
    };
  } else if (/trend|over time|timeline|per day|daily|chart/.test(question)) {
    spec = { kind: 'timeline', title: 'Matches over time', range, by: 'workflow' };
    yield { type: 'step', text: `Counting matches, per workflow and day, ${range}` };
    words = async () => 'Here are the matches over time, one color per workflow.';
  } else if (/latency|duration|slow/.test(question)) {
    const attr = question.includes('latency') ? 'latency' : 'duration_ms';
    spec = { kind: 'attribute', title: `Average ${attr}, ${workflow}`, workflow, attr, agg: 'avg', range };
    yield { type: 'step', text: `Reading the attribute ${attr}, ${workflow}, ${range}` };
    words = async () => `This is the average **${attr}** of the matched lines over time.`;
  } else if (/terminal|which|where|worst|most/.test(question)) {
    spec = {
      kind: 'terminals',
      title: `Terminals with most ${workflow}`,
      workflow,
      range,
      compare: /last|before|previous|than|more|compare/.test(question) ? 'previousPeriod' : null,
    };
    yield { type: 'step', text: `Counting matches, per terminal, ${workflow}, ${range}` };
    if (spec.compare) yield { type: 'step', text: `Counting matches, per terminal, ${workflow}, the period before` };
    words = async (s) => {
      const v = await loader.load(s);
      if (v.kind !== 'rank' || v.rows.length === 0) return 'No terminal had matches in that period.';
      const top = v.rows[0];
      const up = v.rows.filter((r) => (r.delta ?? 0) > 0).length;
      return s.compare
        ? `**${up} of the top ${v.rows.length}** terminals had more matches than the period before. The most was **${top.name}**: ${top.value.toLocaleString()} (${signed(top.delta ?? 0)}).`
        : `The most was **${top.name}** with ${top.value.toLocaleString()} matches.`;
    };
  } else {
    spec = { kind: 'total', title: `${workflow} matches`, workflow, range, compare: 'previousPeriod' };
    yield { type: 'step', text: `Counting matches, ${workflow}, ${range}` };
    yield { type: 'step', text: `Counting matches, ${workflow}, the period before` };
    words = async (s) => {
      const v = await loader.load(s);
      if (v.kind !== 'total') return '';
      const change = v.total.previous === null ? null : percentChange(v.total.total, v.total.previous);
      return `There were **${v.total.total.toLocaleString()}** matches${change ? ` (${change} on the period before)` : ''}.`;
    };
  }
  await wait(700);

  // The real service checks every spec at fbmcp-c before showing it; the demo does the same.
  const checked = await api.invoke(checkTile, { body: spec });
  yield { type: 'tile', tile: { id: 't' + Math.random().toString(16).slice(2, 12), width: defaultWidth(checked), spec: checked } };

  const text = (await words(checked)) + ' This is the demo assistant: it knows only a few kinds of question.';
  for (const piece of text.match(/\S+\s*/g) ?? []) {
    await wait(18);
    yield { type: 'text', delta: piece };
  }
  yield { type: 'done' };
}

function rangeOf(q: string): string {
  if (q.includes('today')) return 'today';
  if (q.includes('yesterday')) return 'yesterday';
  if (/month|30 days/.test(q)) return 'last_30d';
  if (/24 hours|last day/.test(q)) return 'last_24h';
  return 'last_7d';
}
