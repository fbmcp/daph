# Configuration and sign-in

## config.json

daph reads `config.json` from its own origin before Angular starts (`src/main.ts`, `src/app/core/config.ts:26`).
So one build serves every deployment; only this file changes.

```json
{
  "apiUrl": "https://fbmcp-c.example:5443",
  "assistUrl": "https://fbmcp-assist.example:5100",
  "authApiUrl": "https://fbmcp-a.example:5120",
  "auth": { "authority": "https://keycloak.example/realms/fbmcp", "clientId": "fbmcp-portal" }
}
```

| Key | Meaning |
|---|---|
| `apiUrl` | fbmcp-c's base URL, without `/api/v1`. Empty means the same origin, which is the case when fbmcp-c serves the portal through `Portal:Path`. Trailing slashes are removed. |
| `assistUrl` | fbmcp-assist's base URL, for AI mode. Empty means no AI mode. Trailing slashes are removed. daph sends it the same access token; the token's audience must include `fbmcp-assist`. See [ai-mode.md](ai-mode.md). |
| `authApiUrl` | fbmcp-a's base URL: the user's roles and the users of the realm for the share dialog. Empty means no address, and the role-gated screens report a failed call. |
| `auth.authority` | The Keycloak realm URL. |
| `auth.clientId` | The public OIDC client. Defaults to `fbmcp-portal`. |
| `brand` | Optional name, logo, accent color and fonts of the customer. See [branding.md](branding.md). |

If `config.json` cannot be loaded, the page shows "The portal could not start" with the reason.

## Sign-in

`app.config.ts` sets up `angular-auth-oidc-client`:

- Authorization code flow with PKCE (`responseType: 'code'`), scopes `openid profile`. No `offline_access`: the refresh token ends with the Keycloak session (at most 10 hours, 30 minutes idle), so a stolen one is not valid for long.
- Silent renew with refresh tokens.
- The auth check runs when the app starts (`withAppInitializerAuthCheck`).
- Every route has the `signedIn` guard (`core/auth.ts:11`). If the user is not signed in, it starts the Keycloak login.
- The user's name in the top bar comes from fbmcp-a's `GET /v1/me`. Clicking it opens a small menu with the name and Sign out (`app.ts`).

## Where the token goes

- The OIDC interceptor adds the token only to URLs under `secureRoutes`: `<apiUrl or origin>/api/` and
  `<authApiUrl>/v1/` (`app.config.ts:48`). No other host ever gets it.
- The event streams send it in the `Authorization` header from `fetch`, never in the URL (`core/sse.ts:80`).
- daph itself writes nothing about the token to `localStorage` or logs. The only key it writes is `daph.theme`.

## Roles

fbmcp-c decides what each user may do. daph shows its answers: starting, cancelling and retrying runs and saving
workflows need the operator role; enabling and disabling agents needs the admin role. A 403 becomes a plain message.
