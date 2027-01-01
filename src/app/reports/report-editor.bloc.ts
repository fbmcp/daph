// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, DestroyRef, inject, Injectable, resource } from '@angular/core';
import { Router } from '@angular/router';
import type { AssistEvent, ChatExtras, ReportOutline } from '../ai/assist';
import { Bloc } from '../core/bloc/bloc';
import { portalName } from '../core/brand';
import { PORTAL_CONFIG } from '../core/config';
import { DataClock } from '../core/data-clock';
import { iso } from '../dashboards/tile-data';
import { TileLoader } from '../dashboards/tile-loader';
import { AssistRepository } from '../data/assist.repository';
import type { DashboardTile } from '../data/dashboard-types';
import type { ReportBlock, ReportBlockType, ReportDocument } from '../data/models/reports';
import { httpStatus, problemMessage, problemText } from '../data/problem';
import { ReportDocumentsRepository } from '../data/report-documents.repository';
import { ReportSchedulesRepository } from '../data/report-schedules.repository';
import { copyOf } from './automatic';
import { chartHeight, chartImage } from './chart-image';
import { exportDoc, fileName } from './export-model';
import { blockId, contentOf, heading, pageBreak, paragraph } from './report-blocks';
import {
  customPeriod,
  fillSection,
  inPool,
  onPeriod,
  reportRange,
  reportScope,
  rewriteAsk,
  RewriteHow,
  sectionBlocks,
  sectionsOf,
} from './report-draft';
import { snapshotOf } from './report-snapshot';

/** Where the assistant is in drafting a report. */
export type DraftState =
  | { phase: 'idle' }
  | { phase: 'outlining' }
  | { phase: 'outline'; outline: ReportOutline }
  | { phase: 'writing'; total: number; done: number; failed: string[]; current: string };

export interface EditorState {
  id: string;
  report: ReportDocument | null;
  loadError: string | null;
  /** A problem to show above the report: a failed save, draft or export. */
  notice: string | null;
  dirty: boolean;
  saving: boolean;
  draft: DraftState;
  /** The paragraph being rewritten. */
  rewriting: string | null;
  exporting: 'pdf' | 'docx' | null;
  /** Reading the numbers of every chart (finalise, update the numbers). */
  reading: boolean;
  /** The report was saved somewhere else since it was read: no more saves until a reload. */
  conflict: boolean;
  /** Making a copy, or an automatic report again. */
  making: 'copy' | 'again' | null;
}

export type EditorEvent =
  | { type: 'opened'; id: string }
  | { type: 'loaded'; report: ReportDocument }
  | { type: 'loadFailed'; message: string }
  | { type: 'titleEdited'; title: string }
  | { type: 'periodPicked'; range: string }
  /** Custom dates: the first and last day (UTC `YYYY-MM-DD`), both included. */
  | { type: 'datesPicked'; from: string; to: string }
  | { type: 'visibilityPicked'; visibility: 'private' | 'everyone' }
  | { type: 'blockAdded'; kind: ReportBlockType; after: string | null }
  | { type: 'blockEdited'; id: string; patch: Partial<ReportBlock> }
  | { type: 'blockMoved'; id: string; by: -1 | 1 }
  | { type: 'blockRemoved'; id: string }
  | { type: 'blocksReplaced'; blocks: ReportBlock[] }
  | { type: 'saveStarted' }
  | { type: 'saved'; report: ReportDocument }
  | { type: 'saveFailed'; message: string; conflict: boolean }
  | { type: 'noticeDismissed' }
  /** The assistant says that the user is near their daily limit. */
  | { type: 'limitNoticed'; message: string }
  | { type: 'draftRequested'; brief: string }
  | { type: 'outlined'; outline: ReportOutline }
  | { type: 'outlineEdited'; outline: ReportOutline }
  | { type: 'outlineDropped' }
  | { type: 'outlineAccepted' }
  | { type: 'emptySectionsDrafted' }
  | { type: 'writingStarted'; total: number }
  | { type: 'sectionWritten'; placeholder: string; blocks: ReportBlock[] }
  | { type: 'sectionFailed'; heading: string }
  | { type: 'sectionStarted'; heading: string }
  | { type: 'draftFailed'; message: string }
  | { type: 'draftStopped' }
  | { type: 'rewriteRequested'; id: string; how: RewriteHow; language?: string }
  | { type: 'rewritten'; id: string; text: string | null; message?: string }
  | { type: 'finaliseRequested' }
  | { type: 'reopened' }
  | { type: 'numbersRequested' }
  | {
      type: 'numbersRead';
      snapshots: Map<string, ReportBlock['snapshot']>;
      final: boolean;
      /** The end of the newest data the numbers were read up to (DataClock). */
      at: number;
    }
  | { type: 'readFailed'; message: string }
  | { type: 'exportRequested'; format: 'pdf' | 'docx' }
  | { type: 'exported'; message: string | null }
  | { type: 'copyRequested' }
  /** An automatic report's numbers are read again on the server, in place of the ones shown. */
  | { type: 'againRequested' }
  | { type: 'madeAgain'; report: ReportDocument }
  | { type: 'makeEnded'; message: string | null };

