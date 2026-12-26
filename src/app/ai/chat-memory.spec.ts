// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import {
  followUps,
  KEPT_TURNS,
  parseChat,
  remembered,
  serializeChat,
  Turn,
  withoutNotes,
} from './chat-memory';

describe('remembered', () => {
  it('keeps what an answer read and showed, so a follow-up knows the workflow and dates', () => {
    const text = remembered({
      question: 'Most common exceptions?',
      steps: ['Looking up the workflows', 'Ranking category values, monitoring-other-exceptions'],
      text: 'System.Net.WebException was the most common.',
      tiles: [
        {
          id: 't1',
          width: 2,
          spec: {
            kind: 'categories',
            title: 'Top exceptions',
            workflow: 'monitoring-other-exceptions',
            category: 'exception',
            from: '2025-04-16T00:00:00Z',
            to: '2025-05-16T00:00:00Z',
          },
        },
      ],
      error: null,
      done: true,
    });
    expect(text).toBe(
      'System.Net.WebException was the most common.\n' +
        '[Data read: Looking up the workflows; Ranking category values, monitoring-other-exceptions]\n' +
        '[Tiles shown: Top exceptions (categories, monitoring-other-exceptions, exception, 2025-04-16T00:00:00Z to 2025-05-16T00:00:00Z)]',
    );
  });

  it('is empty for an answer that said and read nothing', () => {
    expect(
      remembered({ question: 'q', steps: [], text: '', tiles: [], error: 'Stopped.', done: true }),
    ).toBe('');
  });

  it('drops notes the model copied into its own answer', () => {
    expect(
      withoutNotes(
        'Connection problem was the most common.\n[Data read: Ranking category values, x]',
      ),
    ).toBe('Connection problem was the most common.');
  });
});

describe('followUps', () => {
  const answer =
    '**Mostly one terminal.** T-013 had 6,854 fewer matches.\n\nFollow-up: Which faults does T-013 have?\n**Follow-up:** "Show T-013 per day"';

  it('reads the suggested next questions', () => {
    expect(followUps(answer)).toEqual(['Which faults does T-013 have?', 'Show T-013 per day']);
  });

  it('drops the marks a model puts around a question', () => {
    expect(followUps('Follow-up: *What else needs doing?*')).toEqual(['What else needs doing?']);
  });

  it('leaves them out of the answer text', () => {
    expect(withoutNotes(answer)).toBe('**Mostly one terminal.** T-013 had 6,854 fewer matches.');
  });

  it('is empty when the answer suggests nothing', () => {
    expect(followUps('No data for that week.')).toEqual([]);
  });
});

const turn = (q: string, done = true): Turn => ({
  question: q,
  steps: ['Counting'],
  text: 'Answer',
  tiles: [],
  error: null,
  done,
});

describe('saved conversation', () => {
  it('comes back as it was saved', () => {
    const back = parseChat(serializeChat('c1', [turn('a'), turn('b')]));
    expect(back?.id).toBe('c1');
    expect(back?.turns.map((t) => t.question)).toEqual(['a', 'b']);
  });

  it('leaves out an answer that was still streaming', () => {
    const back = parseChat(serializeChat('c1', [turn('a'), turn('b', false)]));
    expect(back?.turns.map((t) => t.question)).toEqual(['a']);
  });

  it('keeps only the latest questions', () => {
    const many = Array.from({ length: KEPT_TURNS + 5 }, (_, i) => turn(`q${i}`));
    const back = parseChat(serializeChat('c1', many));
    expect(back?.turns).toHaveLength(KEPT_TURNS);
    expect(back?.turns.at(-1)?.question).toBe(`q${KEPT_TURNS + 4}`);
  });

  it.each([null, '', 'not json', '{}', '{"id":1,"turns":[]}', '{"id":"x","turns":5}'])(
    'is no conversation for %s',
    (text) => expect(parseChat(text)).toBeNull(),
  );

  it('drops damaged turns', () => {
    const text = JSON.stringify({ id: 'c', turns: [turn('ok'), { question: 5 }, null] });
    expect(parseChat(text)?.turns.map((t) => t.question)).toEqual(['ok']);
  });
});
