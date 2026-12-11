// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Router } from '@angular/router';
import type { Revision } from '../data/models/workflows';
import { Bloc } from '../core/bloc/bloc';
import { httpStatus, problemText } from '../data/problem';
import { WorkflowsRepository } from '../data/workflows.repository';
import { SandboxService } from '../sandbox/sandbox-service';
import { configParseError } from './config-editor';

export interface EditorState {
  workflowId: string | null;
  current: Revision | null;
  text: string;
  /** The loaded revision's config as text, to tell what was edited. */
  saved: string;
  saving: boolean;
  message: { kind: 'ok' | 'error'; text: string } | null;
  compareTo: number | string | null;
}

export type EditorEvent =
  | { type: 'opened'; workflowId: string }
  | { type: 'loaded'; revision: Revision }
  | { type: 'textEdited'; text: string }
  | { type: 'reverted' }
  | { type: 'compareToggled'; revision: number | string | null }
  | { type: 'testPressed' }
  | { type: 'savePressed' }
  | { type: 'saved'; revision: Revision }
  | { type: 'failed'; text: string };

const EMPTY = {
  current: null,
  text: '',
  saved: '',
  saving: false,
  message: null,
  compareTo: null,
};

const asText = (revision: Revision) => JSON.stringify(revision.config, null, 2);

@Injectable()
export class EditorBloc extends Bloc<EditorEvent, EditorState> {
  private readonly repo = inject(WorkflowsRepository);
  private readonly router = inject(Router);
  private readonly sandbox = inject(SandboxService);

  private readonly workflowId = computed(() => this.state().workflowId);
  private readonly currentRevision = computed(() => this.state().current?.revision);
  private readonly compareTo = computed(() => this.state().compareTo);
  readonly dirty = computed(
    () => this.state().current !== null && this.state().text !== this.state().saved,
  );
  readonly parseError = computed(() => configParseError(this.state().text));

  readonly revisions = resource({
    params: () => {
      const id = this.workflowId();
      return id ? { id, rev: this.currentRevision() } : undefined;
    },
    loader: ({ params }) => this.repo.revisions(params.id),
  });

  readonly diff = resource({
    params: () => {
      const id = this.workflowId();
      const from = this.compareTo();
      const to = this.currentRevision();
      return !id || from === null || to === undefined ? undefined : { id, from, to };
    },
    loader: ({ params }) => this.repo.diff(params.id, params.from, params.to),
  });

  constructor() {
    super({ workflowId: null, ...EMPTY });
  }

  protected reduce(state: EditorState, event: EditorEvent): EditorState {
    switch (event.type) {
      case 'opened':
        return state.workflowId === event.workflowId
          ? state
          : { workflowId: event.workflowId, ...EMPTY };
      case 'loaded': {
        const text = asText(event.revision);
        return { ...state, current: event.revision, text, saved: text };
      }
      case 'textEdited':
        return { ...state, text: event.text };
      case 'reverted':
        return { ...state, text: state.saved, message: null };
      case 'compareToggled':
        return {
          ...state,
          compareTo: state.compareTo === event.revision ? null : event.revision,
        };
      case 'testPressed':
        return state;
      case 'savePressed':
        return this.canSave(state) ? { ...state, saving: true, message: null } : state;
      case 'saved': {
        const text = asText(event.revision);
        const done = `Saved as revision ${event.revision.revision}. Agents pick it up on their next sync.`;
        return {
          ...state,
          current: event.revision,
          text,
          saved: text,
          saving: false,
          message: { kind: 'ok', text: done },
        };
      }
      case 'failed':
        return { ...state, saving: false, message: { kind: 'error', text: event.text } };
    }
  }

  override add(event: EditorEvent): void {
    // A second press while saving must not send a second revision.
    if (event.type === 'savePressed' && !this.canSave(this.state())) return;
    if (event.type === 'opened' && event.workflowId === this.state().workflowId) return;
    super.add(event);
  }

  protected override handle(event: EditorEvent, state: EditorState): void {
    if (event.type === 'opened') void this.load(event.workflowId);
    else if (event.type === 'savePressed') void this.save(state);
    else if (event.type === 'testPressed') this.test(state);
  }

  private canSave(state: EditorState): boolean {
    return (
      state.current !== null &&
      state.text !== state.saved &&
      !configParseError(state.text) &&
      !state.saving
    );
  }

  private async load(workflowId: string): Promise<void> {
    try {
      const revision = await this.repo.revision(workflowId);
      if (this.state().workflowId === workflowId) this.add({ type: 'loaded', revision });
    } catch (e) {
      const text =
        httpStatus(e) === 404 ? 'There is no such workflow.' : 'The workflow could not be loaded.';
      this.add({ type: 'failed', text });
    }
  }

  /** Opens the sandbox with this config, edits included; saving there makes a new revision of this workflow. */
  private test({ current, workflowId, text, saved }: EditorState): void {
    if (!current || configParseError(text)) return;
    this.sandbox.give({
      workflowId: workflowId!,
      revision: current.revision,
      eTag: current.eTag,
      text,
      savedText: saved,
    });
    void this.router.navigate(['/settings/sandbox']);
  }

  private async save({ workflowId, current, text }: EditorState): Promise<void> {
    try {
      // Saves only on top of the revision that was loaded; someone else's newer save is never overwritten.
      const revision = await this.repo.storeConfig(workflowId!, JSON.parse(text), current!.eTag);
      this.add({ type: 'saved', revision });
    } catch (e) {
      const status = httpStatus(e);
      this.add({
        type: 'failed',
        text:
          status === 412
            ? 'This workflow changed since you opened it. Copy your edits, reload the page, and apply them again.'
            : status === 400
              ? 'The config was refused: ' + problemText(e)
              : status === 403
                ? 'Your role cannot change workflows (operator needed).'
                : 'The config could not be saved.',
      });
    }
  }
}
