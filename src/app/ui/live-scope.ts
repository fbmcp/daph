// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { LiveService } from '../core/live';

/**
 * Hairline inline micro-oscilloscope for the Live badge.
 * Draws a flat quiet line at rest (0% idle CPU) and ripples with a damped sine wave
 * whenever an SSE work event lands, tinted by the event's series token or `--ok`.
 */
@Component({
  selector: 'app-live-scope',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<canvas #canvas width="42" height="14" aria-hidden="true"></canvas>`,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
    }
    canvas {
      display: block;
      width: 42px;
      height: 14px;
    }
  `,
})
export class LiveScope {
  readonly active = input(true);
  readonly colorToken = input<string | null>(null);

  private readonly live = inject(LiveService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('canvas');

  private amp = 0;
  private phase = 0;
  private raf = 0;
  private reducedMotion = false;
  private ready = false;

  constructor() {
    effect(() => {
      // Trigger a damped wave on every SSE work update while live.
      const w = this.live.work();
      const on = this.active();
      const state = this.live.state();
      void state;
      if (!this.ready) return;
      if (w && on && !this.reducedMotion) {
        this.amp = 5.2;
        this.ensureLoop();
      } else {
        this.draw();
      }
    });

    afterNextRender(() => {
      this.reducedMotion =
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
      this.ready = true;
      this.draw();
      this.destroyRef.onDestroy(() => {
        if (this.raf) cancelAnimationFrame(this.raf);
      });
    });
  }

  private ensureLoop(): void {
    if (this.raf) return;
    const step = () => {
      this.phase += 0.36;
      this.amp *= 0.935;
      this.draw();
      if (this.amp > 0.08) {
        this.raf = requestAnimationFrame(step);
      } else {
        this.amp = 0;
        this.raf = 0;
        this.draw();
      }
    };
    this.raf = requestAnimationFrame(step);
  }

  private draw(): void {
    const canvas = this.canvasRef()?.nativeElement;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 42;
    const h = 14;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== w * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const styles = getComputedStyle(document.documentElement);
    const state = this.live.state();
    const token = !this.active()
      ? '--fg-3'
      : state === 'retrying'
        ? '--s4'
        : this.amp > 0.25 && this.colorToken()
          ? this.colorToken()!
          : '--ok';

    ctx.strokeStyle = styles.getPropertyValue(token).trim() || '#16a34a';
    ctx.lineWidth = this.amp > 0.25 ? 1.5 : 1.15;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 2) {
      const norm = x / w;
      const env = Math.sin(norm * Math.PI);
      const y = h / 2 + Math.sin(norm * 12 - this.phase) * this.amp * env;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}