/** Edits are saved this long after the last one. */
const SAVE_AFTER_MS = 1200;

/** An automatic report whose AI summary is being written is read again this often, this many times. */
const AI_CHECK_MS = 10_000;
const AI_CHECKS = 30;

const edit = (state: EditorState, change: Partial<ReportDocument>): EditorState =>
  state.report ? { ...state, report: { ...state.report, ...change }, dirty: true } : state;

const blocks = (state: EditorState) => state.report?.blocks ?? [];

/** A new block of a kind. */
export function newBlock(kind: ReportBlockType): ReportBlock {
  switch (kind) {
    case 'heading':
      return heading('New section', 1);
    case 'text':
      return paragraph('');
    case 'table':
      return {
        id: blockId(),
        type: 'table',
        title: 'Table',
        columns: ['', 'Value'],
        rows: [['', '']],
      };
    case 'kpis':
      return { id: blockId(), type: 'kpis', kpis: [{ label: 'Figure', value: '0' }] };
    case 'pageBreak':
      return pageBreak();
    case 'chart':
      // A chart is added from the chart form, with its spec; this one is a placeholder the view replaces.
      return { id: blockId(), type: 'chart', title: 'Chart' };
  }
}

/**
 * One report being written: blocks, saving (shortly after each edit, on top of the version that was read), the
 * assistant's outline and sections, rewrites, finalising (the numbers are frozen) and the PDF and DOCX exports.
 */
@Injectable()
export class ReportEditorBloc extends Bloc<EditorEvent, EditorState> {
  private readonly repo = inject(ReportDocumentsRepository);
  private readonly schedules = inject(ReportSchedulesRepository);
  private readonly assist = inject(AssistRepository);
  private readonly tiles = inject(TileLoader);
  private readonly clock = inject(DataClock);
  private readonly router = inject(Router);
  /** The portal's name in exported reports: the running header and the file's creator. */
  private readonly portal = portalName(inject(PORTAL_CONFIG).brand);

  readonly info = resource({ loader: () => this.assist.info().catch(() => null) });
  readonly report = computed(() => this.state().report);
  /** Only the owner edits; a report shared with everyone is read-only for the others. */
  readonly editable = computed(() => !!this.state().report?.mine);
  readonly final = computed(() => this.state().report?.status === 'final');
  readonly sections = computed(() => sectionsOf(blocks(this.state())));
  readonly emptySections = computed(() => this.sections().filter((s) => s.empty));
  /** The end of the newest ingested data: where a relative period ("7 days") counts back from. */
  readonly dataEnd = computed(() => this.clock.at());
  /** True when the newest data is older than now, so "7 days" are not the last 7 days of the calendar. */
  readonly dataOlder = computed(() => this.clock.anchored());
  readonly busy = computed(() => {
    const s = this.state();
    return (
      s.draft.phase === 'outlining' ||
      s.draft.phase === 'writing' ||
      s.reading ||
      !!s.exporting ||
      !!s.making
    );
  });

  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private abort: AbortController | null = null;
  private aiTimer: ReturnType<typeof setTimeout> | null = null;
  private aiChecks = 0;
  private loadedId = '';

