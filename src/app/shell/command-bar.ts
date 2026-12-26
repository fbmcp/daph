// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';
import { AssistService } from '../ai/assist';
import { CommandBarBloc } from './command-bar.bloc';

const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** The top bar's search button: opens the command bar. */
@Component({
  selector: 'app-command-trigger',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="trigger" (click)="bloc.add({ type: 'opened' })">
      <svg
        viewBox="0 0 24 24"
        width="15"
        height="15"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        aria-hidden="true"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <span class="label">{{ ai() ? 'Search or ask' : 'Search' }}</span>
      <kbd>{{ mac ? '⌘' : 'Ctrl' }} K</kbd>
    </button>
  `,
  styles: `
    :host {
      display: contents;
    }
    .trigger {
      display: inline-flex;
      align-items: center;
      gap: var(--sp-2);
      width: min(100%, 360px);
      height: 36px;
      padding: 0 var(--sp-2) 0 var(--sp-3);
      border: 1px solid var(--line);
      border-radius: var(--r-pill);
      background: var(--surface);
      color: var(--fg-3);
      cursor: pointer;
      transition: border-color var(--t-fast) var(--ease);
    }
    .trigger:hover {
      border-color: var(--line-strong);
      color: var(--fg-2);
    }
    .label {
      flex: 1;
      text-align: left;
    }
    kbd {
      padding: 1px 6px;
      border: 1px solid var(--line);
      border-radius: 6px;
      font-family: var(--ub-mono);
      font-size: var(--fs-2xs);
      color: var(--fg-3);
      background: var(--bg);
    }
    @media (max-width: 640px) {
      .trigger {
        width: 36px;
        padding: 0;
        justify-content: center;
      }
      .label,
      kbd {
        display: none;
      }
    }
  `,
})
export class CommandTrigger {
  protected readonly bloc = inject(CommandBarBloc);
  private readonly assist = inject(AssistService);
  protected readonly ai = computed(() => this.assist.available());
  protected readonly mac = isMac;
}

/**
 * The command bar's dialog, opened by its button or with Cmd-K / Ctrl-K. It sits at the app's root, outside the top
 * bar, because the bar's blur makes the bar the box that fixed elements are placed in.
 */
@Component({
  selector: 'app-command-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown)': 'shortcut($event)',
  },
  template: `
    @if (bloc.open()) {
      <div class="scrim fade-in" (click)="bloc.add({ type: 'closed' })"></div>
      <div class="dialog fade-in" role="dialog" aria-modal="true" aria-label="Command bar">
        <div class="field">
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            #box
            type="text"
            role="combobox"
            aria-controls="command-list"
            aria-expanded="true"
            [attr.aria-activedescendant]="'cmd-' + bloc.active()"
            [placeholder]="placeholder()"
            [value]="bloc.query()"
            (input)="bloc.add({ type: 'typed', query: box.value })"
            (keydown)="key($event)"
          />
          <kbd>Esc</kbd>
        </div>
        <ul id="command-list" class="list" role="listbox">
          @for (c of bloc.commands(); track c.id; let i = $index) {
            @if (i === 0 || bloc.commands()[i - 1]!.group !== c.group) {
              <li class="group eyebrow" role="presentation">{{ c.group }}</li>
            }
            <li
              [id]="'cmd-' + i"
              role="option"
              class="item"
              [class.on]="i === bloc.active()"
              [class.ask]="!c.link"
              [attr.aria-selected]="i === bloc.active()"
              (mousemove)="bloc.add({ type: 'hovered', index: i })"
              (click)="bloc.add({ type: 'picked', index: i })"
            >
              <span class="name">{{ c.link ? c.label : '“' + c.label + '”' }}</span>
              <span class="hint">{{ c.hint }}</span>
              @if (i === bloc.active()) {
                <span class="enter" aria-hidden="true">↵</span>
              }
            </li>
          } @empty {
            <li class="none muted">
              {{ bloc.searching() ? 'Searching…' : 'Nothing matches “' + bloc.query() + '”.' }}
            </li>
          }
          @if (bloc.searchFailed()) {
            <li class="none muted">Your houses, guests and tenants could not be searched.</li>
          }
        </ul>
      </div>
    }
  `,
  styles: `
    :host {
      display: contents;
    }
    kbd {
      padding: 1px 6px;
      border: 1px solid var(--line);
      border-radius: 6px;
      font-family: var(--ub-mono);
      font-size: var(--fs-2xs);
      color: var(--fg-3);
      background: var(--bg);
    }
    .scrim {
      position: fixed;
      inset: 0;
      z-index: 50;
      background: rgb(0 0 0 / 0.28);
      backdrop-filter: blur(2px);
    }
    .dialog {
      position: fixed;
      z-index: 51;
      top: 12vh;
      left: 50%;
      transform: translateX(-50%);
      width: min(640px, calc(100vw - 32px));
      max-height: 70vh;
      display: flex;
      flex-direction: column;
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--surface);
      box-shadow: var(--shadow-pop);
      overflow: hidden;
    }
    .field {
      display: flex;
      align-items: center;
      gap: var(--sp-3);
      padding: 0 var(--sp-4) 0 var(--sp-5);
      border-bottom: 1px solid var(--line);
      color: var(--fg-3);
    }
    .field input {
      flex: 1;
      height: 60px;
      border: 0;
      outline: none;
      background: none;
      font-size: var(--fs-lg);
      color: var(--fg);
    }
    .list {
      list-style: none;
      margin: 0;
      padding: var(--sp-2);
      overflow-y: auto;
    }
    .group {
      padding: var(--sp-3) var(--sp-3) var(--sp-1);
    }
    .item {
      display: flex;
      align-items: center;
      gap: var(--sp-3);
      padding: 10px var(--sp-3);
      border-radius: var(--r-md);
      cursor: pointer;
    }
    .item.on {
      background: var(--hover);
    }
    .name {
      font-weight: var(--fw-medium);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .item.ask .name {
      font-weight: var(--fw-regular);
    }
    .hint {
      margin-left: auto;
      flex: none;
      font-size: var(--fs-sm);
      color: var(--fg-3);
    }
    .enter {
      flex: none;
      color: var(--fg-3);
    }
    .none {
      padding: var(--sp-5) var(--sp-3);
    }
  `,
})
export class CommandBar {
  protected readonly bloc = inject(CommandBarBloc);
  private readonly assist = inject(AssistService);
  protected readonly placeholder = computed(() => {
    const where = this.bloc.ownHouses
      ? 'Find a house, a guest or a tenant'
      : 'Go to a workspace or page';
    return this.ai() ? `${where}, or ask a question…` : `${where}…`;
  });
  protected readonly ai = computed(() => this.assist.available());
  private readonly box = viewChild<ElementRef<HTMLInputElement>>('box');

  constructor() {
    // Focus the box each time the bar opens.
    afterRenderEffect(() => {
      if (this.bloc.open()) this.box()?.nativeElement.focus();
    });
  }

  protected shortcut(e: KeyboardEvent): void {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      this.bloc.add({ type: 'toggled' });
    } else if (e.key === 'Escape' && this.bloc.open()) {
      this.bloc.add({ type: 'closed' });
    }
  }

  protected key(e: KeyboardEvent): void {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      this.bloc.add({ type: 'moved', by: e.key === 'ArrowDown' ? 1 : -1 });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      this.bloc.add({ type: 'picked' });
    }
  }
}
