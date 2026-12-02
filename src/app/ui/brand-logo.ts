// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';

const LETTERS = ['d', 'a', 'p', 'h'] as const;

/**
 * Static transparent microchip mark + "daph" wordmark.
 * On load, plays the Pixar-inspired "Letter-Hopper" entrance: the chip bounces across
 * h → p → a → d (each letter ducking on contact) before leaping into its resting spot.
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
      @for (ch of letters; track $index) {
        <span class="letter">{{ ch }}</span>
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
  protected readonly letters = LETTERS;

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

    const letterEls = Array.from(wordmark.querySelectorAll<HTMLElement>('.letter'));
    if (letterEls.length !== LETTERS.length) return;

    const chipRect = chip.getBoundingClientRect();
    const chipCx = chipRect.left + chipRect.width / 2;

    // Measure actual letter centers in reverse order (h, p, a, d) so bounces align with the loaded font.
    const reversed = [...letterEls].reverse();
    const xs = reversed.map((el) => {
      const r = el.getBoundingClientRect();
      return r.left + r.width / 2 - chipCx;
    });
    const [xH, xP, xA, xD] = xs as [number, number, number, number];

    const duration = 2000;
    const hitOffsets = [0.16, 0.32, 0.48, 0.64];

    // Keep hop peaks within ~16px so the chip never clips past the top edge of the 56px header.
    this.activeAnims.push(
      chip.animate(
        [
          {
            opacity: 0,
            transform: `translate(${(xH + 34).toFixed(1)}px, -12px) scale(0.88, 1.12) rotate(-10deg)`,
            offset: 0,
          },
          {
            opacity: 1,
            transform: `translate(${(xH + 16).toFixed(1)}px, -15px) scale(0.88, 1.14) rotate(-8deg)`,
            offset: 0.08,
          },
          // Bounce on h
          {
            opacity: 1,
            transform: `translate(${xH.toFixed(1)}px, -8px) scale(1.2, 0.76) rotate(0deg)`,
            offset: 0.16,
          },
          {
            opacity: 1,
            transform: `translate(${((xH + xP) / 2).toFixed(1)}px, -16px) scale(0.88, 1.14) rotate(-10deg)`,
            offset: 0.24,
          },
          // Bounce on p
          {
            opacity: 1,
            transform: `translate(${xP.toFixed(1)}px, -8px) scale(1.2, 0.76) rotate(0deg)`,
            offset: 0.32,
          },
          {
            opacity: 1,
            transform: `translate(${((xP + xA) / 2).toFixed(1)}px, -16px) scale(0.88, 1.14) rotate(-10deg)`,
            offset: 0.4,
          },
          // Bounce on a
          {
            opacity: 1,
            transform: `translate(${xA.toFixed(1)}px, -7px) scale(1.2, 0.76) rotate(0deg)`,
            offset: 0.48,
          },
          {
            opacity: 1,
            transform: `translate(${((xA + xD) / 2).toFixed(1)}px, -16px) scale(0.88, 1.14) rotate(-10deg)`,
            offset: 0.56,
          },
          // Bounce on d
          {
            opacity: 1,
            transform: `translate(${xD.toFixed(1)}px, -9px) scale(1.22, 0.74) rotate(0deg)`,
            offset: 0.64,
          },
          // Arc into resting slot
          {
            opacity: 1,
            transform: `translate(${(xD * 0.45).toFixed(1)}px, -17px) scale(0.86, 1.16) rotate(-14deg)`,
            offset: 0.75,
          },
          // Heavy rubbery landing
          {
            opacity: 1,
            transform: 'translate(0px, 1px) scale(1.26, 0.72) rotate(0deg)',
            offset: 0.85,
          },
          {
            opacity: 1,
            transform: 'translate(0px, -2px) scale(0.92, 1.08) rotate(3deg)',
            offset: 0.92,
          },
          { opacity: 1, transform: 'translate(0px, 0px) scale(1, 1) rotate(0deg)', offset: 1 },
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
