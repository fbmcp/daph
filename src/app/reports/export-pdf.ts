// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import type { ExportDoc, ExportItem, Run } from './export-model';

// The PDF writer. pdfmake and its Roboto font (which has Greek and Cyrillic letters, unlike the app's Outfit) are
// about 1.7 MB, so they load only when a user exports a PDF.

const INK = '#0a0a0a';
const INK_2 = '#52525b';
const INK_3 = '#8a8a91';
const LINE = '#e7e7e5';

const runs = (r: Run[]) => r.map((x) => ({ text: x.text, bold: !!x.bold }));

/** The pdfmake content of one item. Exported for the tests. */
export function pdfContent(item: ExportItem): Content {
  switch (item.kind) {
    case 'heading':
      return { text: item.text, style: `h${item.level}`, headlineLevel: item.level };
    case 'paragraph':
      return { text: runs(item.runs), style: 'body' };
    case 'bullets':
      return { ul: item.items.map((r) => ({ text: runs(r) })), style: 'body' };
    case 'note':
      return { text: item.text, style: 'note' };
    case 'image':
      return {
        stack: [
          { text: item.title, style: 'figure' },
          { image: item.dataUrl, width: item.width, height: item.height },
          ...(item.caption ? [{ text: item.caption, style: 'caption' }] : []),
        ],
        unbreakable: true,
        margin: [0, 6, 0, 10],
      };
    case 'table':
      return {
        stack: [
          ...(item.title ? [{ text: item.title, style: 'figure' }] : []),
          {
            table: {
              headerRows: 1,
              keepWithHeaderRows: 1,
              widths: item.columns.map((_, i) => (i === 0 ? '*' : 'auto')),
              body: [
                item.columns.map((c) => ({ text: c, style: 'th' })),
                ...item.rows.map((row) =>
                  item.columns.map((_, i) => ({
                    text: row[i] ?? '',
                    alignment: i ? 'right' : 'left',
                  })),
                ),
              ],
            },
            layout: {
              hLineWidth: (i: number) => (i === 1 ? 0.8 : 0.4),
              vLineWidth: () => 0,
              hLineColor: () => LINE,
              paddingTop: () => 3,
              paddingBottom: () => 3,
            },
            fontSize: 9,
          },
          ...(item.caption ? [{ text: item.caption, style: 'caption' }] : []),
        ],
        margin: [0, 6, 0, 10],
      } as Content;
    case 'kpis':
      return {
        columns: item.items.map((k) => ({
          stack: [
            { text: k.label, style: 'kpiLabel' },
            { text: k.value, style: 'kpiValue' },
            ...(k.note ? [{ text: k.note, style: 'kpiNote' }] : []),
          ],
        })),
        columnGap: 12,
        margin: [0, 6, 0, 12],
      };
    case 'pageBreak':
      return { text: '', pageBreak: 'after' };
  }
}

/** The whole document definition: a title page, then the content with a header and page numbers. */
export function pdfDefinition(doc: ExportDoc): TDocumentDefinitions {
  return {
    pageSize: 'A4',
    pageMargins: [48, 56, 48, 56],
    info: { title: doc.title, author: doc.author, creator: doc.brand },
    defaultStyle: { font: 'Roboto', fontSize: 10.5, color: INK, lineHeight: 1.3 },
    header: (page: number) =>
      page === 1 ? null : { text: doc.title, style: 'running', margin: [48, 24, 48, 0] },
    footer: (page: number, pages: number) => ({
      columns: [
        { text: doc.brand, style: 'running' },
        { text: `${page} / ${pages}`, style: 'running', alignment: 'right' },
      ],
      margin: [48, 16, 48, 0],
    }),
    content: [
      { text: doc.title, style: 'title', margin: [0, 180, 0, 12] },
      { text: doc.period, style: 'subtitle' },
      { text: `${doc.status} · ${doc.author}`, style: 'meta', pageBreak: 'after' },
      ...doc.items.map(pdfContent),
    ],
    styles: {
      title: { fontSize: 28, bold: true },
      subtitle: { fontSize: 13, color: INK_2 },
      meta: { fontSize: 10, color: INK_3, margin: [0, 4, 0, 0] },
      h1: { fontSize: 17, bold: true, margin: [0, 16, 0, 6] },
      h2: { fontSize: 13.5, bold: true, margin: [0, 12, 0, 4] },
      h3: { fontSize: 11.5, bold: true, margin: [0, 8, 0, 3] },
      body: { margin: [0, 0, 0, 6] },
      note: { fontSize: 8, color: INK_3, italics: true, margin: [0, 0, 0, 8] },
      figure: { fontSize: 10, bold: true, margin: [0, 0, 0, 4] },
      caption: { fontSize: 8.5, color: INK_2, margin: [0, 4, 0, 0] },
      th: { bold: true, color: INK_2 },
      kpiLabel: { fontSize: 8.5, color: INK_2 },
      kpiValue: { fontSize: 18, bold: true },
      kpiNote: { fontSize: 8, color: INK_3 },
      running: { fontSize: 8, color: INK_3 },
    },
    // A heading at the bottom of a page moves to the next one, with what it heads.
    // A heading never ends a page, nor do two headings in a row.
    pageBreakBefore: (node, following) =>
      !!node.headlineLevel && following.getFollowingNodesOnPage().every((n) => !!n.headlineLevel),
  };
}

/** The report as a PDF file. */
export async function pdfBlob(doc: ExportDoc): Promise<Blob> {
  const [pdfMake, vfs] = await Promise.all([
    import('pdfmake/build/pdfmake'),
    import('pdfmake/build/vfs_fonts'),
  ]);
  const make = (pdfMake as unknown as { default?: typeof pdfMake }).default ?? pdfMake;
  const fonts = (vfs as unknown as { default?: Record<string, string> }).default ?? vfs;
  make.addVirtualFileSystem(fonts as never);
  make.setFonts({
    Roboto: {
      normal: 'Roboto-Regular.ttf',
      bold: 'Roboto-Medium.ttf',
      italics: 'Roboto-Italic.ttf',
      bolditalics: 'Roboto-MediumItalic.ttf',
    },
  });
  return make.createPdf(pdfDefinition(doc)).getBlob();
}
