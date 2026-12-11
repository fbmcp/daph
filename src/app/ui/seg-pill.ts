// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { afterNextRender, DestroyRef, Directive, ElementRef, inject } from '@angular/core';

/**
 * Adds a spring-sliding active pill behind whichever `button.on` is currently selected
 * inside a `.seg` segmented control. Hides cleanly when no button is active (e.g. custom zoom).
 */
@Directive({
  selector: '[appSegPill]',
  host: {
    class: 'seg-animated',
  },
})
export class SegPill {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);
  private pill?: HTMLSpanElement;

  constructor() {
    afterNextRender(() => {
      const pill = document.createElement('span');
      pill.className = 'seg-pill';
      pill.setAttribute('aria-hidden', 'true');
      this.host.prepend(pill);
      this.pill = pill;

      const sync = (instant = false) => this.sync(instant);
      sync(true);

      const mo = new MutationObserver(() => sync(false));
      mo.observe(this.host, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['class'],
      });

      const ro =
        typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => sync(true)) : null;
      ro?.observe(this.host);

      this.destroyRef.onDestroy(() => {
        mo.disconnect();
        ro?.disconnect();
        pill.remove();
      });
    });
  }

  private sync(instant: boolean): void {
    const pill = this.pill;
    if (!pill) return;
    const active = this.host.querySelector<HTMLElement>('button.on');
    if (!active || active.offsetWidth === 0) {
      pill.style.opacity = '0';
      return;
    }

    if (instant) pill.style.transition = 'none';
    pill.style.opacity = '1';
    pill.style.width = `${active.offsetWidth}px`;
    pill.style.transform = `translateX(${active.offsetLeft - 3}px)`;
    if (instant) {
      // Flush before restoring the spring transition so initial paint does not slide from 0.
      void pill.offsetWidth;
      pill.style.transition = '';
    }
  }
}
