// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  inject,
  Injectable,
  linkedSignal,
  resource,
} from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { messagesProblem, MessagesRepository } from '../data/messages.repository';
import type { Conversation, ConversationDetail } from '../data/models/messages';
import type { Page } from '../data/pages';
import { isPicture } from './messages-model';

/** How many conversations are read at first, and how many more each time. */
export const CONVERSATION_ROWS = 50;
/** How many messages of the open conversation are read at first, and how many more each time. */
export const MESSAGE_ROWS = 50;
/** The most messages the service gives at once. */
const MAX_MESSAGES = 1000;
/** How often the page looks for new messages while it is in view. */
export const LOOK_EVERY_MS = 30_000;
/** How long the service takes to fetch what is new on a platform, about. */
export const FETCHED_AFTER_MS = 5_000;
/** How often an answer that is being suggested is looked for. */
export const DRAFT_EVERY_MS = 10_000;

/** What the address asks for. */
export interface MessagesView {
  waiting: boolean;
  /** The stay whose conversations are listed; null: of all. */
  booking: string | null;
  /** The open conversation. */
  open: string | null;
}

/** A file of a message, fetched on request. */
export interface OpenFile {
  url: string;
  picture: boolean;
}

export interface MessagesState extends MessagesView {
  rows: number;
  messageRows: number;
  /** What is being done: the buttons wait. */
  busy: 'send' | 'done' | 'check' | null;
  message: { ok: boolean; text: string } | null;
  /** The answers as they are being written, by conversation. */
  written: Readonly<Record<string, string>>;
  /** By message and number, as `fileKey` makes it. `loading` while it is fetched. */
  files: Readonly<Record<string, OpenFile | 'loading' | 'failed'>>;
}

export type MessagesEvent =
  | ({ type: 'opened' } & MessagesView)
  | { type: 'morePressed' }
  | { type: 'olderPressed' }
  | { type: 'refreshPressed' }
  | { type: 'checkPressed' }
  | { type: 'typed'; id: string; text: string }
  | { type: 'draftUsed'; id: string; text: string }
  | { type: 'sendPressed'; id: string; platform: string }
  | { type: 'donePressed'; id: string }
  | { type: 'filePressed'; id: string; messageId: string; number: number }
  | { type: 'fileRead'; key: string; file: OpenFile | 'failed' }
  | { type: 'started'; what: 'send' | 'done' | 'check' }
  | { type: 'finished'; ok: boolean; text: string | null; sent?: { id: string; text: string } };

export const fileKey = (messageId: string, number: number): string => `${messageId}/${number}`;

/** What guests write on the booking platforms, and the owner's answers. Nothing is sent but what the owner sends. */
@Injectable()
export class MessagesBloc extends Bloc<MessagesEvent, MessagesState> {
  private readonly repo = inject(MessagesRepository);
  private readonly document = inject(DOCUMENT);
  /** Apart from the state, so two presses in a row are told apart at once. */
  private working = false;
  /** The number of an answer whose sending failed without a clear reason: the same text again is the same message. */
  private readonly attempts = new Map<string, { messageId: string; text: string }>();
  private readonly urls: string[] = [];
  private later: ReturnType<typeof setTimeout> | undefined;
  private gone = false;

  private readonly waiting = computed(() => this.state().waiting);
  private readonly booking = computed(() => this.state().booking);
  private readonly rows = computed(() => this.state().rows);
  private readonly openId = computed(() => this.state().open);
  private readonly messageRows = computed(() => this.state().messageRows);

  readonly summary = resource({ loader: () => this.repo.summary() });
  /** While it is read again, what was read before stays. */
  readonly counts = linkedSignal<ReturnType<typeof this.known>, ReturnType<typeof this.known>>({
    source: () => this.known(),
    computation: (now, before) => now ?? before?.value ?? null,
  }).asReadonly();

