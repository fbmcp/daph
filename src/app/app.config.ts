// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  provideHttpClient,
  withFetch,
  withInterceptors,
  HttpInterceptorFn,
} from '@angular/common/http';
import {
  ApplicationConfig,
  EnvironmentProviders,
  Provider,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import {
  authInterceptor,
  LogLevel,
  provideAuth,
  withAppInitializerAuthCheck,
} from 'angular-auth-oidc-client';
import { provideApiConfiguration } from './api/generated/api-configuration';
import { routes } from './app.routes';
import { PORTAL_CONFIG, PortalConfig } from './core/config';
import { mockInterceptor } from './mock/mock-interceptor';

export function appConfig(config: PortalConfig): ApplicationConfig {
  const interceptors: HttpInterceptorFn[] = config.mock ? [mockInterceptor] : [authInterceptor()];
  const auth: (Provider | EnvironmentProviders)[] = config.mock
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
      provideRouter(
        routes,
        withComponentInputBinding(),
        withInMemoryScrolling({ scrollPositionRestoration: 'top' }),
      ),
      provideHttpClient(withFetch(), withInterceptors(interceptors)),
      { provide: PORTAL_CONFIG, useValue: config },
      provideApiConfiguration(config.apiUrl),
      ...auth,
    ],
  };
}
