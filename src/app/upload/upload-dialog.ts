// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  OnChanges,
  viewChild,
} from '@angular/core';
import { outputFromObservable } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import type { PortalUploadStatus, Workflow } from '../data/models/workflows';
import { UploadDialogBloc } from './upload-dialog.bloc';
import { formatBytes } from './upload-model';
import { cap, WORDS } from '../core/words';

/**
 * Modal streaming uploader for arbitrary files or archives (.zip, .cab, .xlsx, .csv, logs).
 * Streams multipart uploads to fbmcp-c and tracks the resulting background ingestion run.
 */
@Component({
  selector: 'app-upload-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [UploadDialogBloc],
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
            into a {{ words.workflow }}.
          </p>
        </div>
        <button class="btn ghost icon" type="button" aria-label="Close dialog" (click)="close()">
          ✕
        </button>
      </div>

      <div class="dlg-body">
        <label class="field">
          <span class="label">{{ cap(words.workflow) }}</span>
          <select
            class="input"
            [attr.aria-label]="cap(words.workflow)"
            autofocus
            [disabled]="uploading() || tracking()"
            [value]="workflowId()"
            (change)="pickWorkflow($any($event.target).value)"
          >
            @for (w of fileWorkflows(); track w.id) {
              <option [value]="w.id">
                {{ w.id }}{{ w.description ? ' — ' + w.description : '' }}
              </option>
            }
          </select>
        </label>

        <label class="field">
          <span class="label">
            Source / Terminal override
            <span class="faint">(optional)</span>
          </span>
          <input
            type="text"
            class="input mono"
            placeholder="e.g. NYC-Branch-01"
            [disabled]="uploading() || tracking()"
            [value]="terminal()"
            (input)="typeTerminal($any($event.target).value)"
          />
        </label>

        <div
          class="dropzone"
          [class.active]="dragOver()"
          [class.disabled]="uploading() || tracking()"
          (dragover)="onDragOver($event)"
          (dragleave)="onDragLeave()"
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
              Up to {{ st.maxFiles }} files · {{ fmtBytes(Number(st.maxUploadBytes)) }} max per
              batch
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
              <p class="faint mono status-id">{{ cap(words.run) }} {{ rid }}</p>
            }
            @if (rs.done && rs.ok) {
              <div class="status-actions">
                <a class="btn primary small" [routerLink]="workspaceLink()" (click)="close()">
                  Open dashboard ›
                </a>
                <a class="btn small" routerLink="/settings/runs" (click)="close()"
                  >See {{ words.runs }}</a
                >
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
          <button type="button" class="btn primary" [disabled]="!canSubmit()" (click)="submit()">
            {{ uploading() ? 'Uploading…' : tracking() ? 'Reading…' : 'Upload' }}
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
      font-size: var(--fs-lg);
      font-weight: var(--fw-strong);
    }
    .dlg-head .sub {
      margin: 4px 0 0;
      font-size: var(--fs-sm);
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
      font-size: var(--fs-xs);
      font-weight: var(--fw-medium);
      color: var(--fg-2);
    }
    .dropzone {
      position: relative;
      border: 1.5px dashed var(--line-strong);
      border-radius: var(--r-md);
      padding: 20px 16px;
      text-align: center;
      background: var(--bg);
      transition:
        border-color var(--t-fast) var(--ease),
        background var(--t-fast) var(--ease);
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
      font-size: var(--fs-sm);
      font-weight: var(--fw-medium);
    }
    .drop-sub {
      margin: 0 0 12px;
      font-size: var(--fs-xs);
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
      font-size: var(--fs-xs);
      font-weight: var(--fw-medium);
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
      font-size: var(--fs-xs);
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
      font-size: var(--fs-xs);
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
      font-size: var(--fs-sm);
    }
    .bar-track {
      height: 6px;
      border-radius: var(--r-pill);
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
      font-size: var(--fs-sm);
      font-weight: var(--fw-medium);
    }
    .status-id {
      margin: 4px 0 0;
      font-size: var(--fs-xs);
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
export class UploadDialog implements OnChanges {
  protected readonly words = inject(WORDS);
  protected readonly cap = cap;
  private readonly bloc = inject(UploadDialogBloc);
  private readonly dlg = viewChild<ElementRef<HTMLDialogElement>>('dlg');

  readonly workflows = input<readonly Workflow[]>([]);
  /** A workflow that reads an API or a database takes no files. */
  protected readonly fileWorkflows = computed(() => this.workflows().filter((w) => !w.source));
  readonly initialWorkflow = input<string | undefined>(undefined);
  readonly status = input<PortalUploadStatus | null>(null);
  readonly completed = outputFromObservable(this.bloc.finished);

  protected readonly Number = Number;
  protected readonly fmtBytes = formatBytes;

  protected readonly workflowId = computed(() => this.bloc.state().workflowId);
  protected readonly terminal = computed(() => this.bloc.state().terminal);
  protected readonly files = computed(() => this.bloc.state().files);
  protected readonly dragOver = computed(() => this.bloc.state().dragOver);
  protected readonly uploading = computed(() => this.bloc.state().uploading);
  protected readonly tracking = computed(() => this.bloc.state().tracking);
  protected readonly uploadPct = computed(() => this.bloc.state().uploadPct);
  protected readonly uploadError = computed(() => this.bloc.state().uploadError);
  protected readonly runId = computed(() => this.bloc.state().runId);
  protected readonly runState = computed(() => this.bloc.state().runState);
  protected readonly validation = this.bloc.validation;
  protected readonly canSubmit = this.bloc.canSubmit;
  protected readonly workspaceLink = this.bloc.workspaceLink;

  private pressedOutside = false;

  ngOnChanges(): void {
    this.bloc.add({
      type: 'inputsChanged',
      workflows: this.fileWorkflows(),
      status: this.status(),
    });
  }

  open(preferredWorkflow?: string): void {
    this.bloc.add({ type: 'opened', workflow: preferredWorkflow ?? this.initialWorkflow() });
    this.dlg()?.nativeElement.showModal();
  }

  close(): void {
    this.dlg()?.nativeElement.close();
  }

  protected onDialogClose(): void {
    const el = this.dlg()?.nativeElement;
    if (el) el.returnValue = '';
    this.bloc.add({ type: 'closed' });
  }

  protected pickWorkflow(workflowId: string): void {
    this.bloc.add({ type: 'workflowPicked', workflowId });
  }

  protected typeTerminal(terminal: string): void {
    this.bloc.add({ type: 'terminalTyped', terminal });
  }

  protected onDragLeave(): void {
    this.bloc.add({ type: 'dragLeft' });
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
    this.bloc.add({ type: 'dragEntered' });
  }

  protected onDrop(e: DragEvent): void {
    e.preventDefault();
    this.bloc.add({ type: 'filesAdded', files: Array.from(e.dataTransfer?.files ?? []) });
  }

  protected onFilesPicked(e: Event): void {
    const inputEl = e.target as HTMLInputElement;
    this.bloc.add({ type: 'filesAdded', files: Array.from(inputEl.files ?? []) });
    inputEl.value = '';
  }

  protected removeFile(index: number): void {
    this.bloc.add({ type: 'fileRemoved', index });
  }

  protected submit(): void {
    this.bloc.add({ type: 'submitted' });
  }
}
