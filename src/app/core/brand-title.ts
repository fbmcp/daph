// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { brandTitle } from './brand';
import { PORTAL_CONFIG } from './config';

/** Route titles end in "daph"; with a brand name in config.json they end in that name instead. */
@Injectable()
export class BrandTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly name = inject(PORTAL_CONFIG).brand.name;

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const t = this.buildTitle(snapshot);
    if (t !== undefined) this.title.setTitle(brandTitle(t, this.name));
  }
}
