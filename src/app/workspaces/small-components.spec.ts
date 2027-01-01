// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The small components that have a BLoC of their own, drawn against fake stores.

import { signal, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { Router } from '@angular/router';
import { PORTAL_CONFIG, parseConfig } from '../core/config';
import { accessOf } from '../testing/access';
import { WorkflowGroupStore } from '../core/workflow-group-store';
import { WorkflowViews } from '../core/workflow-views';
import { DashboardStore } from '../dashboards/dashboard-store';
import { Pin } from '../dashboards/pin';
import { SaveView } from '../graphs/save-view';
import { LicenseUpload } from '../license/license-upload';
import { LicenseBanner } from '../license/license-banner';
import { LicenseService } from '../license/license.service';
import { ConfigEditor } from '../settings/config-editor';
import { ConfigForm } from '../settings/config-form';
import { WorkspaceSwitcher } from './workspace-switcher';
import { WorkflowPicker } from '../workflow-picker/workflow-picker';

async function open<T>(
  component: Type<T>,
  providers: unknown[],
  inputs: Record<string, unknown> = {},
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: PORTAL_CONFIG, useValue: parseConfig({}) },
      ...(providers as []),
    ],
  });
  const fixture = TestBed.createComponent(component);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  await settle(fixture);
  const el = fixture.nativeElement as HTMLElement;
  const click = async (label: string) => {
    const b = [...el.querySelectorAll('button')].find((x) => x.textContent!.includes(label))!;
    b.click();
    await settle(fixture);
  };
  return { fixture, el, click };
}

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await fixture.whenStable();
    await new Promise((done) => setTimeout(done));
  }
}

describe('workflow picker', () => {
  it('sends a pick to the page and saves the picked workflows as a group', async () => {
    const save = vi.fn(async (change: (g: unknown[]) => unknown[]) => !!change([]));
    const store = {
      groups: signal([]),
      error: signal(null),
      saving: signal(false),
      load: async () => {},
      save,
    };
    const { fixture, el, click } = await open(
      WorkflowPicker,
      [{ provide: WorkflowGroupStore, useValue: store }],
      { workflows: ['a', 'b', 'c'], selected: ['a', 'b'] },
    );
    const picks: string[][] = [];
    fixture.componentInstance.selectedChange.subscribe((p) => picks.push(p));

    await click('2 workflows');
    el.querySelectorAll<HTMLInputElement>('input[type=checkbox]')[3]!.click();
    expect(picks).toEqual([[]]);

    await click('as a group');
    const name = [...el.querySelectorAll('input')].find((i) => i.closest('form'))!;
    name.value = 'Pair';
    name.dispatchEvent(new Event('input'));
    await settle(fixture);
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle(fixture);
    expect(save).toHaveBeenCalledOnce();
    expect(el.querySelector('form')).toBeNull();
  });
});

describe('license upload', () => {
  it('stores a pasted license once and says so', async () => {
    const upload = vi.fn(async () => ({ product: 'daph', reason: 'ok' }));
    const { fixture, el } = await open(LicenseUpload, [
      { provide: LicenseService, useValue: { upload } },
    ]);
    const done: string[] = [];
    fixture.componentInstance.uploaded.subscribe((p) => done.push(p));
    const text = el.querySelector('textarea')!;
    text.value = 'token';
    text.dispatchEvent(new Event('input'));
    await settle(fixture);
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle(fixture);
    expect(upload).toHaveBeenCalledOnce();
    expect(upload).toHaveBeenCalledWith('fbmcp-c', 'token');
    expect(done).toEqual(['daph']);
    expect(el.textContent).toContain('Stored. daph: ok');
  });
});

describe('pin button', () => {
  it('makes a new dashboard with the picked chart', async () => {
    const create = vi.fn(async (title: string) => ({ id: 'd1', title }));
    const store = {
      list: signal([]),
      current: signal(null),
      error: signal(null),
      load: async () => {},
      check: async (spec: unknown) => spec,
      create,
    };
    const { fixture, el, click } = await open(Pin, [{ provide: DashboardStore, useValue: store }], {
      options: [{ label: 'Rows', spec: { kind: 'query', title: 'Rows', chart: 'bar' } }],
    });
    await click('Pin');
    el.querySelector<HTMLButtonElement>('.btn.primary')!.click();
    await settle(fixture);
    expect(create).toHaveBeenCalledOnce();
    expect(create.mock.calls[0]![0]).toBe('Rows');
    expect(el.textContent).toContain('Pinned to Rows');
  });
});

describe('save-view button', () => {
  it('saves the one chart at once, and shows why a save failed', async () => {
    const change = vi.fn(async (): Promise<number> => {
      throw new Error('Only admins can save views.');
    });
    const { el, click } = await open(
      SaveView,
      [{ provide: WorkflowViews, useValue: { change } }, accessOf('admin')],
      {
        options: [
          { label: 'Rows', spec: { kind: 'query', title: 'Rows', workflow: 'a', chart: 'bar' } },
        ],
      },
    );
    await click('Save to workflow');
    expect(change).toHaveBeenCalledOnce();
    expect(el.textContent).toContain('Only admins can save views');
  });
});

describe('license banner', () => {
  it('stays hidden for the session once dismissed', async () => {
    sessionStorage.clear();
    const licenses = {
      daph: signal({ check: { state: 'GracePeriod', daysRemaining: 0, graceDaysRemaining: 3 } }),
      server: signal(null),
      ensureDaph: async () => {},
      loadServer: async () => {},
    };
    const { fixture, el } = await open(LicenseBanner, [
      { provide: LicenseService, useValue: licenses },
      accessOf('operator'),
    ]);
    expect(el.querySelector('a')).toBeNull();
    el.querySelector<HTMLButtonElement>('button')!.click();
    await settle(fixture);
    expect(el.querySelector('button')).toBeNull();
    const again = TestBed.createComponent(LicenseBanner);
    await settle(again);
    expect((again.nativeElement as HTMLElement).querySelector('button')).toBeNull();
  });
});

describe('workspace switcher', () => {
  it('opens its menu and goes to the picked workspace', async () => {
    const workspace = { slug: 'atm', title: 'ATM', preset: 'monitoring', workflows: [] };
    const { fixture, el } = await open(WorkspaceSwitcher, [accessOf('viewer')], {
      workspaces: [workspace],
      activeSlug: null,
    });
    const go = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    el.querySelector('button')!.click();
    await settle(fixture);
    [...el.querySelectorAll('button')].find((b) => b !== el.querySelector('button'))!.click();
    await settle(fixture);
    expect(go).toHaveBeenCalledWith(['/w', 'atm']);
    expect(el.querySelectorAll('button')).toHaveLength(1);
  });
});

describe('config editor and form', () => {
  it('switches between form and JSON', async () => {
    const { el, click } = await open(ConfigEditor, [], { text: '{}' });
    await click('JSON');
    expect([...el.querySelectorAll('button.on')].map((b) => b.textContent!.trim())).toEqual([
      'JSON',
    ]);
  });

  it('keeps typed JSON while the same value is drawn again', async () => {
    const schema = { type: 'object', properties: { extra: {} } };
    const { fixture, el } = await open(ConfigForm, [], { schema, value: {} });
    const box = el.querySelector('textarea')!;
    box.value = '{"a":';
    box.dispatchEvent(new Event('input'));
    await settle(fixture);
    fixture.componentRef.setInput('value', {});
    await settle(fixture);
    expect(box.value).toBe('{"a":');
    box.dispatchEvent(new Event('blur'));
    await settle(fixture);
    expect(box.value).toBe('');
  });
});
