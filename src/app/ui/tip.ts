// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { Directive, ElementRef, inject, input, OnDestroy } from '@angular/core';

/** The one tooltip all the plain (non-uPlot) charts share, made on first use. */
let tipEl: HTMLDivElement | null = null;
let owner: object | null = null;

function element(): HTMLDivElement {
  if (!tipEl) {
    tipEl = document.createElement('div');
    tipEl.className = 'chart-tip fixed';
    tipEl.setAttribute('role', 'tooltip');
    document.body.appendChild(tipEl);
  }
  return tipEl;
}

/** The tip's text as lines: the first is the title, the rest are plain rows. Split on newlines. */
export function tipHtml(text: string): string {
  const [head, ...rest] = text.split('\n');
  const esc = (s: string) =>
    s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  return (
    `<div class="t">${esc(head)}</div>` + rest.map((l) => `<div class="r">${esc(l)}</div>`).join('')
  );
}

/**
 * Shows its text in a tooltip next to the pointer at once (a native `title` waits about a second and never shows on
 * touch screens). The tip is fixed to the window, so no scrolling or clipped parent hides it. A newline starts a new
 * row. Empty text shows nothing.
 */
@Directive({
  selector: '[appTip]',
  host: {
    '(pointerenter)': 'show($event)',
    '(pointermove)': 'move($event)',
    '(pointerleave)': 'hide()',
    '(pointerdown)': 'show($event)',
    '[attr.aria-label]': 'appTip() || null',
  },
})
export class Tip implements OnDestroy {
  readonly appTip = input<string>('');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected show(e: PointerEvent): void {
    const text = this.appTip();
    if (!text) return this.hide();
    const el = element();
    el.innerHTML = tipHtml(text);
    el.classList.add('on');
    owner = this;
    this.move(e);
  }

  protected move(e: PointerEvent): void {
    if (owner !== this || !tipEl) return;
    const w = tipEl.offsetWidth;
    const h = tipEl.offsetHeight;
    // Beside the pointer, flipped to the other side when it would leave the window.
    const x = e.clientX + 14 + w > innerWidth ? e.clientX - 14 - w : e.clientX + 14;
    const y = e.clientY + 14 + h > innerHeight ? e.clientY - 14 - h : e.clientY + 14;
    tipEl.style.transform = `translate(${Math.max(0, x)}px, ${Math.max(0, y)}px)`;
  }

  protected hide(): void {
    if (owner === this) {
      tipEl?.classList.remove('on');
      owner = null;
    }
  }

  ngOnDestroy(): void {
    this.hide();
  }
}
