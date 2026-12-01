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
  signal,
  viewChild,
} from '@angular/core';
import { LiveService } from '../core/live';

interface ShapeDef {
  verts: readonly [number, number, number][];
  edges: readonly [number, number][];
}

const SHAPES: Record<'octa' | 'cube', ShapeDef> = {
  octa: {
    verts: [
      [0, 1.35, 0],
      [0, -1.35, 0],
      [1.15, 0, 0],
      [-1.15, 0, 0],
      [0, 0, 1.15],
      [0, 0, -1.15],
    ],
    edges: [
      [0, 2],
      [0, 3],
      [0, 4],
      [0, 5],
      [1, 2],
      [1, 3],
      [1, 4],
      [1, 5],
      [2, 4],
      [4, 3],
      [3, 5],
      [5, 2],
    ],
  },
  cube: {
    verts: [
      [-1, -1, -1],
      [1, -1, -1],
      [1, 1, -1],
      [-1, 1, -1],
      [-1, -1, 1],
      [1, -1, 1],
      [1, 1, 1],
      [-1, 1, 1],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [4, 5],
      [5, 6],
      [6, 7],
      [7, 4],
      [0, 4],
      [1, 5],
      [2, 6],
      [3, 7],
    ],
  },
};

/**
 * Tiny 2D-projected 3D wireframe polyhedron in the top bar.
 * Spins gently at rest, kicks on LiveService SSE work events, and lets the user
 * drag to spin or click to toggle between octahedron and cube.
 */
@Component({
  selector: 'app-telemetry-totem',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="totem-btn"
      [attr.aria-label]="label()"
      [title]="label()"
      (pointerdown)="onDown($event)"
      (pointermove)="onMove($event)"
      (pointerup)="onUp($event)"
      (pointercancel)="onUp($event)"
    >
      <canvas #canvas width="28" height="28"></canvas>
    </button>
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
    }
    .totem-btn {
      display: inline-grid;
      place-items: center;
      width: 32px;
      height: 32px;
      padding: 0;
      border: 1px solid transparent;
      border-radius: var(--r-sm);
      background: transparent;
      cursor: grab;
      touch-action: none;
      transition: background var(--t-fast) var(--ease);
    }
    .totem-btn:hover {
      background: var(--hover);
    }
    .totem-btn:active {
      cursor: grabbing;
    }
    canvas {
      display: block;
      width: 28px;
      height: 28px;
    }
  `,
})
export class TelemetryTotem {
  private readonly live = inject(LiveService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('canvas');

  private readonly shape = signal<'octa' | 'cube'>('octa');
  protected readonly label = () => {
    const s = this.live.state();
    return `Telemetry stream: ${s}. Drag to spin, click to switch shape.`;
  };

  private rx = 0.52;
  private ry = 0.68;
  private vx = 0.003;
  private vy = 0.01;
  private kick = 0;

  private dragging = false;
  private moved = false;
  private lastX = 0;
  private lastY = 0;
  private raf = 0;
  private reducedMotion = false;

  constructor() {
    // Kick the polyhedron whenever a live SSE work event arrives.
    effect(() => {
      const work = this.live.work();
      if (!work) return;
      this.vy += 0.14;
      this.vx += (Math.random() - 0.5) * 0.06;
      this.kick = 1;
      if (this.reducedMotion) this.renderFrame();
    });

    afterNextRender(() => {
      const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
      this.reducedMotion = mq?.matches ?? false;
      this.renderFrame();

      if (!this.reducedMotion) {
        const tick = () => {
          if (!document.hidden) this.renderFrame();
          this.raf = requestAnimationFrame(tick);
        };
        this.raf = requestAnimationFrame(tick);
      }

      this.destroyRef.onDestroy(() => {
        if (this.raf) cancelAnimationFrame(this.raf);
      });
    });
  }

  protected onDown(e: PointerEvent): void {
    this.dragging = true;
    this.moved = false;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  protected onMove(e: PointerEvent): void {
    if (!this.dragging) return;
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    if (Math.abs(dx) + Math.abs(dy) > 3) this.moved = true;
    this.ry += dx * 0.03;
    this.rx += dy * 0.03;
    this.vy = dx * 0.012;
    this.vx = dy * 0.012;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    if (this.reducedMotion) this.renderFrame();
  }

  protected onUp(e: PointerEvent): void {
    if (!this.dragging) return;
    this.dragging = false;
    if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    }
    if (!this.moved) {
      this.shape.update((s) => (s === 'octa' ? 'cube' : 'octa'));
      this.vy += 0.1;
      this.renderFrame();
    }
  }

  private renderFrame(): void {
    const canvas = this.canvasRef()?.nativeElement;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 28;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== size * dpr) {
      canvas.width = size * dpr;
      canvas.height = size * dpr;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    if (!this.dragging && !this.reducedMotion) {
      this.rx += this.vx;
      this.ry += this.vy;
      this.vx = this.vx * 0.94 + 0.003 * 0.06;
      this.vy = this.vy * 0.94 + 0.01 * 0.06;
    }
    this.kick *= 0.92;

    const def = SHAPES[this.shape()];
    const cx = size / 2;
    const cy = size / 2;
    const scale = 7.4 + this.kick * 1.1;
    const cosX = Math.cos(this.rx);
    const sinX = Math.sin(this.rx);
    const cosY = Math.cos(this.ry);
    const sinY = Math.sin(this.ry);

    const proj = def.verts.map(([x, y, z]) => {
      const x1 = x * cosY - z * sinY;
      const z1 = x * sinY + z * cosY;
      const y2 = y * cosX - z1 * sinX;
      const z2 = y * sinX + z1 * cosX;
      const p = 4 / (4 - z2 * 0.45);
      return [cx + x1 * scale * p, cy + y2 * scale * p, z2] as const;
    });

    const styles = getComputedStyle(document.documentElement);
    const fg = styles.getPropertyValue('--fg').trim() || '#0a0a0a';
    const state = this.live.state();
    const dotToken =
      this.kick > 0.18
        ? '--focus'
        : state === 'live'
          ? '--ok'
          : state === 'retrying'
            ? '--s4'
            : '--fg-3';
    const dotColor = styles.getPropertyValue(dotToken).trim() || fg;

    ctx.lineWidth = 1.05;
    for (const [a, b] of def.edges) {
      const pa = proj[a];
      const pb = proj[b];
      const depth = (pa[2] + pb[2]) / 2;
      ctx.strokeStyle = fg;
      ctx.globalAlpha = Math.max(0.24, Math.min(0.95, 0.56 + depth * 0.28));
      ctx.beginPath();
      ctx.moveTo(pa[0], pa[1]);
      ctx.lineTo(pb[0], pb[1]);
      ctx.stroke();
    }

    ctx.globalAlpha = 1;
    const top = proj[0];
    ctx.fillStyle = dotColor;
    ctx.beginPath();
    ctx.arc(top[0], top[1], 1.7 + this.kick * 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
}
