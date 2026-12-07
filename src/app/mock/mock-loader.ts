// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpInterceptorFn } from '@angular/common/http';
import { mockInterceptor } from './mock-interceptor';

export const MOCK_INTERCEPTOR: HttpInterceptorFn | null = mockInterceptor;

export const loadMockStream = () => import('./mock-stream');

export const loadMockAssist = () => import('../ai/mock-assist');
