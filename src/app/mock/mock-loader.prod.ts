// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpInterceptorFn } from '@angular/common/http';
import type * as MockAssist from '../ai/mock-assist';
import type * as MockStream from './mock-stream';

export const MOCK_INTERCEPTOR: HttpInterceptorFn | null = null;

export const loadMockStream = (): Promise<typeof MockStream> =>
  Promise.reject(new Error('Mock mode is disabled.'));

export const loadMockAssist = (): Promise<typeof MockAssist> =>
  Promise.reject(new Error('Mock mode is disabled.'));
