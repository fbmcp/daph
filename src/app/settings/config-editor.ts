// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { json } from '@codemirror/lang-json';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { SegPill } from '../ui/seg-pill';
import { ConfigForm } from './config-form';
import { Schema } from './config-schema';

/**
 * A workflow config as a form or as JSON: both edit the same text, so a change in one shows in the other.
 * Used by the workflow editor (Settings) and the sandbox. The page owns the text and what saving means.
 */
@Component({
  selector: 'app-config-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ConfigForm, SegPill],
  template: `
    <div class="panel-head">
      <div class="seg" appSegPill role="group" aria-label="Editor">
        <button [class.on]="mode() === 'form'" (click)="setMode('form')">Form</button>
        <button [class.on]="mode() === 'json'" (click)="setMode('json')">JSON</button>
      </div>
      <span class="status" [class.bad]="parseError()">{{ parseError() ?? status() }}</span>
    </div>
    <ng-content />
    @if (mode() === 'form') {
      @if (parseError()) {
        <p class="muted pad">Fix the JSON first, then the form can show it.</p>
      } @else if (schema(); as sc) {
        <app-config-form [schema]="sc" [value]="config()" (valueChange)="fromForm($event)" />
      } @else if (ready()) {
        <div style="padding: 16px"><div class="skeleton" style="height: 240px"></div></div>
      }
    }
    <div class="editor" #editor [hidden]="mode() !== 'json'" [style.--cm-height]="height()"></div>
  `,
  styles: `
    :host {
      display: block;
    }
    .status {
      font-size: 12px;
      color: var(--fg-3);
    }
    .status.bad {
      color: var(--danger);
    }
    .pad {
      padding: 16px;
    }
    .editor :is(.cm-editor) {
      height: var(--cm-height, 560px);
      font-size: 12.5px;
    }
  `,
})
export class ConfigEditor {
  /** The config text. Set from outside to load a config; edits write back. */
  readonly text = model('');
  /** False while the page has no config yet: the form shows a placeholder instead of an empty form. */
  readonly ready = input(true);
  /** What the status line says while the text parses, such as "Saved" or "Edited". */
  readonly status = input('');
  /** The JSON editor's height, as CSS. */
  readonly height = input('560px');
  /** Ctrl/Cmd+S in the JSON editor. */
  readonly save = output<void>();

  private readonly editorEl = viewChild.required<ElementRef<HTMLDivElement>>('editor');
  private view?: EditorView;

  protected readonly mode = signal<'form' | 'json'>('form');
  /** fbmcp-w's workflow schema, loaded when the editor first shows (it is 35 KB). */
  protected readonly schema = signal<Schema | null>(null);
  readonly parseError = computed(() => configParseError(this.text()));
  /** The text as an object, for the form; empty while the text does not parse. */
  protected readonly config = computed(() =>
    this.parseError() ? {} : JSON.parse(this.text() || '{}'),
  );

  constructor() {
    void import('./workflow.schema.json').then((m) =>
      this.schema.set(m.default as unknown as Schema),
    );
    afterNextRender(() => {
      this.view = new EditorView({
        parent: this.editorEl().nativeElement,
        state: EditorState.create({ doc: this.text(), extensions: this.extensions() }),
      });
    });
    // A text set from outside (a loaded revision, a discard) goes into the editor, so undo keeps working.
    effect(() => {
      const next = this.text();
      if (this.view && this.view.state.doc.toString() !== next) {
        this.view.dispatch({ changes: { from: 0, to: this.view.state.doc.length, insert: next } });
      }
    });
    inject(DestroyRef).onDestroy(() => this.view?.destroy());
  }

  private extensions() {
    return [
      basicSetup,
      json(),
      keymap.of([{ key: 'Mod-s', preventDefault: true, run: () => (this.save.emit(), true) }]),
      EditorView.updateListener.of((u) => {
        if (u.docChanged) this.text.set(u.state.doc.toString());
      }),
      // Colors from the portal's tokens, so the editor follows light and dark.
      EditorView.theme({
        '&': { backgroundColor: 'var(--surface)', color: 'var(--fg)' },
        '.cm-content': { fontFamily: 'var(--ub-mono)', caretColor: 'var(--fg)' },
        '.cm-gutters': { backgroundColor: 'var(--surface)', color: 'var(--fg-3)', border: 'none' },
        '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'var(--hover)' },
        '&.cm-focused': { outline: 'none' },
        '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': {
          backgroundColor: 'color-mix(in srgb, var(--focus) 22%, transparent) !important',
        },
        '.cm-cursor': { borderLeftColor: 'var(--fg)' },
      }),
    ];
  }

  protected setMode(mode: 'form' | 'json'): void {
    this.mode.set(mode);
    // The JSON editor measured itself while hidden.
    if (mode === 'json') queueMicrotask(() => this.view?.requestMeasure());
  }

  /** A change in the form: the config as text, through the editor so the JSON tab and undo stay in step. */
  protected fromForm(config: unknown): void {
    const next = JSON.stringify(config, null, 2);
    if (this.view) {
      this.view.dispatch({ changes: { from: 0, to: this.view.state.doc.length, insert: next } });
    } else this.text.set(next);
  }
}

/** Why a config text is not a JSON object, or null when it is one. Empty text counts as `{}`. */
export function configParseError(text: string): string | null {
  try {
    const v = JSON.parse(text || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? null : 'Must be a JSON object';
  } catch (e) {
    return (e as Error).message.replace(/^JSON\.parse: /, '');
  }
}
