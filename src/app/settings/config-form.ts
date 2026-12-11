// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnChanges,
  output,
} from '@angular/core';
import {
  fieldKind,
  getAt,
  linesToList,
  parseJsonField,
  Path,
  resolve,
  Schema,
  setAt,
} from './config-schema';
import { ConfigNodeBloc } from './config-node.bloc';

/** One change of the form: the value at `path` (undefined: remove it). */
export interface ConfigEdit {
  path: Path;
  value: unknown;
}

/** Keys the form leaves alone: the config's schema link and the revision number are managed elsewhere. */
const HIDDEN_AT_ROOT = new Set(['$schema', 'revision']);

/**
 * One node of the workflow config as form fields, drawn from its JSON schema. Objects
 * open on demand, so the schema's recursive parts (filters inside filters) only draw what is opened. Everything
 * the schema has no better field for is a JSON text box. It reports changes by path and never changes the value
 * itself: the parent owns it.
 */
@Component({
  selector: 'app-config-node',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ConfigNodeBloc],
  template: `
    @switch (kind()) {
      @case ('object') {
        <div class="group" [class.root]="depth() === 0">
          @if (depth() > 0) {
            <button type="button" class="head" [attr.aria-expanded]="open()" (click)="toggle()">
              <span class="caret">{{ open() ? '▾' : '▸' }}</span>
              <span class="name mono">{{ label() }}</span>
              @if (node().description; as d) {
                <span class="faint hint">{{ firstSentence(d) }}</span>
              }
              @if (isSet()) {
                <span class="set">set</span>
              }
            </button>
          }
          @if (open()) {
            <div class="body">
              @for (p of children(); track p.key) {
                <app-config-node
                  [root]="root()"
                  [node]="p.node"
                  [path]="p.path"
                  [value]="p.value"
                  [name]="p.key"
                  [depth]="depth() + 1"
                  (edit)="edit.emit($event)"
                />
              }
            </div>
          }
        </div>
      }
      @case ('objects') {
        <div class="group">
          <div class="head static">
            <span class="name mono">{{ label() }}</span>
            @if (node().description; as d) {
              <span class="faint hint">{{ firstSentence(d) }}</span>
            }
            <button type="button" class="btn small" (click)="add()">Add</button>
          </div>
          <div class="body">
            @for (item of items(); track $index) {
              <div class="item">
                <app-config-node
                  [root]="root()"
                  [node]="itemNode()"
                  [path]="item.path"
                  [value]="item.value"
                  [name]="item.label"
                  [startOpen]="true"
                  [depth]="depth() + 1"
                  (edit)="edit.emit($event)"
                />
                <button
                  type="button"
                  class="btn ghost small remove"
                  [attr.aria-label]="'Remove ' + item.label"
                  (click)="edit.emit({ path: item.path, value: undefined })"
                >
                  Remove
                </button>
              </div>
            } @empty {
              <p class="faint none">None yet.</p>
            }
          </div>
        </div>
      }
      @default {
        <label class="field" [title]="node().description ?? ''">
          <span class="label mono">{{ label() }}</span>
          @switch (kind()) {
            @case ('string') {
              <input
                class="input"
                [value]="text()"
                [disabled]="locked()"
                (input)="edit.emit({ path: path(), value: $any($event.target).value || undefined })"
              />
            }
            @case ('integer') {
              <input
                class="input mono"
                type="number"
                step="1"
                [value]="text()"
                (input)="number($any($event.target).value)"
              />
            }
            @case ('number') {
              <input
                class="input mono"
                type="number"
                step="any"
                [value]="text()"
                (input)="number($any($event.target).value)"
              />
            }
            @case ('boolean') {
              <select class="input" (change)="bool($any($event.target).value)">
                <option value="" [selected]="value() === undefined || value() === null">
                  not set
                </option>
                <option value="true" [selected]="value() === true">true</option>
                <option value="false" [selected]="value() === false">false</option>
              </select>
            }
            @case ('enum') {
              <select
                class="input"
                (change)="
                  edit.emit({ path: path(), value: $any($event.target).value || undefined })
                "
              >
                <option value="" [selected]="!value()">not set</option>
                @for (o of node().enum; track o) {
                  <option [value]="o" [selected]="value() === o">{{ o }}</option>
                }
              </select>
            }
            @case ('strings') {
              <textarea
                class="input mono"
                rows="3"
                placeholder="One per line"
                [value]="lines()"
                (input)="edit.emit({ path: path(), value: toList($any($event.target).value) })"
              ></textarea>
            }
            @default {
              <textarea
                class="input mono"
                rows="4"
                placeholder="JSON"
                [value]="draft() ?? json()"
                (input)="jsonEdit($any($event.target).value)"
                (blur)="leaveJson()"
              ></textarea>
              @if (jsonError(); as e) {
                <span class="error">{{ e }}</span>
              }
            }
          }
        </label>
      }
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .group.root > .body {
      padding: 0;
      border-left: 0;
    }
    .head {
      display: flex;
      align-items: baseline;
      gap: 8px;
      width: 100%;
      padding: 8px 0;
      border: 0;
      background: none;
      color: var(--fg);
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    .head.static {
      cursor: default;
    }
    .head .btn {
      margin-left: auto;
    }
    .caret {
      width: 12px;
      color: var(--fg-3);
    }
    .name {
      font-weight: var(--fw-medium);
    }
    .hint {
      font-size: var(--fs-xs);
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .set {
      margin-left: auto;
      font-size: var(--fs-2xs);
      color: var(--fg-3);
    }
    .body {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 10px;
      padding: 4px 0 8px 12px;
      border-left: 1px solid var(--line);
    }
    .item {
      position: relative;
      padding: 8px 0 8px 8px;
      border-bottom: 1px dashed var(--line);
    }
    .remove {
      position: absolute;
      top: 6px;
      right: 0;
    }
    .field {
      display: grid;
      grid-template-columns: minmax(96px, 200px) minmax(0, 1fr);
      min-width: 0;
      gap: 4px 12px;
      align-items: start;
      font-size: var(--fs-sm);
    }
    .label {
      padding-top: 6px;
      color: var(--fg-2);
      overflow-wrap: anywhere;
    }
    .error {
      grid-column: 2;
      color: var(--danger);
      font-size: var(--fs-xs);
    }
    .none {
      margin: 0;
      font-size: var(--fs-sm);
    }
    .field .input {
      width: 100%;
      min-width: 0;
      box-sizing: border-box;
    }
    textarea.input {
      resize: vertical;
    }
  `,
})
export class ConfigNode implements OnChanges {
  readonly root = input.required<Schema>();
  /** This node's schema (a `$ref` is followed here). */
  readonly schema = input.required<Schema>({ alias: 'node' });
  readonly path = input.required<Path>();
  readonly value = input<unknown>(undefined);
  readonly name = input('');
  readonly depth = input(0);
  /** Open without a click: the items of a list, which were just added or are the point of the list. */
  readonly startOpen = input(false);
  readonly edit = output<ConfigEdit>();

