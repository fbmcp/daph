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
} from '@angular/core';
import { Access } from '../core/access';
import type { PinOption } from '../dashboards/spec';
import { SaveViewBloc } from './save-view.bloc';

/**
 * "Save to workflow": keeps a chart as one of its workflow's views (`dataset.views`), so everyone sees it in Explore
 * Each save stores a new config revision; only admins may do it, which fbmcp-c
 * checks; nobody else sees the button. Only charts of one workflow can be views; the button says why when it cannot save.
 */
@Component({
  selector: 'app-save-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [SaveViewBloc],
  host: {
    '(document:click)': 'outside($event)',
    '(document:keydown.escape)': 'close()',
  },
  template: `
    @if (access.may('workflows.manage')) {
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
                    (change)="pickOption(i)"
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
            <button class="btn ghost small" (click)="close()">Cancel</button>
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
      font-weight: var(--fw-medium);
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
      font-size: var(--fs-sm);
      cursor: pointer;
    }
    .small {
      font-size: var(--fs-xs);
    }
    .row {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
    .msg {
      font-size: var(--fs-xs);
      color: var(--fg-2);
    }
    .msg.err {
      color: var(--danger);
    }
  `,
})
export class SaveView implements OnChanges {
  private readonly bloc = inject(SaveViewBloc);
  /** Only admins see the button: fbmcp-c refuses the save for everyone else. */
  protected readonly access = inject(Access);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** What can be saved; each must be a tile of one workflow. */
  readonly options = input.required<readonly PinOption[]>();

  protected readonly open = computed(() => this.bloc.state().open);
  protected readonly pick = computed(() => this.bloc.state().pick);
  protected readonly saving = computed(() => this.bloc.state().saving);
  protected readonly message = computed(() => this.bloc.state().message);
  protected readonly usable = this.bloc.usable;
  protected readonly reason = this.bloc.reason;

  ngOnChanges(): void {
    this.bloc.add({ type: 'inputsChanged', options: this.options() });
  }

  protected toggle(): void {
    this.bloc.add({ type: 'buttonPressed' });
  }

  protected close(): void {
    this.bloc.add({ type: 'closed' });
  }

  protected pickOption(index: number): void {
    this.bloc.add({ type: 'optionPicked', index });
  }

  protected save(): void {
    this.bloc.add({ type: 'savePressed' });
  }

  protected outside(e: MouseEvent): void {
    if (this.open() && !this.host.nativeElement.contains(e.target as Node)) this.close();
  }
}
