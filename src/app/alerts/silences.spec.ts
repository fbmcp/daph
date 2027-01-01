// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { AlertsRepository } from '../data/alerts.repository';
import { accessOf, Kind } from '../testing/access';
import { Silences } from './silences';

async function open(kind: Kind) {
  const repo = {
    silences: vi.fn(async () => [
      {
        id: 's1',
        comment: 'Upgrade',
        workspace: 'atm',
        startsAt: '2026-12-30T10:00:00Z',
        endsAt: '2026-12-30T12:00:00Z',
      },
    ]),
    createSilence: vi.fn(async () => ({})),
    deleteSilence: vi.fn(async () => undefined),
  };
  TestBed.configureTestingModule({
    providers: [accessOf(kind), { provide: AlertsRepository, useValue: repo }],
  });
  const fixture = TestBed.createComponent(Silences);
  fixture.componentRef.setInput('workspace', 'atm');
  await fixture.whenStable();
  return { repo, fixture, el: fixture.nativeElement as HTMLElement };
}

describe('silences', () => {
  it('shows them to a viewer without a way to change them', async () => {
    const { el } = await open('viewer');
    expect(el.textContent).toContain('Upgrade');
    expect(el.querySelector('button, form')).toBeNull();
  });

  it('lets an operator end one, and create one for this workspace', async () => {
    const { el, fixture, repo } = await open('operator');
    el.querySelector<HTMLButtonElement>('li button')!.click();
    await fixture.whenStable();
    expect(repo.deleteSilence).toHaveBeenCalledWith('s1');
    el.querySelector<HTMLInputElement>('input[type=text]')!.value = 'New disks';
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(repo.createSilence).toHaveBeenCalledWith(
      expect.objectContaining({ comment: 'New disks', workspace: 'atm' }),
    );
    expect(repo.silences.mock.calls.length).toBeGreaterThan(1);
  });
});
