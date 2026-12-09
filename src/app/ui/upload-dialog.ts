// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpEventType } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import type { PortalUploadStatusDto, RunDto, WorkflowDto } from '../api/generated/models';
import { DataService } from '../core/data';
import { resolveWorkspaces } from '../workspaces/shared/workspace-resolver';

const POLL_MS = 1500;

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function validateUploadSelection(
  files: readonly { name: string; size: number }[],
  maxFiles: number,
  maxBytes: number,
): { error: string | null; totalBytes: number } {
  let totalBytes = 0;
  for (const f of files) totalBytes += f.size;
  if (!files.length) return { error: null, totalBytes: 0 };
  if (maxFiles > 0 && files.length > maxFiles) {
    return {
      error: `Selected ${files.length} files, which exceeds the limit of ${maxFiles} files per batch.`,
      totalBytes,
    };
  }
  if (maxBytes > 0 && totalBytes > maxBytes) {
    return {
      error: `Total size ${formatBytes(totalBytes)} exceeds the ${formatBytes(maxBytes)} upload limit.`,
      totalBytes,
    };
  }
  return { error: null, totalBytes };
}

export function runFinishedLabel(run: Pick<RunDto, 'status' | 'rowCount'>): {
  done: boolean;
  ok: boolean;
  text: string;
} {
  const status = run.status.toLowerCase();
  if (status === 'running') {
    const n = Number(run.rowCount ?? 0);
    return {
      done: false,
      ok: true,
      text: n > 0 ? `Processing… ${n.toLocaleString()} rows ingested` : 'Extracting and parsing…',
    };
  }
  const rows = Number(run.rowCount ?? 0);
  const ok = status === 'succeeded' || status === 'completed';
  return {
    done: true,
    ok,
    text: ok
      ? `Complete — ${rows.toLocaleString()} rows ready to explore.`
      : `Run finished with status "${run.status}".`,
  };
}

/**
 * Modal streaming uploader for arbitrary files or archives (.zip, .cab, .xlsx, .csv, logs).
 * Streams multipart uploads to fbmcp-c and tracks the resulting background ingestion run.
 */
