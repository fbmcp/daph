// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { ExportDoc, ExportItem, Run } from './export-model';
import { CONTENT_WIDTH } from './export-model';

// The DOCX writer. The docx library loads only when a user exports a Word file. Word draws the text with its own
// Arial, which has Greek and Cyrillic letters, so no font is embedded.

/** A chart's width in the Word file, in pixels at 96 dpi: an A4 page less margins of 0.8 inch. */
const IMAGE_PX = 600;

/** The bytes of a `data:image/png;base64,...` URL. */
export function pngBytes(dataUrl: string): Uint8Array {
  const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** The report as a Word file. */
export async function docxBlob(doc: ExportDoc): Promise<Blob> {
  const d = await import('docx');
  const {
    AlignmentType,
    BorderStyle,
    Document,
    Footer,
    Header,
    HeadingLevel,
    ImageRun,
    Packer,
    PageNumber,
    Paragraph,
    Table,
    TableCell,
    TableRow,
    TextRun,
    WidthType,
  } = d;

  const runs = (r: Run[], size?: number, color?: string) =>
    r.map((x) => new TextRun({ text: x.text, bold: !!x.bold, size, color }));
  const levels = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3];
  const thin = { style: BorderStyle.SINGLE, size: 2, color: 'E7E7E5' };
  const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };

  const caption = (text?: string) =>
    text
      ? [
          new Paragraph({
            children: [new TextRun({ text, size: 17, color: '52525B' })],
            spacing: { after: 160 },
          }),
        ]
      : [];
  const figure = (text?: string) =>
    text
      ? [
          new Paragraph({
            children: [new TextRun({ text, bold: true, size: 20 })],
            spacing: { before: 120, after: 80 },
            keepNext: true,
          }),
        ]
      : [];

  const children = (
    item: ExportItem,
  ): (InstanceType<typeof Paragraph> | InstanceType<typeof Table>)[] => {
    switch (item.kind) {
      case 'heading':
        return [
          new Paragraph({ text: item.text, heading: levels[item.level - 1], keepNext: true }),
        ];
      case 'paragraph':
        return [new Paragraph({ children: runs(item.runs), spacing: { after: 120 } })];
      case 'bullets':
        return item.items.map((r) => new Paragraph({ children: runs(r), bullet: { level: 0 } }));
      case 'note':
        return [
          new Paragraph({
            children: [new TextRun({ text: item.text, italics: true, size: 16, color: '8A8A91' })],
            spacing: { after: 160 },
          }),
        ];
      case 'image':
        return [
          ...figure(item.title),
          new Paragraph({
            children: [
              new ImageRun({
                type: 'png',
                data: pngBytes(item.dataUrl),
                transformation: {
                  width: IMAGE_PX,
                  height: Math.round((item.height * IMAGE_PX) / CONTENT_WIDTH),
                },
                altText: {
                  name: item.title,
                  title: item.title,
                  description: item.caption ?? item.title,
                },
              }),
            ],
            keepNext: !!item.caption,
          }),
          ...caption(item.caption),
        ];
      case 'table':
        return [
          ...figure(item.title),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: {
              top: none,
              bottom: thin,
              left: none,
              right: none,
              insideHorizontal: thin,
              insideVertical: none,
            },
            rows: [
              new TableRow({
                tableHeader: true,
                children: item.columns.map(
                  (c, i) =>
                    new TableCell({
                      children: [
                        new Paragraph({
                          children: [
                            new TextRun({ text: c, bold: true, size: 18, color: '52525B' }),
                          ],
                          alignment: i ? AlignmentType.RIGHT : AlignmentType.LEFT,
                        }),
                      ],
                    }),
                ),
              }),
              ...item.rows.map(
                (row) =>
                  new TableRow({
                    children: item.columns.map(
                      (_, i) =>
                        new TableCell({
                          children: [
                            new Paragraph({
                              children: [new TextRun({ text: row[i] ?? '', size: 18 })],
                              alignment: i ? AlignmentType.RIGHT : AlignmentType.LEFT,
                            }),
                          ],
                        }),
                    ),
                  }),
              ),
            ],
          }),
          ...caption(item.caption),
        ];
      case 'kpis':
        return [
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: {
              top: none,
              bottom: none,
              left: none,
              right: none,
              insideHorizontal: none,
              insideVertical: none,
            },
            rows: [
              new TableRow({
                children: item.items.map(
                  (k) =>
                    new TableCell({
                      children: [
                        new Paragraph({
                          children: [new TextRun({ text: k.label, size: 17, color: '52525B' })],
                        }),
                        new Paragraph({
                          children: [new TextRun({ text: k.value, bold: true, size: 34 })],
                        }),
                        ...(k.note
                          ? [
                              new Paragraph({
                                children: [
                                  new TextRun({ text: k.note, size: 16, color: '8A8A91' }),
                                ],
                              }),
                            ]
                          : []),
                      ],
                    }),
                ),
              }),
            ],
          }),
          new Paragraph({ text: '' }),
        ];
      case 'pageBreak':
        return [new Paragraph({ text: '', pageBreakBefore: true })];
    }
  };

  const small = (text: string) => new TextRun({ text, size: 16, color: '8A8A91' });
  const document = new Document({
    creator: doc.author,
    title: doc.title,
    description: `${doc.title}, ${doc.period}`,
    styles: {
      default: { document: { run: { font: 'Arial', size: 21, color: '0A0A0A' } } },
      paragraphStyles: [
        {
          id: 'Heading1',
          name: 'Heading 1',
          basedOn: 'Normal',
          next: 'Normal',
          run: { size: 34, bold: true },
          paragraph: { spacing: { before: 320, after: 120 } },
        },
        {
          id: 'Heading2',
          name: 'Heading 2',
          basedOn: 'Normal',
          next: 'Normal',
          run: { size: 27, bold: true },
          paragraph: { spacing: { before: 240, after: 80 } },
        },
        {
          id: 'Heading3',
          name: 'Heading 3',
          basedOn: 'Normal',
          next: 'Normal',
          run: { size: 23, bold: true },
          paragraph: { spacing: { before: 160, after: 60 } },
        },
      ],
    },
    sections: [
      {
        properties: {
          titlePage: true,
          page: { margin: { top: 1152, bottom: 1152, left: 1152, right: 1152 } },
        },
        headers: {
          default: new Header({ children: [new Paragraph({ children: [small(doc.title)] })] }),
          first: new Header({ children: [] }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  small(`${doc.brand}   `),
                  new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '8A8A91' }),
                  small(' / '),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, color: '8A8A91' }),
                ],
              }),
            ],
          }),
          first: new Footer({ children: [] }),
        },
        children: [
          new Paragraph({ text: '', spacing: { before: 3600 } }),
          new Paragraph({
            children: [new TextRun({ text: doc.title, bold: true, size: 56 })],
            spacing: { after: 200 },
          }),
          new Paragraph({
            children: [new TextRun({ text: doc.period, size: 26, color: '52525B' })],
          }),
          new Paragraph({
            children: [
              new TextRun({ text: `${doc.status} · ${doc.author}`, size: 20, color: '8A8A91' }),
            ],
          }),
          new Paragraph({ text: '', pageBreakBefore: true }),
          ...doc.items.flatMap(children),
        ],
      },
    ],
  });
  return Packer.toBlob(document);
}
