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
  viewChild,
} from '@angular/core';

/** Names with more letters than this skip the entrance: the hops would be too quick to read. */
const MAX_HOPS = 12;

/**
 * Static transparent microchip mark + wordmark ("daph", or the portal name from config.json brand.name).
 * On load, plays the Pixar-inspired "Letter-Hopper" entrance: the chip bounces across the letters
 * from last to first (each letter ducking on contact) before leaping into its resting spot.
 */
@Component({
  selector: 'app-brand-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg #mark class="mark" viewBox="92 92 328 328" width="22" height="22" aria-hidden="true">
      <rect x="128" y="128" width="256" height="256" rx="32" />
      <rect x="198" y="92" width="20" height="28" rx="4" />
      <rect x="198" y="392" width="20" height="28" rx="4" />
      <rect x="92" y="198" width="28" height="20" rx="4" />
      <rect x="392" y="198" width="28" height="20" rx="4" />
      <rect x="294" y="92" width="20" height="28" rx="4" />
      <rect x="294" y="392" width="20" height="28" rx="4" />
      <rect x="92" y="294" width="28" height="20" rx="4" />
      <rect x="392" y="294" width="28" height="20" rx="4" />
    </svg>
    <span #wordmark class="wordmark" aria-hidden="true">
      @for (ch of letters(); track $index) {
        <span class="letter" [class.space]="ch === ' '">{{ ch }}</span>
      }
    </span>
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: 10px;
    }
    .mark {
      display: block;
      fill: currentColor;
      overflow: visible;
      transform-origin: 50% 92%;
      will-change: transform, opacity;
    }
    .wordmark {
      display: inline-flex;
      align-items: baseline;
    }
    .letter {
      display: inline-block;
      white-space: pre;
      transform-origin: 50% 85%;
      will-change: transform;
    }
    @media (max-width: 640px) {
      .wordmark {
        display: none;
      }
    }
  `,
})
export class BrandLogo {
  /** The wordmark text. */
  readonly name = input('daph');
  protected readonly letters = computed(() => Array.from(this.name()));

  private readonly chipRef = viewChild.required<ElementRef<SVGSVGElement>>('mark');
  private readonly wordmarkRef = viewChild.required<ElementRef<HTMLElement>>('wordmark');
  private readonly activeAnims: Animation[] = [];

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      for (const anim of this.activeAnims) anim.cancel();
      this.activeAnims.length = 0;
    });

    afterNextRender(() => this.playLetterHopper());
  }

  private playLetterHopper(): void {
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const chip = this.chipRef().nativeElement;
    const wordmark = this.wordmarkRef().nativeElement;
    // Skip when the wordmark is hidden on narrow viewports.
    if (wordmark.offsetWidth === 0 || typeof chip.animate !== 'function') return;

    // The chip hops on every visible letter, last to first; spaces are skipped.
    const letterEls = Array.from(wordmark.querySelectorAll<HTMLElement>('.letter:not(.space)'));
    if (letterEls.length === 0 || letterEls.length > MAX_HOPS) return;

    const chipRect = chip.getBoundingClientRect();
    const chipCx = chipRect.left + chipRect.width / 2;

    // Measure actual letter centers in reverse order so bounces align with the loaded font.
    const reversed = [...letterEls].reverse();
    const xs = reversed.map((el) => {
      const r = el.getBoundingClientRect();
      return r.left + r.width / 2 - chipCx;
    });
    const n = xs.length;
    const xLast = xs[0]!;
    const xFirst = xs[n - 1]!;

    const duration = 2000;
    // Hits are spread over 16%–64% of the entrance; four letters give 0.16, 0.32, 0.48, 0.64.
    const hitOffsets = xs.map((_, i) => (n === 1 ? 0.4 : 0.16 + (0.48 * i) / (n - 1)));

    const t = (x: number, y: number, sx: number, sy: number, deg: number) =>
      `translate(${x.toFixed(1)}px, ${y}px) scale(${sx}, ${sy}) rotate(${deg}deg)`;
    const hops: Keyframe[] = [];
    xs.forEach((x, i) => {
      if (i > 0) {
        // Airborne between two letters.
        const mid = (hitOffsets[i - 1]! + hitOffsets[i]!) / 2;
        hops.push({
          opacity: 1,
          transform: t((xs[i - 1]! + x) / 2, -16, 0.88, 1.14, -10),
          offset: mid,
        });
      }
      // Bounce on the letter; the last one (the first letter of the name) lands a little harder.
      const last = i === n - 1;
      hops.push({
        opacity: 1,
        transform: last ? t(x, -9, 1.22, 0.74, 0) : t(x, -8, 1.2, 0.76, 0),
        offset: hitOffsets[i]!,
      });
    });

    // Keep hop peaks within ~16px so the chip never clips past the top edge of the 56px header.
    this.activeAnims.push(
      chip.animate(
        [
          { opacity: 0, transform: t(xLast + 34, -12, 0.88, 1.12, -10), offset: 0 },
          { opacity: 1, transform: t(xLast + 16, -15, 0.88, 1.14, -8), offset: 0.08 },
          ...hops,
          // Arc into resting slot
          { opacity: 1, transform: t(xFirst * 0.45, -17, 0.86, 1.16, -14), offset: 0.75 },
          // Heavy rubbery landing
          { opacity: 1, transform: t(0, 1, 1.26, 0.72, 0), offset: 0.85 },
          { opacity: 1, transform: t(0, -2, 0.92, 1.08, 3), offset: 0.92 },
          { opacity: 1, transform: t(0, 0, 1, 1, 0), offset: 1 },
        ],
        { duration, fill: 'forwards', easing: 'linear' },
      ),
    );

    reversed.forEach((el, idx) => {
      this.activeAnims.push(
        el.animate(
          [
            { transform: 'scale(1, 1) translateY(0)' },
            { transform: 'scale(1.16, 0.66) translateY(2px)' },
            { transform: 'scale(0.94, 1.1) translateY(-1px)' },
            { transform: 'scale(1, 1) translateY(0)' },
          ],
          {
            duration: 320,
            delay: duration * hitOffsets[idx]! - 10,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          },
        ),
      );
    });
  }
}
