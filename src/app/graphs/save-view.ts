// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { Me } from '../core/me';
import { addView, asView, WorkflowViews } from '../core/workflow-views';
import type { PinOption } from '../dashboards/spec';

/**
 * "Save to workflow": keeps a chart as one of its workflow's views (`dataset.views`), so everyone sees it in Explore
 * (docs/features/graphs.md). Each save stores a new config revision; it needs the operator role, which fbmcp-c
 * checks; viewers do not see the button. Only charts of one workflow can be views; the button says why when it cannot save.
 */
@Component({
  selector: 'app-save-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:click)': 'outside($event)',
    '(document:keydown.escape)': 'open.set(false)',
  },
  template: `
    @if (me.canChangeWorkflows()) {
      <button
        class="btn small"
        [disabled]="!usable().length || saving()"
        [attr.aria-expanded]="open()"
        [title]="reason() ?? 'Keep this chart as a view of its workflow, for everyone'"
        (click)="toggle()"
      >
        {{ saving() ? 'Saving…' : 'Save to workflow' }}
      </button>
      @if (open()) {
        <div class="pop fade-in" role="dialog" aria-label="Save to workflow">
          <p class="title">Save as a view of {{ usable()[pick()]?.workflow }}</p>
          @if (usable().length > 1) {
            <fieldset>
              @for (o of usable(); track o.label; let i = $index) {
                <label class="choice">
                  <input
                    type="radio"
                    name="save-what"
                    [checked]="pick() === i"
                    (change)="pick.set(i)"
                  />
                  <span>{{ o.label }}</span>
                </label>
              }
            </fieldset>
          }
          <p class="faint small">
            Everyone sees views in Explore. This stores a new revision of the workflow's config.
          </p>
          <div class="row">
            <button class="btn ghost small" (click)="open.set(false)">Cancel</button>
            <button class="btn primary small" (click)="save()">Save</button>
          </div>
        </div>
      }
      @if (message(); as m) {
        <span class="msg" role="status" [class.err]="m.error">{{ m.text }}</span>
      }
    }
  `,
  styles: `
    :host {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }
    .pop {
      position: absolute;
      right: 0;
      top: calc(100% + 6px);
      z-index: 20;
      display: flex;
      flex-direction: column;
      gap: 10px;
      width: min(320px, 86vw);
      padding: 14px;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--surface);
      box-shadow: var(--shadow-pop);
      text-align: left;
    }
    .title,
    p {
      margin: 0;
    }
    .title {
      font-weight: 500;
    }
    fieldset {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin: 0;
      padding: 0;
      border: 0;
    }
    .choice {
      display: flex;
      gap: 8px;
      font-size: 13px;
      cursor: pointer;
    }
    .small {
      font-size: 12px;
    }
    .row {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
    .msg {
      font-size: 12px;
      color: var(--fg-2);
    }
    .msg.err {
      color: var(--bad, var(--fg-2));
    }
  `,
})
export class SaveView {
  /** What can be saved; each must be a tile of one workflow. */
  readonly options = input.required<readonly PinOption[]>();

  private readonly views = inject(WorkflowViews);
  /** Only operators and admins see the button: fbmcp-c refuses the save for viewers. */
  protected readonly me = inject(Me);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly open = signal(false);
  protected readonly pick = signal(0);
  protected readonly saving = signal(false);
  protected readonly message = signal<{ text: string; error: boolean } | null>(null);

  /** The options that can be views, with their workflow and view. */
  protected readonly usable = computed(() =>
    this.options().flatMap((o) => {
      const wf = o.spec.workflow;
      const view = wf ? asView(o.spec, wf) : 'This chart has no single workflow.';
      return wf && typeof view !== 'string' ? [{ label: o.label, workflow: wf, view }] : [];
    }),
  );
  /** Why nothing can be saved, or null. */
  protected readonly reason = computed(() => {
    if (this.usable().length) return null;
    const o = this.options()[0];
    if (!o) return 'Nothing to save';
    const r = o.spec.workflow ? asView(o.spec, o.spec.workflow) : null;
    return typeof r === 'string' ? r : 'A view belongs to one workflow; pick one.';
  });

  protected toggle(): void {
    this.message.set(null);
    if (this.usable().length === 1) {
      void this.save();
      return;
    }
    this.pick.set(0);
    this.open.update((o) => !o);
  }

  protected async save(): Promise<void> {
    const o = this.usable()[this.pick()];
    if (!o) return;
    this.open.set(false);
    this.saving.set(true);
    try {
      const revision = await this.views.change(o.workflow, addView(o.view));
      this.message.set({
        text: `Saved as a view of ${o.workflow} (revision ${revision}).`,
        error: false,
      });
    } catch (e) {
      this.message.set({ text: (e as Error).message, error: true });
    } finally {
      this.saving.set(false);
    }
  }

  protected outside(e: MouseEvent): void {
    if (this.open() && !this.host.nativeElement.contains(e.target as Node)) this.open.set(false);
  }
}
