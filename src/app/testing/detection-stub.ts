// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { DetectionSettings } from '../core/detection-settings';
import { DEFAULT_THRESHOLDS } from '../overview/attention';
import { DEFAULT_DETECTION } from '../overview/detection';

/** The portal-wide detection settings at their defaults, for specs that do not sign in. */
export const detectionStub = {
  provide: DetectionSettings,
  useValue: {
    values: () => DEFAULT_DETECTION,
    thresholds: () => DEFAULT_THRESHOLDS,
    ready: async () => {},
    reload: () => {},
  },
};