  constructor() {
    super({
      id: '',
      report: null,
      loadError: null,
      notice: null,
      dirty: false,
      saving: false,
      draft: { phase: 'idle' },
      rewriting: null,
      exporting: null,
      reading: false,
      conflict: false,
      making: null,
    });
    inject(DestroyRef).onDestroy(() => {
      this.abort?.abort();
      if (this.aiTimer) clearTimeout(this.aiTimer);
      if (this.saveTimer) {
        clearTimeout(this.saveTimer);
        if (this.state().dirty) void this.save();
      }
    });
  }

  protected reduce(state: EditorState, event: EditorEvent): EditorState {
    switch (event.type) {
      case 'opened':
        return event.id === state.id
          ? state
          : { ...state, id: event.id, report: null, loadError: null, dirty: false };
      case 'loaded':
        return { ...state, report: event.report, loadError: null };
      case 'loadFailed':
        return { ...state, loadError: event.message };
      case 'titleEdited':
        return edit(state, { title: event.title.slice(0, 120) });
      case 'periodPicked':
        return withPeriod(state, { range: event.range, from: null, to: null });
      case 'datesPicked': {
        const period = customPeriod(event.from, event.to);
        return period
          ? { ...withPeriod(state, period), notice: null }
          : {
              ...state,
              notice: 'Pick two days, the first one first, at most 366 days apart.',
            };
      }
      case 'visibilityPicked':
        return edit(state, { visibility: event.visibility });
      case 'blockAdded': {
        const list = blocks(state);
        const at = event.after ? list.findIndex((b) => b.id === event.after) + 1 : list.length;
        const b = newBlock(event.kind);
        return edit(state, { blocks: [...list.slice(0, at), b, ...list.slice(at)] });
      }
      case 'blockEdited':
        return edit(state, {
          blocks: blocks(state).map((b) =>
            b.id === event.id
              ? {
                  ...b,
                  ...event.patch,
                  ...(event.patch.text !== undefined && b.ai ? { stale: false } : {}),
                }
              : b,
          ),
        });
      case 'blockMoved': {
        const list = [...blocks(state)];
        const i = list.findIndex((b) => b.id === event.id);
        const j = i + event.by;
        if (i < 0 || j < 0 || j >= list.length) return state;
        [list[i], list[j]] = [list[j], list[i]];
        return edit(state, { blocks: list });
      }
      case 'blockRemoved':
        return edit(state, { blocks: blocks(state).filter((b) => b.id !== event.id) });
      case 'blocksReplaced':
        return edit(state, { blocks: event.blocks });
      case 'saveStarted':
        // Edits from here on make the report dirty again and are saved by the next round.
        return { ...state, saving: true, dirty: false };
      case 'saved': {
        // Edits made while the save was on their way stay: only the version (eTag) and dates come back.
        const r = state.report;
        if (!r) return { ...state, saving: false };
        return {
          ...state,
          saving: false,
          report: {
            ...r,
            eTag: event.report.eTag,
            updatedAt: event.report.updatedAt,
            finalizedAt: event.report.finalizedAt,
          },
        };
      }
      case 'saveFailed':
        return {
          ...state,
          saving: false,
          dirty: true,
          notice: event.message,
          conflict: event.conflict,
        };
      case 'limitNoticed':
        return { ...state, notice: event.message };
      case 'noticeDismissed':
        return { ...state, notice: null };
      case 'draftRequested':
        return { ...state, draft: { phase: 'outlining' }, notice: null };
      case 'outlined':
      case 'outlineEdited':
        return { ...state, draft: { phase: 'outline', outline: event.outline } };
      case 'outlineDropped':
      case 'draftStopped':
        return { ...state, draft: { phase: 'idle' } };
      case 'outlineAccepted': {
        // The outline becomes the report's headings, each with an empty paragraph the sections then fill.
        if (state.draft.phase !== 'outline' || !state.report) return state;
        const outline = state.draft.outline;
        const added = outline.sections.flatMap((s) => [
          heading(s.heading, 1),
          { ...paragraph(''), title: s.ask },
        ]);
        const title =
          state.report.blocks.length || state.report.title !== 'New report'
            ? {}
            : { title: outline.title };
        return edit(state, { ...title, blocks: [...state.report.blocks, ...added] });
      }
      case 'emptySectionsDrafted':
        return state;
      case 'writingStarted':
        return {
          ...state,
          draft: { phase: 'writing', total: event.total, done: 0, failed: [], current: '' },
        };
      case 'sectionStarted':
        return state.draft.phase === 'writing'
          ? { ...state, draft: { ...state.draft, current: event.heading } }
          : state;
      case 'sectionWritten': {
        const next = edit(state, {
          blocks: fillSection(blocks(state), event.placeholder, event.blocks),
        });
        return state.draft.phase === 'writing'
          ? { ...next, draft: { ...state.draft, done: state.draft.done + 1 } }
          : next;
      }
      case 'sectionFailed':
        return state.draft.phase === 'writing'
          ? {
              ...state,
              draft: {
                ...state.draft,
                done: state.draft.done + 1,
                failed: [...state.draft.failed, event.heading],
              },
            }
          : state;
      case 'draftFailed':
        return { ...state, draft: { phase: 'idle' }, notice: event.message };
      case 'rewriteRequested':
        return { ...state, rewriting: event.id, notice: null };
      case 'rewritten': {
        const next = event.text
          ? edit(state, {
              blocks: blocks(state).map((b) =>
                b.id === event.id ? { ...b, text: event.text!, ai: true, stale: false } : b,
              ),
            })
          : state;
        return { ...next, rewriting: null, notice: event.message ?? next.notice };
      }
      case 'finaliseRequested':
      case 'numbersRequested':
        return { ...state, reading: true, notice: null };
      case 'numbersRead': {
        const r = state.report;
        if (!r) return { ...state, reading: false };
        const updated = r.blocks.map((b) => {
          if (event.snapshots.has(b.id)) return { ...b, snapshot: event.snapshots.get(b.id) };
          // Text the assistant wrote from the old numbers may not match the new ones.
          if (!event.final && b.type === 'text' && b.ai) return { ...b, stale: true };
          return b;
        });
        const next = {
          ...edit(state, { blocks: updated, status: event.final ? 'final' : 'draft' }),
        };
        // A final report states the exact days its frozen numbers cover, so "7 days" becomes those days.
        if (event.final && !(r.from && r.to)) {
          const days = reportRange(r, event.at);
          const fixed = {
            range: null,
            from: new Date(days.from * 1000).toISOString(),
            to: new Date(days.to * 1000).toISOString(),
          };
          return { ...withPeriod(next, fixed), reading: false };
        }
        return { ...next, reading: false };
      }
      case 'readFailed':
        return { ...state, reading: false, notice: event.message };
      case 'reopened':
        return edit(state, { status: 'draft' });
      case 'exportRequested':
        return { ...state, exporting: event.format, notice: null };
      case 'exported':
        return { ...state, exporting: null, notice: event.message };
      case 'copyRequested':
        return { ...state, making: 'copy', notice: null };
      case 'againRequested':
        return { ...state, making: 'again', notice: null };
      case 'madeAgain':
        return { ...state, making: null, report: event.report };
      case 'makeEnded':
        return { ...state, making: null, notice: event.message };
    }
  }