  protected readonly node = computed(() => resolve(this.root(), this.schema()));
  protected readonly kind = computed(() => fieldKind(this.node()));
  protected readonly label = computed(() => this.name() || 'config');
  private readonly bloc = inject(ConfigNodeBloc);
  protected readonly draft = this.bloc.draft;
  protected readonly jsonError = this.bloc.jsonError;

  protected readonly isSet = computed(() => {
    const v = this.value();
    return v !== undefined && v !== null && !(typeof v === 'object' && !Object.keys(v).length);
  });
  protected readonly open = this.bloc.open;
  protected readonly locked = computed(() => this.depth() === 1 && this.name() === 'id');
  protected readonly text = computed(() => {
    const v = this.value();
    return v === undefined || v === null ? '' : String(v);
  });
  protected readonly lines = computed(() => {
    const v = this.value();
    return Array.isArray(v) ? v.join('\n') : '';
  });
  protected readonly json = computed(() => {
    const v = this.value();
    return v === undefined ? '' : JSON.stringify(v, null, 2);
  });

  protected readonly children = computed(() => {
    const props = this.node().properties ?? {};
    const v = this.value();
    return Object.entries(props)
      .filter(([k]) => this.depth() > 0 || !HIDDEN_AT_ROOT.has(k))
      .map(([key, node]) => ({
        key,
        node,
        path: [...this.path(), key] as Path,
        value: getAt(v, [key]),
      }));
  });
  protected readonly itemNode = computed(() => this.node().items ?? {});
  protected readonly items = computed(() => {
    const v = this.value();
    return (Array.isArray(v) ? v : []).map((item, i) => ({
      path: [...this.path(), i] as Path,
      value: item,
      label: itemLabel(item, i),
    }));
  });

  ngOnChanges(): void {
    // Open without a click when it is the root, a list item, or already holds something.
    const openByDefault =
      this.depth() === 0 || this.startOpen() || (this.depth() < 3 && this.isSet());
    this.bloc.add({ type: 'inputsChanged', openByDefault });
  }

  protected toggle(): void {
    this.bloc.add({ type: 'openToggled' });
  }

  protected leaveJson(): void {
    this.bloc.add({ type: 'jsonLeft' });
  }

  protected firstSentence(text: string): string {
    const end = text.search(/[.!?](\s|$)/);
    return end < 0 ? text : text.slice(0, end + 1);
  }

  protected number(raw: string): void {
    const n = Number(raw);
    this.edit.emit({
      path: this.path(),
      value: raw.trim() === '' || !Number.isFinite(n) ? undefined : n,
    });
  }

  protected bool(raw: string): void {
    this.edit.emit({ path: this.path(), value: raw === '' ? undefined : raw === 'true' });
  }

  protected toList(text: string): string[] | undefined {
    return linesToList(text);
  }

  protected jsonEdit(text: string): void {
    this.bloc.add({ type: 'jsonTyped', text });
    const r = parseJsonField(text);
    if (!r.error) this.edit.emit({ path: this.path(), value: r.value });
  }

  protected add(): void {
    this.edit.emit({ path: [...this.path(), this.items().length], value: {} });
  }
}

/** "name" of an item when it has one ("card-session"), else its position. */
function itemLabel(item: unknown, i: number): string {
  const name = (item as { name?: unknown } | null)?.name;
  return typeof name === 'string' && name ? name : `#${i + 1}`;
}

/** The form over a whole workflow config. It reports the new config on every change. */
@Component({
  selector: 'app-config-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ConfigNode],
  template: `
    <div class="form">
      <app-config-node
        [root]="schema()"
        [node]="schema()"
        [path]="[]"
        [value]="value()"
        name=""
        [depth]="0"
        (edit)="apply($event)"
      />
    </div>
  `,
  styles: `
    .form {
      padding: 12px 16px 20px;
    }
  `,
})
export class ConfigForm {
  readonly schema = input.required<Schema>();
  readonly value = input.required<unknown>();
  /** The whole config after a change. */
  readonly valueChange = output<unknown>();

  protected apply(e: ConfigEdit): void {
    this.valueChange.emit(setAt(this.value(), e.path, e.value));
  }
}