@Component({
  selector: 'app-upload-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <dialog
      #dlg
      aria-labelledby="upload-dlg-title"
      closedby="any"
      (pointerdown)="onBackdropPointerDown($event)"
      (pointerup)="onBackdropPointerUp($event)"
      (close)="onDialogClose()"
    >
      <div class="dlg-head">
        <div>
          <h1 id="upload-dlg-title">Upload data</h1>
          <p class="muted sub">
            Stream archives (.zip, .cab, nested), spreadsheets (.xlsx, .csv), or raw logs directly
            into a workflow.
          </p>
        </div>
        <button class="btn ghost icon" type="button" aria-label="Close dialog" (click)="close()">
          ✕
        </button>
      </div>

      <div class="dlg-body">
        <label class="field">
          <span class="label">Workflow</span>
          <select
            class="input"
            aria-label="Target workflow"
            autofocus
            [disabled]="uploading() || tracking()"
            [value]="workflowId()"
            (change)="workflowId.set($any($event.target).value)"
          >
            @for (w of workflows(); track w.id) {
              <option [value]="w.id">
                {{ w.id }}{{ w.description ? ' — ' + w.description : '' }}
              </option>
            }
          </select>
        </label>

        <label class="field">
          <span class="label">
            Source / Terminal override
            <span class="faint">(optional — leaves workflow extractor rules active when blank)</span>
          </span>
          <input
            type="text"
            class="input mono"
            placeholder="e.g. NYC-Branch-01"
            [disabled]="uploading() || tracking()"
            [value]="terminal()"
            (input)="terminal.set($any($event.target).value)"
          />
        </label>

        <div
          class="dropzone"
          [class.active]="dragOver()"
          [class.disabled]="uploading() || tracking()"
          (dragover)="onDragOver($event)"
          (dragleave)="dragOver.set(false)"
          (drop)="onDrop($event)"
        >
          <input
            #fileInput
            type="file"
            multiple
            class="file-hidden"
            aria-label="Select files or archives"
            [disabled]="uploading() || tracking()"
            (change)="onFilesPicked($event)"
          />
          <p class="drop-title">Drop any files or archives here</p>
          <p class="muted drop-sub">
            @if (status(); as st) {
              Up to {{ st.maxFiles }} files · {{ fmtBytes(Number(st.maxUploadBytes)) }} max per batch
            } @else {
              Supports archives, workbooks, delimited tables, JSONL, and plain logs
            }
          </p>
          <button
            type="button"
            class="btn small"
            [disabled]="uploading() || tracking()"
            (click)="fileInput.click()"
          >
            Choose files
          </button>
        </div>

        @if (files().length) {
          <div class="file-list" aria-label="Selected files">
            <div class="file-summary">
              <span>{{ files().length }} file{{ files().length === 1 ? '' : 's' }} selected</span>
              <span class="mono">{{ fmtBytes(validation().totalBytes) }}</span>
            </div>
            <ul>
              @for (f of files(); track f.name + ':' + f.size; let idx = $index) {
                <li>
                  <span class="mono fname" [title]="f.name">{{ f.name }}</span>
                  <span class="fmeta">
                    <span class="mono muted">{{ fmtBytes(f.size) }}</span>
                    @if (!uploading() && !tracking()) {
                      <button
                        type="button"
                        class="remove"
                        aria-label="Remove file"
                        (click)="removeFile(idx)"
                      >
                        ✕
                      </button>
                    }
                  </span>
                </li>
              }
            </ul>
          </div>
        }

        @if (validation().error; as err) {
          <div class="error-box">{{ err }}</div>
        }

        @if (uploadError(); as err) {
          <div class="error-box">{{ err }}</div>
        }

        @if (uploading()) {
          <div class="progress-block" aria-live="polite">
            <div class="progress-row">
              <span>Streaming upload…</span>
              <span class="mono">{{ uploadPct() }}%</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill" [style.width.%]="uploadPct()"></div>
            </div>
          </div>
        }

        @if (runState(); as rs) {
          <div class="status-box" [attr.data-ok]="rs.done ? rs.ok : null" aria-live="polite">
            <p class="status-text">{{ rs.text }}</p>
            @if (runId(); as rid) {
              <p class="faint mono status-id">Run {{ rid }}</p>
            }
            @if (rs.done && rs.ok) {
              <div class="status-actions">
                <a
                  class="btn primary small"
                  [routerLink]="workspaceLink()"
                  (click)="close()"
                >
                  Open dashboard ›
                </a>
                <a class="btn small" routerLink="/settings/runs" (click)="close()">View runs</a>
              </div>
            }
          </div>
        }
      </div>

      <div class="dlg-foot">
        <button type="button" class="btn" (click)="close()">
          {{ runState()?.done ? 'Done' : 'Cancel' }}
        </button>
        @if (!runState()?.done) {
          <button
            type="button"
            class="btn primary"
            [disabled]="!canSubmit()"
            (click)="submit()"
          >
            {{ uploading() ? 'Uploading…' : tracking() ? 'Ingesting…' : 'Upload & ingest' }}
          </button>
        }
      </div>
    </dialog>
  `,
  styles: `
    dialog {
      border: 1px solid var(--line-strong);
      border-radius: var(--r-lg);
      background: var(--surface);
      color: var(--fg);
      box-shadow: var(--shadow-pop);
      width: min(560px, calc(100vw - 32px));
      max-height: min(86vh, 720px);
      padding: 0;
      margin: auto;
      font-family: var(--ub-font);
    }
    dialog[open] {
      display: flex;
      flex-direction: column;
    }
    dialog:modal {
      overscroll-behavior: contain;
    }
    dialog::backdrop {
      background: rgb(0 0 0 / 0.45);
      overflow: hidden;
      overscroll-behavior: contain;
    }
    .dlg-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      padding: 18px 20px 14px;
      border-bottom: 1px solid var(--line);
    }
    .dlg-head h1 {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
    }
    .dlg-head .sub {
      margin: 4px 0 0;
      font-size: 12.5px;
      line-height: 1.4;
    }
    .dlg-body {
      padding: 16px 20px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .label {
      font-size: 12px;
      font-weight: 500;
      color: var(--fg-2);
    }
    .dropzone {
      position: relative;
      border: 1.5px dashed var(--line-strong);
      border-radius: var(--r-md);
      padding: 20px 16px;
      text-align: center;
      background: var(--bg);
      transition: border-color var(--t-fast) var(--ease), background var(--t-fast) var(--ease);
    }
    .dropzone.active {
      border-color: var(--fg);
      background: var(--hover);
    }
    .dropzone.disabled {
      opacity: 0.6;
      pointer-events: none;
    }
    .file-hidden {
      position: absolute;
      width: 1px;
      height: 1px;
      opacity: 0;
      pointer-events: none;
    }
    .drop-title {
      margin: 0 0 4px;
      font-size: 13.5px;
      font-weight: 500;
    }
    .drop-sub {
      margin: 0 0 12px;
      font-size: 12px;
    }
    .file-list {
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      overflow: hidden;
    }
    .file-summary {
      display: flex;
      justify-content: space-between;
      padding: 8px 12px;
      font-size: 12px;
      font-weight: 500;
      background: var(--bg);
      border-bottom: 1px solid var(--line);
    }
    .file-list ul {
      list-style: none;
      margin: 0;
      padding: 0;
      max-height: 150px;
      overflow-y: auto;
    }
    .file-list li {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      padding: 7px 12px;
      font-size: 12px;
      border-bottom: 1px solid var(--line);
    }
    .file-list li:last-child {
      border-bottom: 0;
    }
    .fname {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
    }
    .fmeta {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    .remove {
      border: 0;
      background: transparent;
      color: var(--fg-3);
      cursor: pointer;
      padding: 2px 4px;
      font-size: 12px;
    }
    .remove:hover {
      color: var(--fg);
    }
    .progress-block {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .progress-row {
      display: flex;
      justify-content: space-between;
      font-size: 12.5px;
    }
    .bar-track {
      height: 6px;
      border-radius: 999px;
      background: var(--line);
      overflow: hidden;
    }
    .bar-fill {
      height: 100%;
      background: var(--fg);
      transition: width 120ms linear;
    }
    .status-box {
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      padding: 12px 14px;
      background: var(--bg);
    }
    .status-box[data-ok='true'] {
      border-color: var(--ok);
    }
    .status-box[data-ok='false'] {
      border-color: var(--danger);
    }
    .status-text {
      margin: 0;
      font-size: 13px;
      font-weight: 500;
    }
    .status-id {
      margin: 4px 0 0;
      font-size: 11.5px;
    }
    .status-actions {
      display: flex;
      gap: 8px;
      margin-top: 10px;
    }
    .dlg-foot {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      padding: 14px 20px 18px;
      border-top: 1px solid var(--line);
    }
  `,
})
export class UploadDialog {
  private readonly data = inject(DataService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dlg = viewChild<ElementRef<HTMLDialogElement>>('dlg');

  readonly workflows = input<readonly WorkflowDto[]>([]);
  readonly initialWorkflow = input<string | undefined>(undefined);
  readonly status = input<PortalUploadStatusDto | null>(null);
  readonly completed = output<{ workflowId: string; runId: string }>();

  protected readonly Number = Number;
  protected readonly fmtBytes = formatBytes;

  protected readonly workflowId = signal('');
  protected readonly terminal = signal('');
  protected readonly files = signal<File[]>([]);
  protected readonly dragOver = signal(false);
  protected readonly uploading = signal(false);
  protected readonly tracking = signal(false);
  protected readonly uploadPct = signal(0);
  protected readonly uploadError = signal<string | null>(null);
  protected readonly runId = signal<string | null>(null);
  protected readonly runState = signal<{ done: boolean; ok: boolean; text: string } | null>(null);

  protected readonly validation = computed(() =>
    validateUploadSelection(
      this.files(),
      Number(this.status()?.maxFiles ?? 32),
      Number(this.status()?.maxUploadBytes ?? 536_870_912),
    ),
  );

  protected readonly canSubmit = computed(
    () =>
      !this.uploading() &&
      !this.tracking() &&
      this.files().length > 0 &&
      !!this.workflowId() &&
      !this.validation().error,
  );

  protected readonly workspaceLink = computed(() => {
    const id = this.workflowId();
    const ws = resolveWorkspaces(this.workflows()).find((w) =>
      w.workflows.some((x) => x.dto.id === id),
    );
    return ws ? ['/w', ws.slug] : ['/workspaces'];
  });

  private activeSub: Subscription | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private pressedOutside = false;

  constructor() {
    this.destroyRef.onDestroy(() => this.stopAsync());
  }

  open(preferredWorkflow?: string): void {
    const list = this.workflows();
    const target = preferredWorkflow ?? this.initialWorkflow();
    const fallback = target && list.some((w) => w.id === target) ? target : list[0]?.id ?? '';
    this.workflowId.set(fallback);
    this.terminal.set('');
    this.files.set([]);
    this.uploadPct.set(0);
    this.uploadError.set(null);
    this.runId.set(null);
    this.runState.set(null);
    this.uploading.set(false);
    this.tracking.set(false);
    this.stopAsync();
    this.dlg()?.nativeElement.showModal();
  }

  close(): void {
    this.dlg()?.nativeElement.close();
  }

  protected onDialogClose(): void {
    const el = this.dlg()?.nativeElement;
    if (el) el.returnValue = '';
    this.stopAsync();
  }

  protected onBackdropPointerDown(e: PointerEvent): void {
    const el = this.dlg()?.nativeElement;
    if (!el || 'closedBy' in HTMLDialogElement.prototype) return;
    this.pressedOutside = this.outsideRect(e, el);
  }

  protected onBackdropPointerUp(e: PointerEvent): void {
    const el = this.dlg()?.nativeElement;
    if (!el || 'closedBy' in HTMLDialogElement.prototype) return;
    if (this.pressedOutside && this.outsideRect(e, el)) this.close();
    this.pressedOutside = false;
  }

  private outsideRect(e: PointerEvent, el: HTMLDialogElement): boolean {
    const r = el.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  }

  protected onDragOver(e: DragEvent): void {
    e.preventDefault();
    if (!this.uploading() && !this.tracking()) this.dragOver.set(true);
  }

  protected onDrop(e: DragEvent): void {
    e.preventDefault();
    this.dragOver.set(false);
    if (this.uploading() || this.tracking()) return;
    const dropped = Array.from(e.dataTransfer?.files ?? []);
    if (dropped.length) this.appendFiles(dropped);
  }

  protected onFilesPicked(e: Event): void {
    const inputEl = e.target as HTMLInputElement;
    const picked = Array.from(inputEl.files ?? []);
    if (picked.length) this.appendFiles(picked);
    inputEl.value = '';
  }

  private appendFiles(incoming: File[]): void {
    this.uploadError.set(null);
    this.files.update((cur) => [...cur, ...incoming]);
  }

  protected removeFile(index: number): void {
    this.files.update((cur) => cur.filter((_, i) => i !== index));
  }

  protected submit(): void {
    if (!this.canSubmit()) return;
    const wf = this.workflowId();
    const list = this.files();
    const term = this.terminal().trim() || undefined;
    this.uploading.set(true);
    this.uploadPct.set(0);
    this.uploadError.set(null);
    this.runState.set(null);

    this.activeSub = this.data.uploadWorkflowFiles(wf, list, term).subscribe({
      next: (ev) => {
        if (ev.type === HttpEventType.UploadProgress) {
          const pct = ev.total ? Math.min(100, Math.round((ev.loaded / ev.total) * 100)) : 50;
          this.uploadPct.set(pct);
        } else if (ev.type === HttpEventType.Response && ev.body) {
          this.uploading.set(false);
          this.uploadPct.set(100);
          this.beginTracking(wf, ev.body.runId);
        }
      },
      error: (err) => {
        this.uploading.set(false);
        const detail =
          err?.error?.detail ?? err?.error?.title ?? err?.message ?? 'Upload failed.';
        this.uploadError.set(String(detail));
      },
    });
  }

  private beginTracking(workflowId: string, runId: string): void {
    this.runId.set(runId);
    this.tracking.set(true);
    this.runState.set({ done: false, ok: true, text: 'Extracting and parsing…' });

    const check = async () => {
      try {
        const run = await this.data.run(runId);
        const state = runFinishedLabel(run);
        this.runState.set(state);
        if (state.done) {
          this.stopPoll();
          this.tracking.set(false);
          if (state.ok) {
            this.data.invalidate();
            this.completed.emit({ workflowId, runId });
          }
        }
      } catch {
        // Keep polling if transient; user can still inspect status or cancel dialog.
      }
    };

    void check();
    this.pollTimer = setInterval(() => void check(), POLL_MS);
  }

  private stopPoll(): void {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private stopAsync(): void {
    this.activeSub?.unsubscribe();
    this.activeSub = null;
    this.stopPoll();
  }
}
