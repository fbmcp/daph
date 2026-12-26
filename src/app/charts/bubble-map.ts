// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { Tip } from '../ui/tip';
import { fit, GeoPin, GeoPoint, names, project, radius, View, zoom } from './geo';

/** How far a press may wander and still be a click, in pixels. */
const CLICK = 4;

/**
 * A map of areas, drawn from the page's own data: no map service is asked, so nobody outside learns what is looked at.
 * A circle's size and colour carry the figures; a pin is a house of the user's. A table beside it holds the same rows.
 */
@Component({
  selector: 'app-bubble-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Tip],
  template: `
    <svg
      role="img"
      [attr.aria-label]="label()"
      [attr.viewBox]="'0 0 ' + width() + ' ' + height()"
      [class.dragging]="drag() !== null"
      (pointerdown)="down($event)"
      (pointermove)="move($event)"
      (pointerup)="drag.set(null)"
      (pointercancel)="drag.set(null)"
    >
      @for (d of coast(); track $index) {
        <path class="coast" [attr.d]="d" />
      }
      @for (c of circles(); track c.id) {
        <circle
          [attr.cx]="c.x"
          [attr.cy]="c.y"
          [attr.r]="c.r"
          [class.none]="c.step === null"
          [class.on]="c.id === selected()"
          [style.fill]="c.step === null ? null : colors()[c.step]"
          [appTip]="c.tip"
          (click)="press(c.id)"
        />
      }
      @for (n of labels(); track n.id) {
        <text [attr.x]="n.x" [attr.y]="n.y">{{ n.label }}</text>
      }
      @for (p of homes(); track p.id) {
        <g
          class="pin"
          [attr.transform]="'translate(' + p.x + ' ' + p.y + ')'"
          [appTip]="p.label"
          (click)="press(p.id)"
        >
          <path d="M0 0 L-9 -12 A 11 11 0 1 1 9 -12 Z" />
          <path class="roof" d="M-5.5 -17.5 L0 -23 L5.5 -17.5 M-3.8 -18.5 V-13.5 H3.8 V-18.5" />
        </g>
      }
    </svg>
    <div class="zoom">
      <button type="button" aria-label="Zoom in" (click)="scale(1.6)">+</button>
      <button type="button" aria-label="Zoom out" (click)="scale(1 / 1.6)">−</button>
      @if (moved()) {
        <button type="button" class="reset" (click)="moved.set(null)">Whole city</button>
      }
    </div>
  `,
  styles: `
    :host {
      position: relative;
      display: block;
    }
    svg {
      display: block;
      width: 100%;
      cursor: grab;
      touch-action: pan-y;
      user-select: none;
    }
    svg.dragging {
      cursor: grabbing;
    }
    .coast {
      fill: none;
      stroke: var(--line-strong);
      stroke-width: 1.25;
      stroke-linejoin: round;
    }
    circle {
      stroke: var(--surface);
      stroke-width: 1.5;
      cursor: pointer;
    }
    circle.none {
      fill: var(--surface);
      stroke: var(--line-strong);
    }
    circle:hover,
    circle.on {
      stroke: var(--fg);
      stroke-width: 2;
    }
    text {
      font-size: var(--fs-2xs);
      fill: var(--fg);
      text-anchor: middle;
      pointer-events: none;
      paint-order: stroke;
      stroke: var(--surface);
      stroke-width: 3px;
      stroke-linejoin: round;
    }
    .pin {
      cursor: pointer;
    }
    .pin path {
      fill: var(--fg);
      stroke: var(--surface);
      stroke-width: 1.5;
    }
    .pin .roof {
      fill: none;
      stroke-width: 1.4;
      stroke-linejoin: round;
    }
    .zoom {
      position: absolute;
      top: 0;
      right: 0;
      display: flex;
      flex-direction: row-reverse;
      gap: var(--sp-1);
    }
    .zoom button {
      min-width: 32px;
      height: 32px;
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      background: var(--surface);
      color: var(--fg);
      cursor: pointer;
    }
    .zoom button:hover {
      background: var(--hover);
    }
    .zoom .reset {
      padding: 0 var(--sp-3);
      font-size: var(--fs-xs);
    }
  `,
})
export class BubbleMap {
  /** Lines of [longitude, latitude]. */
  readonly outline = input.required<readonly (readonly (readonly [number, number])[])[]>();
  readonly points = input.required<readonly GeoPoint[]>();
  readonly pins = input<readonly GeoPin[]>([]);
  /** One CSS colour per step. */
  readonly colors = input.required<readonly string[]>();
  readonly selected = input<string | null>(null);
  readonly label = input('Map');

