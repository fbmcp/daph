// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The group dropdown and the verdict's capped chips: both stay one size however many groups and workflows there are.

import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { VerdictBanner } from '../../ui/widgets/verdict-banner';
import { GroupFilter } from './group-filter';

const items = [
  ...Array.from({ length: 12 }, (_, i) => ({ id: `wf-${i}`, group: `Group ${i % 6}` })),
  { id: 'loose', group: null },
];

describe('group filter', () => {
  it('lists every group with its count in one dropdown and picks its workflows', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(GroupFilter);
    fixture.componentRef.setInput('workflows', items);
    const picks: string[][] = [];
    fixture.componentInstance.selectedChange.subscribe((ids) => picks.push(ids));
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelectorAll('select')).toHaveLength(1);
    const options = [...el.querySelectorAll('option')].map((o) => o.textContent!.trim());
    expect(options).toEqual([
      'All groups',
      ...Array.from({ length: 6 }, (_, i) => `Group ${i} (2)`),
      'No group (1)',
    ]);

    const select = el.querySelector('select')!;
    select.value = 'Group 1';
    select.dispatchEvent(new Event('change'));
    expect(picks.at(-1)).toEqual(['wf-1', 'wf-7']);

    fixture.componentRef.setInput('selected', ['wf-1', 'wf-7']);
    await fixture.whenStable();
    expect(select.selectedOptions[0]!.textContent!.trim()).toBe('Group 1 (2)');

    fixture.componentRef.setInput('selected', ['wf-1']);
    await fixture.whenStable();
    expect(select.selectedOptions[0]!.textContent!.trim()).toBe('Custom selection');
  });
});

describe('verdict chips', () => {
  it('shows at most six picked workflows and counts the rest', async () => {
    const fixture = TestBed.createComponent(VerdictBanner);
    fixture.componentRef.setInput('headline', 'All good');
    fixture.componentRef.setInput(
      'signals',
      Array.from({ length: 10 }, (_, i) => ({ id: `wf-${i}`, on: true })),
    );
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('.sig-pill')).toHaveLength(6);
    expect(el.querySelector('.more')!.textContent!.trim()).toBe('+4 more');

    fixture.componentRef.setInput('signals', []);
    await fixture.whenStable();
    expect(el.querySelector('.v-signals')).toBeNull();
  });
});