  protected override handle(event: EditorEvent, state: EditorState): void {
    switch (event.type) {
      case 'opened':
        if (event.id !== this.loadedId) {
          this.loadedId = event.id;
          this.aiChecks = 0;
          void this.load(event.id);
        }
        break;
      case 'draftRequested':
        void this.outline(event.brief);
        break;
      case 'outlineAccepted':
      case 'emptySectionsDrafted':
        void this.writeSections();
        break;
      case 'draftStopped':
        this.abort?.abort();
        break;
      case 'rewriteRequested':
        void this.rewrite(event.id, event.how, event.language);
        break;
      case 'finaliseRequested':
        void this.readNumbers(true);
        break;
      case 'numbersRequested':
        void this.readNumbers(false);
        break;
      case 'exportRequested':
        void this.export(event.format);
        break;
      case 'copyRequested':
        void this.copy();
        break;
      case 'againRequested':
        void this.makeAgain();
        break;
      case 'loaded':
      case 'madeAgain':
        this.watchAi(event.report);
        break;
    }
    if (state.dirty && !state.saving && !state.conflict) this.queueSave();
  }

  private async load(id: string): Promise<void> {
    try {
      this.add({ type: 'loaded', report: await this.repo.get(id) });
    } catch (e) {
      this.add({
        type: 'loadFailed',
        message: problemMessage(e, 'The report could not be loaded.', {
          404: 'There is no such report, or it is not shared with you.',
        }),
      });
    }
  }

