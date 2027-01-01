// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ViewportScroller } from '@angular/common';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
  provideEnvironmentInitializer,
} from '@angular/core';
import {
  NavigationEnd,
  provideRouter,
  Router,
  TitleStrategy,
  withComponentInputBinding,
} from '@angular/router';
import { provideApiConfiguration } from './api/generated/api-configuration';
import { routes } from './app.routes';
import { BrandTitleStrategy } from './core/brand-title';
import { PORTAL_CONFIG, PortalConfig } from './core/config';
import { Session, sessionInterceptor } from './core/session';
import { licenseInterceptor } from './license/license-guard';

export function appConfig(config: PortalConfig): ApplicationConfig {
  return {
    providers: [
      provideBrowserGlobalErrorListeners(),
      provideRouter(routes, withComponentInputBinding()),
      { provide: TitleStrategy, useClass: BrandTitleStrategy },
      // Scroll to top only when switching routes; query-param changes on the same page keep scroll position.
      provideEnvironmentInitializer(() => {
        const router = inject(Router);
        const scroller = inject(ViewportScroller);
        let lastPath: string | null = null;
        router.events.subscribe((e) => {
          if (!(e instanceof NavigationEnd)) return;
          const path = e.urlAfterRedirects.split(/[?#]/)[0];
          if (lastPath !== null && path !== lastPath) scroller.scrollToPosition([0, 0]);
          lastPath = path;
        });
      }),
      // licenseInterceptor first: it sees fbmcp-c's 402.
      provideHttpClient(withFetch(), withInterceptors([licenseInterceptor, sessionInterceptor])),
      { provide: PORTAL_CONFIG, useValue: config },
      provideApiConfiguration(config.apiUrl),
      // Whether there is a session is known before the first page.
      provideAppInitializer(() => inject(Session).begin()),
    ],
  };
}
