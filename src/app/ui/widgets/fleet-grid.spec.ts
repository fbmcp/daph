// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { FleetGrid, FleetTerminalCard } from './fleet-grid';

const card = (terminal: string, over: Partial<FleetTerminalCard> = {}): FleetTerminalCard => ({
  terminal,
  state: 'healthy',
  events24h: 100,
  usualDay: 100,
  ratio: 1,
  worstWorkflow: null,
  spark: [90, 110],
  ...over,
});

describe('FleetGrid', () => {
  const render = async (cards: FleetTerminalCard[]) => {
    const fixture = TestBed.createComponent(FleetGrid);
    fixture.componentRef.setInput('many', 'Terminals');
    fixture.componentRef.setInput('cards', cards);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  };
  const text = (el: Element) => el.textContent!.replace(/\s+/g, ' ').trim();

  it('says the state and the usual day in words', async () => {
    const el = await render([
      card('T1', { state: 'quiet', events24h: 2, usualDay: 5000, ratio: 0.0004 }),
      card('T2', { state: 'critical', events24h: 420, ratio: 4.2, worstWorkflow: 'crashes' }),
      card('T3', { usualDay: 0, ratio: null }),
    ]);
    const tiles = [...el.querySelectorAll('.fleet-tile')].map(text);
    expect(tiles[0]).toContain('Quiet');
    expect(tiles[0]).toContain('Under 0.1× the usual day');
    expect(tiles[1]).toContain('Critical');
    expect(tiles[1]).toContain('4.2× the usual day');
    expect(tiles[1]).toContain('crashes');
    expect(tiles[2]).toContain('No usual day yet');
  });

  it('lists only the states that have cards, and hides the filter when there is one state', async () => {
    const mixed = await render([card('T1'), card('T2', { state: 'critical' })]);
    expect([...mixed.querySelectorAll('.state-pills button')].map(text)).toEqual([
      'All 2',
      'Critical 1',
      'Healthy 1',
    ]);

    const same = await render([card('T1'), card('T2')]);
    expect(same.querySelector('.state-pills button')).toBeNull();
    expect(same.querySelector('.fleet-search')).toBeNull();
  });
});