  /** Reads the report again until its AI summary is there, or until it is clear that none comes. */
  private watchAi(r: ReportDocument): void {
    if (this.aiTimer) clearTimeout(this.aiTimer);
    this.aiTimer = null;
    if (r.automatic?.ai !== 'pending' || this.aiChecks >= AI_CHECKS) return;
    this.aiTimer = setTimeout(() => {
      this.aiChecks++;
      void this.repo.get(r.id).then(
        (report) => {
          if (this.loadedId === r.id) this.add({ type: 'loaded', report });
        },
        () => undefined, // The report on the page stays; a reload shows what is wrong.
      );
    }, AI_CHECK_MS);
  }

  private async copy(): Promise<void> {
    const r = this.state().report;
    if (!r) return;
    try {
      const made = await this.repo.create(copyOf(r));
      this.add({ type: 'makeEnded', message: null });
      await this.router.navigate(['/reports', made.id]);
    } catch (e) {
      this.add({
        type: 'makeEnded',
        message: problemMessage(e, 'The copy could not be made.', {
          409: 'You have the most reports allowed (100). Delete one first.',
        }),
      });
    }
  }

  private async makeAgain(): Promise<void> {
    const r = this.state().report;
    if (!r?.automatic || !r.preset || !r.from) return;
    const { workspace, cadence } = r.automatic;
    try {
      const report = await this.schedules.produce(
        { preset: r.preset, workspace, cadence },
        r.from.slice(0, 10),
      );
      this.aiChecks = 0;
      this.add({ type: 'madeAgain', report });
    } catch (e) {
      this.add({
        type: 'makeEnded',
        message: problemMessage(e, 'The report could not be made again.', {
          409: problemText(e),
          403: 'Only operators and admins can make an automatic report again.',
          404: 'This workspace no longer exists, so the report cannot be made again.',
        }),
      });
    }
  }

