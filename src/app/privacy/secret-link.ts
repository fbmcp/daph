// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

/** The secret of a link in an email. It is taken out of the address, so it does not stay there or in the history. */
export function secretOfLink(): string {
  const secret = inject(ActivatedRoute).snapshot.fragment ?? '';
  if (secret) void inject(Router).navigate([], { replaceUrl: true });
  return secret;
}
