// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { ExportDoc } from './export-model';
import { docxBlob } from './export-docx';
import { pdfBlob } from './export-pdf';

/** A 1×1 white PNG: jsdom has no canvas to draw a real chart. */
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';

const doc: ExportDoc = {
  title: 'Μηνιαία αναφορά',
  period: 'The last 30 days',
  status: 'Draft',
  author: 'Ann',
  brand: 'daph',
  items: [
    { kind: 'heading', level: 1, text: 'Summary' },
    {
      kind: 'paragraph',
      runs: [{ text: 'Occupancy rose to ' }, { text: '82%', bold: true }, { text: '.' }],
    },
    { kind: 'bullets', items: [[{ text: 'Web' }], [{ text: 'Phone' }]] },
    { kind: 'note', text: 'Data read: measure_stats bookings' },
    { kind: 'image', title: 'Revenue', dataUrl: PNG, width: 500, height: 200, caption: 'Per day' },
    {
      kind: 'table',
      title: 'Channels',
      columns: ['', 'Nights'],
      rows: [
        ['Web', '1,204'],
        ['Phone', '310'],
      ],
    },
    {
      kind: 'kpis',
      items: [
        { label: 'Occupancy', value: '82%', note: '+4 points' },
        { label: 'ADR', value: '€96' },
      ],
    },
    { kind: 'pageBreak' },
    { kind: 'heading', level: 2, text: 'Ελληνικά' },
  ],
};

const head = async (b: Blob, n: number) =>
  new TextDecoder().decode(new Uint8Array(await b.arrayBuffer()).slice(0, n));

describe('export files', () => {
  it('writes a Word file', async () => {
    const blob = await docxBlob(doc);
    expect(await head(blob, 2)).toBe('PK');
    expect(blob.size).toBeGreaterThan(2000);
  });

  it('writes a PDF with the bundled font', async () => {
    const blob = await pdfBlob(doc);
    expect(await head(blob, 5)).toBe('%PDF-');
    expect(blob.size).toBeGreaterThan(5000);
  }, 30_000);
});