  private queueSave(): void {
    if (!this.editable()) return;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.save();
    }, SAVE_AFTER_MS);
  }

  /** Saves the report on top of the version that was read; edits made meanwhile are saved by the next round. */
  private async save(): Promise<void> {
    const r = this.state().report;
    if (!r || !r.mine) return;
    this.add({ type: 'saveStarted' });
    try {
      this.add({ type: 'saved', report: await this.repo.update(r.id, contentOf(r), r.eTag) });
    } catch (e) {
      this.add({
        type: 'saveFailed',
        conflict: httpStatus(e) === 412,
        message: problemMessage(e, 'The report could not be saved.', {
          412: 'This report was changed somewhere else. Reload the page to see that version; your last edits are not saved.',
          413: 'The report is too large to save. Remove a few charts or tables.',
        }),
      });
    }
  }

  /** Asks the assistant for one question's answer in a mode; resolves with what came back. */
  private async ask(question: string, extras: ChatExtras, signal: AbortSignal) {
    let text = '';
    let outline: ReportOutline | null = null;
    let section: { text: string; tiles: string[]; sources: string[] } | null = null;
    let error: string | null = null;
    let notice: string | undefined;
    const tiles: DashboardTile[] = [];
    const conversation = crypto.randomUUID();
    for await (const ev of this.assist.chat(
      [{ role: 'user', content: question }],
      null,
      conversation,
      signal,
      { dataClock: iso(this.clock.at()), ...extras },
    ) as AsyncIterable<AssistEvent>) {
      if (ev.type === 'text') text += ev.delta;
      else if (ev.type === 'tile') tiles.push(ev.tile);
      else if (ev.type === 'outline') outline = ev.outline;
      else if (ev.type === 'section') section = ev;
      else if (ev.type === 'error') error = ev.message;
      else if (ev.type === 'done') notice = ev.notice;
    }
    if (notice) this.add({ type: 'limitNoticed', message: notice });
    return { text, outline, section, tiles, error };
  }

  private async outline(brief: string): Promise<void> {
    const r = this.state().report;
    if (!r) return;
    this.abort = new AbortController();
    const question =
      brief.trim() ||
      `Propose an outline for a report titled "${r.title}" about this data, for the period it covers.`;
    try {
      const got = await this.ask(
        question,
        { mode: 'outline', scope: reportScope(r, this.clock.at()) },
        this.abort.signal,
      );
      if (got.outline?.sections.length) this.add({ type: 'outlined', outline: got.outline });
      else
        this.add({
          type: 'draftFailed',
          message:
            got.error ??
            'The assistant did not propose an outline. Try again, or describe the report.',
        });
    } catch (e) {
      if (this.abort.signal.aborted) return;
      this.add({
        type: 'draftFailed',
        message: problemMessage(e, 'The assistant could not be reached.', {}),
      });
    }
  }

  /**
   * Writes every empty section one at a time, in report order. Each section lands in the report as soon as it is
   * written, so it is saved on its own and Stop keeps the ones already done.
   */
  private async writeSections(): Promise<void> {
    const r = this.state().report;
    if (!r) return;
    const todo = this.sections().filter((s) => s.empty);
    if (!todo.length) return;
    const all = this.sections().map((s) => s.heading);
    this.abort = new AbortController();
    const signal = this.abort.signal;
    this.add({ type: 'writingStarted', total: todo.length });
    let why = '"Draft empty sections" tries them again.';
    for (const s of todo) {
      if (signal.aborted) break;
      this.add({ type: 'sectionStarted', heading: s.heading });
      try {
        const got = await this.ask(
          s.ask || `Write the section "${s.heading}".`,
          {
            mode: 'section',
            scope: reportScope(r, this.clock.at()),
            section: {
              reportTitle: r.title,
              heading: s.heading,
              ask: s.ask || undefined,
              others: all.filter((h) => h !== s.heading),
            },
          },
          signal,
        );
        if (!got.section) {
          why = got.error ?? why;
          this.add({ type: 'sectionFailed', heading: s.heading });
          continue;
        }
        const period = this.state().report ?? r;
        this.add({
          type: 'sectionWritten',
          placeholder: s.id,
          blocks: sectionBlocks(
            s.heading,
            got.section.text,
            got.section.sources,
            got.tiles,
            got.section.tiles,
            period,
          ),
        });
      } catch {
        if (!signal.aborted) this.add({ type: 'sectionFailed', heading: s.heading });
      }
    }
    const d = this.state().draft;
    if (d.phase !== 'writing') return;
    if (d.failed.length) {
      this.add({
        type: 'draftFailed',
        message: `These sections could not be written: ${d.failed.join(', ')}. ${why}`,
      });
    } else {
      this.add({ type: 'draftStopped' });
    }
  }

  private async rewrite(id: string, how: RewriteHow, language?: string): Promise<void> {
    const b = blocks(this.state()).find((x) => x.id === id);
    if (!b?.text?.trim()) {
      this.add({ type: 'rewritten', id, text: null });
      return;
    }
    const abort = new AbortController();
    try {
      const got = await this.ask(
        rewriteAsk(how, b.text, language),
        { mode: 'rewrite' },
        abort.signal,
      );
      const text = got.text.trim();
      this.add({
        type: 'rewritten',
        id,
        text: text || null,
        message: text ? undefined : (got.error ?? 'The assistant returned no text.'),
      });
    } catch (e) {
      this.add({
        type: 'rewritten',
        id,
        text: null,
        message: problemMessage(e, 'The assistant could not be reached.', {}),
      });
    }
  }

  /** Reads every chart's numbers: to freeze them (finalise) or to bring a report up to date. */
  private async readNumbers(final: boolean): Promise<void> {
    const at = this.clock.at();
    try {
      const snapshots = await this.snapshots(blocks(this.state()), true, at);
      this.add({ type: 'numbersRead', snapshots, final, at });
    } catch {
      this.add({
        type: 'readFailed',
        message: 'The numbers of a chart could not be read. Nothing was changed.',
      });
    }
  }

  /** The snapshot of each chart: read again when `fresh`, else the kept one where there is one. */
  private async snapshots(
    list: ReportBlock[],
    fresh: boolean,
    at = this.clock.at(),
  ): Promise<Map<string, ReportBlock['snapshot']>> {
    const out = new Map<string, ReportBlock['snapshot']>();
    const charts = list.filter((b) => b.type === 'chart' && b.spec);
    await inPool(charts, 4, async (b) => {
      if (!fresh && b.snapshot) out.set(b.id, b.snapshot);
      else out.set(b.id, snapshotOf(await this.tiles.load(b.spec!, at)));
    });
    return out;
  }

  /** Builds the file in the browser and downloads it. A draft's charts are read now; a final report's are kept. */
  private async export(format: 'pdf' | 'docx'): Promise<void> {
    const r = this.state().report;
    if (!r) return;
    const at = this.clock.at();
    try {
      const snaps = await this.snapshots(r.blocks, r.status !== 'final', at);
      const withNumbers = {
        ...r,
        blocks: r.blocks.map((b) => (snaps.has(b.id) ? { ...b, snapshot: snaps.get(b.id) } : b)),
      };
      const doc = exportDoc(
        withNumbers,
        (s, width) => {
          const height = chartHeight(s, width);
          const dataUrl = chartImage(s, { width, height });
          return dataUrl ? { dataUrl, height } : null;
        },
        at,
        this.portal,
      );
      const blob =
        format === 'pdf'
          ? await import('./export-pdf').then((m) => m.pdfBlob(doc))
          : await import('./export-docx').then((m) => m.docxBlob(doc));
      download(blob, fileName(r.title, format));
      this.add({ type: 'exported', message: null });
    } catch {
      this.add({
        type: 'exported',
        message: `The ${format.toUpperCase()} could not be made. A chart's numbers may not have loaded; try again.`,
      });
    }
  }

  /** Deletes the report and goes back to the list. */
  async remove(): Promise<void> {
    const r = this.state().report;
    if (!r) return;
    await this.repo.delete(r.id);
    await this.router.navigate(['/reports']);
  }
}

/** The report on another period, with every chart moved to it so the whole report reads the same days. */
function withPeriod(
  state: EditorState,
  period: Pick<ReportDocument, 'range' | 'from' | 'to'>,
): EditorState {
  const r = state.report;
  if (!r) return state;
  return edit(state, {
    ...period,
    blocks: r.blocks.map((b) => (b.spec ? { ...b, spec: onPeriod(b.spec, period) } : b)),
  });
}

/** Saves a file through a temporary link. */
function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
