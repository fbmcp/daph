// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { DashboardPreset } from '../../core/dataset';
import { PRESET_SLOT_DEFS, SlotFieldDef } from './preset-blueprints';

/**
 * Reusable preset slot mapper: binds dataset columns into a dedicated dashboard's semantic slots.
 * Used inside both the Guided Ingestion Setup Wizard and Administration > Workflows.
 */
@Component({
  selector: 'app-slot-mapper',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="slots">
      @for (def of defs(); track def.key) {
        <div class="slot-row">
          <div class="slot-meta">
            <span class="label">
              {{ def.label }}
              @if (def.required) {
                <span class="req">*</span>
              }
            </span>
            <span class="faint hint">{{ def.hint }}</span>
          </div>

          @if (def.multi) {
            <div class="multi-box">
              @for (col of columns(); track col) {
                <label class="pill-check">
                  <input
                    type="checkbox"
                    [checked]="isChecked(def.key, col)"
                    (change)="toggleMulti(def.key, col)"
                  />
                  <span class="mono">{{ col }}</span>
                </label>
              } @empty {
                <input
                  type="text"
                  class="input small mono"
                  [placeholder]="def.hint"
                  [value]="multiText(def.key)"
                  (input)="setMultiText(def.key, $any($event.target).value)"
                />
              }
            </div>
          } @else {
            @if (columns().length) {
              <select
                class="input small mono"
                [attr.aria-label]="def.label"
                [value]="singleValue(def.key)"
                (change)="setSingle(def.key, $any($event.target).value)"
              >
                <option value="">— Not mapped —</option>
                @for (col of columns(); track col) {
                  <option [value]="col">{{ col }}</option>
                }
              </select>
            } @else {
              <input
                type="text"
                class="input small mono"
                [placeholder]="def.hint"
                [value]="singleValue(def.key)"
                (input)="setSingle(def.key, $any($event.target).value)"
              />
            }
          }
        </div>
      }
    </div>
  `,
  styles: `
    .slots {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .slot-row {
      display: grid;
      grid-template-columns: minmax(180px, 240px) 1fr;
      align-items: start;
      gap: 12px;
      padding-bottom: 10px;
      border-bottom: 1px solid var(--line);
    }
    .slot-row:last-child {
      border-bottom: 0;
      padding-bottom: 0;
    }
    .slot-meta {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .label {
      font-size: var(--fs-sm);
      font-weight: var(--fw-medium);
    }
    .req {
      color: var(--danger);
    }
    .hint {
      font-size: var(--fs-xs);
    }
    .multi-box {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .pill-check {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 3px 8px;
      border: 1px solid var(--line);
      border-radius: var(--r-pill);
      background: var(--bg);
      font-size: var(--fs-xs);
      cursor: pointer;
    }
    .pill-check:hover {
      border-color: var(--line-strong);
    }
    @media (max-width: 640px) {
      .slot-row {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class SlotMapper {
  readonly preset = input.required<DashboardPreset>();
  readonly columns = input<readonly string[]>([]);
  readonly slots = input<Record<string, string | string[]>>({});
  readonly slotsChange = output<Record<string, string | string[]>>();

  protected readonly defs = computed<readonly SlotFieldDef[]>(
    () => PRESET_SLOT_DEFS[this.preset()],
  );

  protected singleValue(key: string): string {
    const v = this.slots()[key];
    return typeof v === 'string' ? v : '';
  }

  protected multiText(key: string): string {
    const v = this.slots()[key];
    return Array.isArray(v) ? v.join(', ') : '';
  }

  protected isChecked(key: string, col: string): boolean {
    const v = this.slots()[key];
    return Array.isArray(v) && v.includes(col);
  }

  protected setSingle(key: string, value: string): void {
    const next = { ...this.slots() };
    if (value.trim()) next[key] = value.trim();
    else delete next[key];
    this.slotsChange.emit(next);
  }

  protected toggleMulti(key: string, col: string): void {
    const cur = this.slots()[key];
    const list = Array.isArray(cur) ? [...cur] : [];
    const idx = list.indexOf(col);
    if (idx >= 0) list.splice(idx, 1);
    else list.push(col);
    const next = { ...this.slots() };
    if (list.length) next[key] = list;
    else delete next[key];
    this.slotsChange.emit(next);
  }

  protected setMultiText(key: string, raw: string): void {
    const list = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const next = { ...this.slots() };
    if (list.length) next[key] = list;
    else delete next[key];
    this.slotsChange.emit(next);
  }
}