  readonly picked = output<string>();

  protected readonly width = signal(800);
  protected readonly height = computed(() => Math.round(Math.min(620, this.width() * 0.72)));
  /** Where the user moved the map to; null: the whole city. */
  protected readonly moved = signal<View | null>(null);
  protected readonly drag = signal<{ x: number; y: number; view: View; far: boolean } | null>(null);
  /** The press that ended a drag is not a click on what lies under it. */
  private dragged = false;

  private readonly mid = computed(() => {
    const p = this.points();
    return p.length ? p.reduce((a, x) => a + x.lat, 0) / p.length : 0;
  });
  private readonly placed = computed(() =>
    this.points().map((p) => {
      const [x, y] = project(p.lon, p.lat, this.mid());
      return { ...p, x, y };
    }),
  );
  /** The areas with a figure say where to look; without any, all of them do. */
  private readonly telling = computed(() => {
    const some = this.placed().filter((p) => p.step !== null);
    return some.length ? some : this.placed();
  });
  protected readonly view = computed<View>(() => {
    const aspect = this.width() / this.height();
    const v = this.moved() ?? fit(this.telling(), aspect);
    return { ...v, h: v.w / aspect };
  });

  protected readonly coast = computed(() =>
    this.outline().map(
      (line) =>
        'M' +
        line
          .map(([lon, lat]) => this.screen(...project(lon, lat, this.mid())))
          .map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`)
          .join('L'),
    ),
  );
  /** The circles without a figure lie under the others; then the big ones first, so the small ones stay on top. */
  protected readonly circles = computed(() => {
    const max = Math.max(0, ...this.placed().map((p) => p.size));
    return this.placed()
      .map((p) => {
        const [x, y] = this.screen(p.x, p.y);
        return { ...p, x, y, r: radius(p.size, max, this.width()) };
      })
      .filter((c) => this.inside(c, 30))
      .sort((a, b) => Number(b.step === null) - Number(a.step === null) || b.r - a.r);
  });
  protected readonly labels = computed(() =>
    names(
      this.circles().filter((c) => c.step !== null),
      this.width(),
      this.height(),
    ),
  );
  protected readonly homes = computed(() =>
    this.pins()
      .map((p) => {
        const [x, y] = this.screen(...project(p.lon, p.lat, this.mid()));
        return { ...p, x, y };
      })
      .filter((p) => this.inside(p, 30)),
  );

  constructor() {
    const el = inject(ElementRef).nativeElement as HTMLElement;
    const destroyed = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      const watch = new ResizeObserver(() => {
        if (el.clientWidth) this.width.set(el.clientWidth);
      });
      watch.observe(el);
      destroyed.onDestroy(() => watch.disconnect());
    });
  }

  protected scale(by: number): void {
    this.moved.set(zoom(this.view(), by));
  }

  protected down(e: PointerEvent): void {
    this.dragged = false;
    if (e.button === 0)
      this.drag.set({ x: e.clientX, y: e.clientY, view: this.view(), far: false });
  }

  protected move(e: PointerEvent): void {
    const d = this.drag();
    if (!d) return;
    // The button was let go outside the map.
    if (!e.buttons) return this.drag.set(null);
    const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
    if (!d.far && Math.hypot(dx, dy) < CLICK) return;
    if (!d.far) this.drag.set({ ...d, far: true });
    this.dragged = true;
    const k = d.view.w / this.width();
    this.moved.set({ ...d.view, x: d.view.x - dx * k, y: d.view.y - dy * k });
  }

  protected press(id: string): void {
    if (!this.dragged) this.picked.emit(id);
  }

  private screen(x: number, y: number): [number, number] {
    const v = this.view();
    const k = this.width() / v.w;
    return [(x - v.x) * k, (y - v.y) * k];
  }

  private inside(p: { x: number; y: number }, by: number): boolean {
    return p.x > -by && p.y > -by && p.x < this.width() + by && p.y < this.height() + by;
  }
}