  readonly list = resource({
    params: () => ({ waiting: this.waiting(), booking: this.booking(), rows: this.rows() }),
    loader: async ({ params: { waiting, booking, rows } }) => {
      const pages = await Promise.all(
        Array.from({ length: rows / CONVERSATION_ROWS }, (_, i) =>
          this.repo.list(
            { ...(waiting ? { waiting } : {}), ...(booking ? { bookingId: booking } : {}) },
            i + 1,
            CONVERSATION_ROWS,
          ),
        ),
      );
      // One that moved up while the pages were read is on two of them.
      const items = new Map(pages.flatMap((p) => p.items).map((c) => [c.id, c]));
      return { items: [...items.values()], total: pages[0]!.total };
    },
  });
  private readonly listed = computed(() => `${this.waiting()} ${this.booking()}`);
  readonly conversations = linkedSignal<
    { of: string; page: Page<Conversation> | null },
    Page<Conversation> | null
  >({
    source: () => ({ of: this.listed(), page: this.list.hasValue() ? this.list.value() : null }),
    computation: (now, before) =>
      now.page ?? (before?.source.of === now.of ? (before.value ?? null) : null),
  }).asReadonly();

  readonly detail = resource({
    params: () => {
      const id = this.openId();
      return id ? { id, count: this.messageRows() } : undefined;
    },
    loader: ({ params }) => this.repo.read(params.id, params.count),
  });
  readonly conversation = linkedSignal<
    { id: string | null; read: ConversationDetail | null },
    ConversationDetail | null
  >({
    source: () => ({
      id: this.openId(),
      read: this.detail.hasValue() ? (this.detail.value() ?? null) : null,
    }),
    computation: (now, before) => {
      const read = now.read?.conversation.id === now.id ? now.read : null;
      return read ?? (before?.source.id === now.id ? (before.value ?? null) : null);
    },
  }).asReadonly();

  constructor() {
    super({
      waiting: false,
      booking: null,
      open: null,
      rows: CONVERSATION_ROWS,
      messageRows: MESSAGE_ROWS,
      busy: null,
      message: null,
      written: {},
      files: {},
    });
    const timer = setInterval(() => this.look(), LOOK_EVERY_MS);
    const look = () => this.look();
    let draft: ReturnType<typeof setTimeout> | undefined;
    effect(() => {
      clearTimeout(draft);
      if (this.conversation()?.draft?.status === 'writing')
        draft = setTimeout(() => {
          if (this.document.visibilityState !== 'hidden') this.detail.reload();
        }, DRAFT_EVERY_MS);
    });
    this.document.addEventListener('visibilitychange', look);
    inject(DestroyRef).onDestroy(() => {
      this.gone = true;
      clearInterval(timer);
      clearTimeout(this.later);
      clearTimeout(draft);
      this.document.removeEventListener('visibilitychange', look);
      this.urls.forEach((url) => URL.revokeObjectURL(url));
    });
  }

  protected reduce(state: MessagesState, event: MessagesEvent): MessagesState {
    switch (event.type) {
      case 'opened': {
        const { waiting, booking, open } = event;
        const sameList = waiting === state.waiting && booking === state.booking;
        if (sameList && open === state.open) return state;
        return {
          ...state,
          waiting,
          booking,
          open,
          rows: sameList ? state.rows : CONVERSATION_ROWS,
          messageRows: open === state.open ? state.messageRows : MESSAGE_ROWS,
          message: null,
        };
      }
      case 'morePressed':
        return { ...state, rows: state.rows + CONVERSATION_ROWS };
      case 'olderPressed':
        return {
          ...state,
          messageRows: Math.min(MAX_MESSAGES, state.messageRows + 4 * MESSAGE_ROWS),
        };
      // What is sent is what is in the box: a later suggestion never changes it.
      case 'draftUsed':
      case 'typed':
        return { ...state, written: { ...state.written, [event.id]: event.text } };
      case 'filePressed':
        return {
          ...state,
          files: { ...state.files, [fileKey(event.messageId, event.number)]: 'loading' },
        };
      case 'fileRead':
        return { ...state, files: { ...state.files, [event.key]: event.file } };
      case 'started':
        return { ...state, busy: event.what, message: null };
      case 'finished': {
        const { sent } = event;
        // What was typed while it was on its way stays.
        const written =
          sent && (state.written[sent.id] ?? '').trim() === sent.text
            ? { ...state.written, [sent.id]: '' }
            : state.written;
        return {
          ...state,
          busy: null,
          written,
          message: event.text ? { ok: event.ok, text: event.text } : null,
        };
      }
      default:
        return state;
    }
  }

