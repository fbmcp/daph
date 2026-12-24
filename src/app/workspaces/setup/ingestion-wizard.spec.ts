// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { WorkflowsRepository } from '../../data/workflows.repository';
import { WorkspaceStore } from '../shared/workspace-store';
import { IngestionWizard } from './ingestion-wizard';

describe('ingestion wizard', () => {
  it('asks for the line pattern before a pattern workflow can go on', async () => {
    TestBed.configureTestingModule({
      imports: [IngestionWizard],
      providers: [
        provideRouter([]),
        {
          provide: WorkflowsRepository,
          useValue: { portalUploadStatus: () => Promise.resolve(null) },
        },
        {
          provide: WorkspaceStore,
          useValue: { list: { value: signal([]) }, refresh: () => undefined },
        },
      ],
    });
    const fixture = TestBed.createComponent(IngestionWizard);
    const el = fixture.nativeElement as HTMLElement;
    const steps = () => [...el.querySelectorAll<HTMLButtonElement>('.stepper button')];
    const pattern = () => el.querySelector<HTMLInputElement>('input[placeholder^="%{ts}"]');

    await fixture.whenStable();
    steps()[2]!.click();
    await fixture.whenStable();
    const parser = [...el.querySelectorAll('select')].find((s) =>
      [...s.options].some((o) => o.value === 'pattern'),
    )!;
    parser.value = 'pattern';
    parser.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(pattern()).not.toBeNull();
    expect(steps()[3]!.disabled).toBe(true);

    pattern()!.value = '%{ts} %{detail}';
    pattern()!.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(steps()[3]!.disabled).toBe(false);
  });
});
