// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { afterNextRender, Directive, ElementRef, inject } from '@angular/core';

/**
 * Subtle clamped CSS 3D tilt (±3.5°) + cursor-tracking monochrome hairline sheen.
 * Skips tilt automatically when prefers-reduced-motion is enabled.
 */
@Directive({
  selector: '[appTiltSheen]',
  host: {
    class: 'tilt-sheen-host',
    '(pointermove)': 'onMove($event)',
    '(pointerleave)': 'onLeave()',
  },
})
export class TiltSheen {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private reducedMotion = false;

  constructor() {
    afterNextRender(() => {
      this.reducedMotion =
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    });
  }

  protected onMove(e: PointerEvent): void {
    if (e.pointerType !== 'mouse') return;
    const rect = this.host.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    this.host.style.setProperty('--mx', `${x.toFixed(1)}px`);
    this.host.style.setProperty('--my', `${y.toFixed(1)}px`);
    if (this.reducedMotion || rect.width === 0 || rect.height === 0) return;

    const px = x / rect.width - 0.5;
    const py = y / rect.height - 0.5;
    this.host.style.transform = `perspective(700px) rotateX(${(-py * 5.5).toFixed(2)}deg) rotateY(${(px * 5.5).toFixed(2)}deg)`;
  }

  protected onLeave(): void {
    this.host.style.transform = '';
  }
}