  protected override handle(event: MessagesEvent, state: MessagesState): void {
    switch (event.type) {
      case 'opened':
        if (event.open) void this.open(event.open);
        break;
      case 'refreshPressed':
        this.reload();
        break;
      case 'finished':
        // After a refusal too: it often means that something changed since the page was read.
        this.reload();
        break;
      case 'checkPressed':
        void this.run('check', async () => {
          await this.repo.check();
          this.reloadSoon();
          return { text: 'We are asking the booking platforms. New messages show here.' };
        });
        break;
      case 'donePressed':
        void this.run('done', async () => {
          await this.repo.done(event.id);
          return { text: null };
        });
        break;
      case 'sendPressed': {
        const { id, platform } = event;
        const text = (state.written[id] ?? '').trim();
        if (text) void this.run('send', () => this.send(id, text, platform));
        break;
      }
      case 'filePressed':
        void this.fetchFile(event.id, event.messageId, event.number);
        break;
    }
  }

  private known() {
    return this.summary.hasValue() ? this.summary.value() : null;
  }

  private async send(id: string, text: string, platform: string) {
    const before = this.attempts.get(id);
    const attempt =
      before?.text === text ? before : { messageId: globalThis.crypto.randomUUID(), text };
    this.attempts.set(id, attempt);
    const m = await this.repo.write(id, attempt.messageId, text);
    this.attempts.delete(id);
    return {
      text:
        m.state === 'said'
          ? null
          : `${platform} did not confirm your message. We are checking whether it arrived.`,
      sent: { id, text },
    };
  }

  private async open(id: string): Promise<void> {
    try {
      await this.repo.opened(id);
    } catch {
      // It is read all the same.
    }
    if (this.gone) return;
    this.reload();
    this.reloadSoon();
  }

  private look(): void {
    if (this.document.visibilityState === 'hidden') return;
    const { open } = this.state();
    // A message that comes in while its conversation is open is seen.
    if (open && this.conversation()?.conversation.unread) void this.open(open);
    else this.reload();
  }

  private reload(): void {
    this.summary.reload();
    this.list.reload();
    this.detail.reload();
  }

  private reloadSoon(): void {
    clearTimeout(this.later);
    this.later = setTimeout(() => this.reload(), FETCHED_AFTER_MS);
  }

  private async fetchFile(id: string, messageId: string, number: number): Promise<void> {
    const key = fileKey(messageId, number);
    try {
      const blob = await this.repo.file(id, messageId, number);
      if (this.gone) return;
      const url = URL.createObjectURL(blob);
      this.urls.push(url);
      this.add({ type: 'fileRead', key, file: { url, picture: isPicture(blob.type) } });
    } catch {
      this.add({ type: 'fileRead', key, file: 'failed' });
    }
  }

  private async run(
    what: 'send' | 'done' | 'check',
    call: () => Promise<{ text: string | null; sent?: { id: string; text: string } }>,
  ): Promise<void> {
    if (this.working) return;
    this.working = true;
    this.add({ type: 'started', what });
    try {
      const done = await call();
      this.working = false;
      this.add({ type: 'finished', ok: true, ...done });
    } catch (e) {
      this.working = false;
      const fallback = what === 'send' ? 'The message could not be sent' : 'It could not be done';
      this.add({ type: 'finished', ok: false, text: messagesProblem(e, fallback) });
    }
  }
}
