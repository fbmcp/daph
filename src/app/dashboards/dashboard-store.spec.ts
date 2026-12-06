// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { canEdit } from './dashboard-store';

describe('canEdit', () => {
  it('lets the owner and people with edit access change a dashboard', () => {
    expect(canEdit({ access: 'owner' })).toBe(true);
    expect(canEdit({ access: 'edit' })).toBe(true);
  });

  it('keeps everyone else read-only', () => {
    expect(canEdit({ access: 'view' })).toBe(false);
    expect(canEdit({ access: 'something-new' })).toBe(false);
  });

  it('allows changes before any dashboard is open, so the first one can be made', () => {
    expect(canEdit(null)).toBe(true);
    expect(canEdit(undefined)).toBe(true);
  });
});
