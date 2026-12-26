# Configuration and sign-in

## config.json

daph reads `config.json` from its own origin before Angular starts, so one build serves every deployment; only this
file changes.

```json
{
  "apiUrl": "https://fbmcp-c.example:5443",
  "assistUrl": "https://fbmcp-assist.example:5100",
  "authApiUrl": "https://fbmcp-a.example:5120",
  "crudUrl": "https://fbmcp-crud.example:5130",
  "auth": { "authority": "https://keycloak.example/realms/fbmcp", "clientId": "fbmcp-portal" }
}
```

| Key              | Meaning                                                                                                                                        |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `apiUrl`         | fbmcp-c's base URL, without `/api/v1`. Empty means the same origin, when fbmcp-c serves the portal.                                            |
| `assistUrl`      | fbmcp-assist's base URL, for AI mode. Empty means no AI mode. See [ai-mode.md](ai-mode.md).                                                    |
| `authApiUrl`     | fbmcp-a's base URL: the user's roles, and the realm's users for sharing.                                                                       |
| `crudUrl`        | fbmcp-crud's real-estate API, for the user's own houses, which Home and the menu are then about. Empty means none. See [houses.md](houses.md). |
| `auth.authority` | The Keycloak realm URL.                                                                                                                        |
| `auth.clientId`  | The public OIDC client. Defaults to `fbmcp-portal`.                                                                                            |
| `brand`          | Optional name, logo, accent color and fonts. See [branding.md](branding.md).                                                                   |

If `config.json` cannot be loaded, the page says the portal could not start, with the reason.

## Sign-in

The browser signs in with the authorization code flow and PKCE, scopes `openid profile`, and renews with refresh
tokens. The auth check runs when the app starts. Every route has the signed-in guard: a signed-out user starts the
Keycloak login. The guard keeps the address that was asked for, and after the login the portal opens it again, so a
link to a dashboard still lands on that dashboard.

Until the user is signed in, daph draws no top bar and starts none of its own reads (the workflows, the user's roles,
the live stream, the active runs), so a signed-out visit sends no request that would be refused.

The user's name in the top bar comes from fbmcp-a. Clicking it opens the account menu: the name, the theme (Auto, Light or Dark), Settings and Sign out.

## Where the token goes

- Only to URLs under the operator API and fbmcp-a, to fbmcp-assist, and to fbmcp-crud's `/api/`. No other host ever
  gets it. The portal client adds the `fbmcp-crud` audience to the token, so fbmcp-crud accepts it.
- The event streams send it in the `Authorization` header, never in the URL.
- daph keeps nothing about the token in storage or logs. The only key it writes is the theme.

## Roles

fbmcp-c decides what each user may do, and daph shows its answers. Starting, cancelling and retrying runs and saving
workflows need the operator role; enabling and disabling agents needs the admin role. A 403 becomes a plain message.
