// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable, resource, signal } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { DetectionSettings } from '../core/detection-settings';
import { DetectionDoc, DetectionRepository } from '../data/detection.repository';
import { httpStatus } from '../data/problem';
import { RequestCache } from '../data/request-cache';
import { DEFAULT_DETECTION, Detection } from '../overview/detection';

export interface DetectionState {
  /** What the fields show: only the values that differ from the defaults. */
  draft: Partial<Detection>;
  defaults: Detection;
  eTag: string | null;
  saving: boolean;
  message: { kind: 'ok' | 'error'; text: string } | null;
}

export type DetectionEvent =
  | { type: 'loaded'; doc: DetectionDoc }
  | { type: 'typed'; key: keyof Detection; raw: string }
  | { type: 'resetPressed' }
  | { type: 'savePressed' }
  | { type: 'saveEnded'; message: { kind: 'ok' | 'error'; text: string }; doc?: DetectionDoc };

@Injectable()
export class DetectionBloc extends Bloc<DetectionEvent, DetectionState> {
  private readonly repo = inject(DetectionRepository);
  private readonly settings = inject(DetectionSettings);
  private readonly cache = inject(RequestCache);
  private readonly loads = signal(0);

  readonly stored = resource({
    params: () => this.loads(),
    loader: async () => {
      const doc = await this.repo.settings();
      this.add({ type: 'loaded', doc });
      return doc;
    },
  });

  constructor() {
    super({ draft: {}, defaults: DEFAULT_DETECTION, eTag: null, saving: false, message: null });
  }

  protected reduce(state: DetectionState, event: DetectionEvent): DetectionState {
    switch (event.type) {
      case 'loaded':
        return {
          ...state,
          draft: event.doc.values,
          defaults: event.doc.defaults,
          eTag: event.doc.eTag,
        };
      case 'typed': {
        const draft = { ...state.draft };
        const n = Number(event.raw);
        if (event.raw.trim() === '' || !Number.isFinite(n)) delete draft[event.key];
        else draft[event.key] = n;
        return { ...state, draft, message: null };
      }
      case 'resetPressed':
        return { ...state, draft: {}, saving: true, message: null };
      case 'savePressed':
        return { ...state, saving: true, message: null };
      case 'saveEnded':
        return {
          ...state,
          saving: false,
          message: event.message,
          ...(event.doc
            ? { draft: event.doc.values, defaults: event.doc.defaults, eTag: event.doc.eTag }
            : {}),
        };
    }
  }

  protected override handle(event: DetectionEvent, state: DetectionState): void {
    if (event.type === 'savePressed' || event.type === 'resetPressed') void this.save(state);
  }

  private async save({ draft, eTag }: DetectionState): Promise<void> {
    if (eTag === null) {
      this.add({
        type: 'saveEnded',
        message: { kind: 'error', text: 'The settings are not loaded yet.' },
      });
      return;
    }
    try {
      const doc = await this.repo.store(draft, eTag);
      this.settings.reload();
      // The Overview's usual-day window comes from fbmcp-c, so answers cached under the old one are stale.
      this.cache.invalidate();
      this.add({
        type: 'saveEnded',
        doc,
        message: { kind: 'ok', text: 'Saved. Every page uses them from now on.' },
      });
    } catch (e) {
      const status = httpStatus(e);
      if (status === 412) this.loads.update((n) => n + 1);
      const text =
        status === 403
          ? 'Only operators and admins can change these.'
          : status === 400
            ? 'A value is out of range. Hover a field for what it needs.'
            : status === 412
              ? 'Someone else changed them. Their values are shown now; check and save again.'
              : 'The settings could not be saved.';
      this.add({ type: 'saveEnded', message: { kind: 'error', text } });
    }
  }
}
