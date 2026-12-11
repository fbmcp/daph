// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpEventType } from '@angular/common/http';
import { computed, DestroyRef, inject, Injectable } from '@angular/core';
import { Subject, Subscription } from 'rxjs';
import type { PortalUploadStatus, Workflow } from '../data/models/workflows';
import { Bloc } from '../core/bloc/bloc';
import { RequestCache } from '../data/request-cache';
import { RunsRepository } from '../data/runs.repository';
import { WorkflowsRepository } from '../data/workflows.repository';
import { resolveWorkspaces } from '../workspaces/shared/workspace-resolver';
import { runFinishedLabel, validateUploadSelection } from './upload-model';

const POLL_MS = 1500;

export interface UploadState {
  workflows: readonly Workflow[];
  status: PortalUploadStatus | null;
  workflowId: string;
  terminal: string;
  files: File[];
  dragOver: boolean;
  uploading: boolean;
  tracking: boolean;
  uploadPct: number;
  uploadError: string | null;
  /** Counts the accepted submits, so one is sent once. */
  attempt: number;
  runId: string | null;
  runState: { done: boolean; ok: boolean; text: string } | null;
}

export type UploadEvent =
  | {
      type: 'inputsChanged';
      workflows: readonly Workflow[];
      status: PortalUploadStatus | null;
    }
  | { type: 'opened'; workflow: string | undefined }
  | { type: 'closed' }
  | { type: 'workflowPicked'; workflowId: string }
  | { type: 'terminalTyped'; terminal: string }
  | { type: 'dragEntered' }
  | { type: 'dragLeft' }
  | { type: 'filesAdded'; files: File[] }
  | { type: 'fileRemoved'; index: number }
  | { type: 'submitted' }
  | { type: 'progressed'; pct: number }
  | { type: 'uploaded'; workflowId: string; runId: string }
  | { type: 'uploadFailed'; message: string }
  | { type: 'runChecked'; runId: string; state: NonNullable<UploadState['runState']> };

const IDLE = {
  terminal: '',
  files: [] as File[],
  dragOver: false,
  uploading: false,
  tracking: false,
  uploadPct: 0,
  uploadError: null,
  runId: null,
  runState: null,
};

const busy = (s: UploadState) => s.uploading || s.tracking;

const check = (s: Pick<UploadState, 'files' | 'status'>) =>
  validateUploadSelection(
    s.files,
    Number(s.status?.maxFiles ?? 32),
    Number(s.status?.maxUploadBytes ?? 536_870_912),
  );

const submittable = (s: UploadState) =>
  !busy(s) && s.files.length > 0 && !!s.workflowId && !check(s).error;

/** The upload in progress: sending the files, then watching the ingestion run they start. */
@Injectable()
export class UploadDialogBloc extends Bloc<UploadEvent, UploadState> {
  private readonly workflowsRepo = inject(WorkflowsRepository);
  private readonly runsRepo = inject(RunsRepository);
  private readonly cache = inject(RequestCache);

  /** An ingestion that ended well, once. */
  readonly finished = new Subject<{ workflowId: string; runId: string }>();

  readonly validation = computed(() => check(this.state()));
  readonly canSubmit = computed(() => submittable(this.state()));
  readonly workspaceLink = computed(() => {
    const id = this.state().workflowId;
    const ws = resolveWorkspaces(this.state().workflows).find((w) =>
      w.workflows.some((x) => x.dto.id === id),
    );
    return ws ? ['/w', ws.slug] : ['/workspaces'];
  });

  private sending: Subscription | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** The last accepted submit that was sent. */
  private sent = 0;

  constructor() {
    super({ workflows: [], status: null, workflowId: '', attempt: 0, ...IDLE });
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  protected reduce(state: UploadState, event: UploadEvent): UploadState {
    switch (event.type) {
      case 'inputsChanged':
        return { ...state, workflows: event.workflows, status: event.status };
      case 'opened': {
        const target = event.workflow;
        const workflowId =
          target && state.workflows.some((w) => w.id === target)
            ? target
            : (state.workflows[0]?.id ?? '');
        return { ...state, ...IDLE, workflowId };
      }
      case 'closed':
        return state;
      case 'workflowPicked':
        return { ...state, workflowId: event.workflowId };
      case 'terminalTyped':
        return { ...state, terminal: event.terminal };
      case 'dragEntered':
        return busy(state) ? state : { ...state, dragOver: true };
      case 'dragLeft':
        return { ...state, dragOver: false };
      case 'filesAdded':
        return busy(state)
          ? { ...state, dragOver: false }
          : {
              ...state,
              dragOver: false,
              uploadError: event.files.length ? null : state.uploadError,
              files: [...state.files, ...event.files],
            };
      case 'fileRemoved':
        return { ...state, files: state.files.filter((_, i) => i !== event.index) };
      case 'submitted':
        if (!submittable(state)) return state;
        return {
          ...state,
          attempt: state.attempt + 1,
          uploading: true,
          uploadPct: 0,
          uploadError: null,
          runState: null,
        };
      case 'progressed':
        return { ...state, uploadPct: event.pct };
      case 'uploaded':
        return {
          ...state,
          uploading: false,
          uploadPct: 100,
          runId: event.runId,
          tracking: true,
          runState: { done: false, ok: true, text: 'Extracting and parsing…' },
        };
      case 'uploadFailed':
        return { ...state, uploading: false, uploadError: event.message };
      case 'runChecked':
        // A late answer for a run the dialog no longer shows changes nothing.
        return event.runId === state.runId
          ? { ...state, runState: event.state, tracking: !event.state.done }
          : state;
    }
  }

  protected override handle(event: UploadEvent, state: UploadState): void {
    if (event.type === 'opened' || event.type === 'closed') this.stop();
    else if (event.type === 'submitted' && state.attempt !== this.sent) this.send(state);
    else if (event.type === 'uploaded') this.track(event.workflowId, event.runId);
  }

  private send(state: UploadState): void {
    this.sent = state.attempt;
    const workflowId = state.workflowId;
    const terminal = state.terminal.trim() || undefined;
    this.sending = this.workflowsRepo
      .uploadWorkflowFiles(workflowId, state.files, terminal)
      .subscribe({
        next: (ev) => {
          if (ev.type === HttpEventType.UploadProgress) {
            const pct = ev.total ? Math.min(100, Math.round((ev.loaded / ev.total) * 100)) : 50;
            this.add({ type: 'progressed', pct });
          } else if (ev.type === HttpEventType.Response && ev.body) {
            this.add({ type: 'uploaded', workflowId, runId: ev.body.runId });
          }
        },
        error: (err) => {
          const detail =
            err?.error?.detail ?? err?.error?.title ?? err?.message ?? 'Upload failed.';
          this.add({ type: 'uploadFailed', message: String(detail) });
        },
      });
  }

  private track(workflowId: string, runId: string): void {
    const poll = async () => {
      let state;
      try {
        state = runFinishedLabel(await this.runsRepo.run(runId));
      } catch {
        // Keep polling: it may pass, and the user can close the dialog.
        return;
      }
      // Stopped, or another upload took over, while this answer was on its way.
      if (this.timer !== mine) return;
      this.add({ type: 'runChecked', runId, state });
      if (!state.done) return;
      this.stopPoll();
      if (state.ok) {
        this.cache.invalidate();
        this.finished.next({ workflowId, runId });
      }
    };
    const mine = setInterval(() => void poll(), POLL_MS);
    this.timer = mine;
    void poll();
  }

  private stopPoll(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private stop(): void {
    this.sending?.unsubscribe();
    this.sending = null;
    this.stopPoll();
  }
}
