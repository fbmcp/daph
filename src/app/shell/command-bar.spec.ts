// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The command bar: Cmd-K opens it, typing filters, Enter goes or asks.

import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { AssistService } from '../ai/assist';
import { ChatBloc } from '../ai/chat.bloc';
import { Me } from '../core/me';
import { SandboxService } from '../sandbox/sandbox-service';
import { WorkspaceStore } from '../workspaces/shared/workspace-store';
import { CommandBar, CommandTrigger } from './command-bar';
import { matches } from './command-bar.bloc';

@Component({ template: '' })
class Blank {}

function setUp(ai: boolean) {
  const asked = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', component: Blank }]),
      {
        provide: Me,
        useValue: { isAdmin: signal(false), canChangeWorkflows: signal(true) },
      },
      {
        provide: WorkspaceStore,
        useValue: {
          workspaces: signal([{ slug: 'atm', title: 'ATM fleet', preset: 'monitoring' }]),
        },
      },
      { provide: AssistService, useValue: { available: signal(ai), configured: ai } },
      { provide: ChatBloc, useValue: { add: asked } },
      { provide: SandboxService, useValue: { visible: signal(false) } },
    ],
  });
  const fixture = TestBed.createComponent(CommandBar);
  const trigger = TestBed.createComponent(CommandTrigger);
  return { fixture, el: fixture.nativeElement as HTMLElement, trigger, asked };
}

const press = (target: EventTarget, key: string, mod = false) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key, metaKey: mod, bubbles: true }));

describe('command bar', () => {
  it('matches every word in any order', () => {
    expect(matches('ATM fleet · Workbench', 'work atm')).toBe(true);
    expect(matches('ATM fleet', 'atm hotel')).toBe(false);
  });

  it('opens with Cmd-K, filters as you type and goes to the picked page', async () => {
    const { fixture, el } = setUp(false);
    await fixture.whenStable();
    press(document, 'k', true);
    await fixture.whenStable();
    const box = el.querySelector<HTMLInputElement>('.dialog input')!;
    expect(box).not.toBeNull();
    expect(el.textContent).toContain('Set up data ingestion');
    expect(el.textContent).not.toContain('Audit trail');
    expect(el.textContent).not.toContain('Sandbox');

    box.value = 'atm bench';
    box.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    const items = [...el.querySelectorAll('.item')].map((i) => i.textContent!.trim());
    expect(items).toHaveLength(1);
    expect(items[0]).toContain('ATM fleet · Workbench');

    press(box, 'Enter');
    await fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/w/atm/workbench');
    expect(el.querySelector('.dialog')).toBeNull();
  });

  it('offers the question to the assistant first when AI mode is on', async () => {
    const { fixture, el, trigger, asked } = setUp(true);
    await fixture.whenStable();
    (trigger.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.trigger')!.click();
    await fixture.whenStable();
    const box = el.querySelector<HTMLInputElement>('.dialog input')!;
    box.value = 'which terminal failed most';
    box.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(el.querySelector('.item.on')!.textContent).toContain('Ask the assistant');

    press(box, 'Enter');
    await vi.waitFor(() => expect(asked).toHaveBeenCalled());
    await fixture.whenStable();
    expect(asked).toHaveBeenCalledWith({
      type: 'asked',
      question: 'which terminal failed most',
      dashboard: null,
    });
    expect(TestBed.inject(Router).url).toBe('/dashboards?ask=1');
  });
});
