// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ViewportScroller } from '@angular/common';
import {
  provideHttpClient,
  withFetch,
  withInterceptors,
  HttpInterceptorFn,
} from '@angular/common/http';
import {
  ApplicationConfig,
  EnvironmentProviders,
  inject,
  Provider,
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
import {
  authInterceptor,
  LogLevel,
  provideAuth,
  withAppInitializerAuthCheck,
} from 'angular-auth-oidc-client';
import { provideApiConfiguration } from './api/generated/api-configuration';
import { routes } from './app.routes';
import { BrandTitleStrategy } from './core/brand-title';
import { PORTAL_CONFIG, PortalConfig } from './core/config';
import { licenseInterceptor } from './license/license-guard';
import { MOCK_INTERCEPTOR } from './mock/mock-loader';

export function appConfig(config: PortalConfig): ApplicationConfig {
  // licenseInterceptor first: it sees fbmcp-c's 402, and the mock's.
  const useMock = DAPH_ALLOW_MOCK && config.mock;
  const interceptors: HttpInterceptorFn[] = [
    licenseInterceptor,
    ...(useMock && MOCK_INTERCEPTOR ? [MOCK_INTERCEPTOR] : [authInterceptor()]),
  ];
  const auth: (Provider | EnvironmentProviders)[] = useMock
    ? []
    : [
        provideAuth(
          {
            config: {
              authority: config.auth.authority,
              clientId: config.auth.clientId,
              redirectUrl: window.location.origin,
              postLogoutRedirectUri: window.location.origin,
              scope: 'openid profile offline_access',
              responseType: 'code',
              silentRenew: true,
              useRefreshToken: true,
              // The token goes only to fbmcp-c's operator API, never anywhere else.
              secureRoutes: [(config.apiUrl || window.location.origin) + '/api/'],
              logLevel: LogLevel.Warn,
            },
          },
          withAppInitializerAuthCheck(),
        ),
      ];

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
      provideHttpClient(withFetch(), withInterceptors(interceptors)),
      { provide: PORTAL_CONFIG, useValue: config },
      provideApiConfiguration(config.apiUrl),
      ...auth,
    ],
  };
}
