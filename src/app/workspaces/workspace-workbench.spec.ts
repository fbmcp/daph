// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DataClock } from '../core/data-clock';
import { WorkspaceWorkbenchBloc } from './workspace-workbench.bloc';
import { WorkspaceWorkbench } from './workspace-workbench';

// The imported charts read the colour scheme as they load, which jsdom does not have.
vi.hoisted(() => {
  window.matchMedia ??= () =>
    ({ matches: false, addEventListener() {}, removeEventListener() {} }) as never;
});

@Component({ template: '' })
class Blank {}

describe('WorkspaceWorkbench URL state', () => {
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        WorkspaceWorkbenchBloc,
        provideRouter([{ path: '**', component: Blank }]),
        { provide: DataClock, useValue: { at: () => 0 } },
      ],
    });
    router = TestBed.inject(Router);
  });

  function create(): WorkspaceWorkbench {
    return TestBed.runInInjectionContext(() => new WorkspaceWorkbench());
  }

  it('reads the metric, dimensions and filters from the URL', async () => {
    const flt = JSON.stringify([{ field: 'owner', op: 'eq', value: 'NCR' }]);
    await router.navigateByUrl('/w/ws/workbench?dim=owner&m=amount&flt=' + encodeURIComponent(flt));

    const wb = create() as unknown as {
      param(name: string): string | undefined;
      rowAttrs(): Record<string, string> | undefined;
    };
    expect(wb.param('dim')).toBe('owner');
    expect(wb.param('m')).toBe('amount');
    expect(wb.rowAttrs()).toEqual({ owner: 'NCR' });
  });

  it('writes state changes back to the URL', () => {
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const wb = create() as unknown as {
      onStateChange(patch: Record<string, string | null>): void;
    };

    wb.onStateChange({ range: '7d', from: null, to: null });
    expect(navigate).toHaveBeenCalledWith([], {
      queryParams: { range: '7d', from: null, to: null },
      queryParamsHandling: 'merge',
    });
  });

  it('narrows the records to a source picked in the workbench', async () => {
    const flt = JSON.stringify([{ field: '@source', op: 'eq', value: '0891' }]);
    await router.navigateByUrl('/w/ws/workbench?flt=' + encodeURIComponent(flt));

    const wb = create() as unknown as { terminal(): string | undefined };
    expect(wb.terminal()).toBe('0891');
  });
});
