# App Shell, Command Bar, Branding, Theming, and Kiosk Mode

## 1. Application Shell (`src/app/app.ts`, `src/app/app.bloc.ts`)

`App` (`AppBloc`) renders the sticky top header, `LicenseBanner`, `CommandBar`, and `<router-outlet>`.
- Before authentication settles (`AuthState.signedIn() === false`), the shell hides the header and delays background services (`SandboxService.check()`, `ActiveRunsService.watch()`).
- In standard mode, the top bar displays the brand mark/logo, `WorkspaceSwitcher`, `Home` / `Boards` / `Reports` links, `CommandTrigger`, live `Ingesting` indicator, and the account menu (avatar initials, theme switcher, `Settings`, `Runs` and `Administration` for those who may open them, `Sign out`).
- In own-houses mode (`crudUrl !== ''`), the top bar displays `Home` / `Houses` / `Calendar` / `Financials` / `Tasks` / `Messages` (when `messagesUrl` is set) / `Reviews`, a separate `Market` button, and `CommandTrigger`. Whoever helps with the houses of others also gets `My work`, with the number of changes they have not seen. Somebody who does only that gets `My work` and `My own houses`, and no market, boards or reports.
- Signing out clears stored chat history (`forgetChat()`) and ends the session at the gateway (`Session.signOut()`).

## 2. Command Bar (`src/app/shell/command-bar.ts`, `command-bar.bloc.ts`)

Opened by clicking `CommandTrigger` in the top bar or pressing `Cmd+K` (macOS/iOS) / `Ctrl+K` (other platforms):
- Rendered at the app root outside the blurred sticky header so fixed positioning works reliably.
- Searches workspaces, custom boards, own-houses pages (when `crudUrl` is set), and the settings and administration pages the user may open (using `mySettings` and `administrationGroups`).

## 3. Runtime Branding (`src/app/core/brand.ts`, `src/app/core/brand-title.ts`)

Configured in `/config.json` under `brand` with no rebuild required. `brand` accepts either a built-in preset name string (e.g. `"brand": "closr"`) or an object with an optional `preset` key plus per-field overrides:
- `preset`: Selects one of the five built-in vertical presets (`BRAND_PRESETS`, matched case-insensitively by brand name or domain alias via `resolveBrandPreset()`). Any non-empty field in the `brand` object overrides the preset default. Bundled SVG marks live under `public/brands/<preset>/` (`logo.svg`, `logo-dark.svg`, `favicon.svg`):

| Preset | Aliases | Portal Name | Light Accent | Dark Accent | Bundled Assets |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `prehead` | `monitoring` | `prehead` | `#b45309` | `#f59e0b` | `brands/prehead/` |
| `closr` | `real-estate`, `real_estate`, `realestate` | `closr` | `#166534` | `#4ade80` | `brands/closr/` |
| `stayd` | `hotels`, `hotel` | `stayd` | `#0f766e` | `#2dd4bf` | `brands/stayd/` |
| `nautes` | `financials`, `financial` | `nautes` | `#1d4ed8` | `#60a5fa` | `brands/nautes/` |
| `scholasticos` | `scholastic`, `schools`, `school` | `scholasticOS` | `#4f46e5` | `#818cf8` | `brands/scholasticos/` |

- `name`: Replaces `"daph"` in the top-bar wordmark, ARIA labels, and browser tab titles (`BrandTitleStrategy`).
- `logo` / `logoDark`: Replaces the default `BrandLogo` SVG mark (`src/app/ui/brand-logo.ts`) for light and dark themes.
- `favicon`: Updates `<link rel="icon">` in `document.head`.
- `accent` / `accentDark`: Validated via `CSS.supports('color', value)`, normalized to `#rrggbb` via canvas, and paired with automatic WCAG relative-luminance foreground text contrast (`#0a0a0a` or `#fafafa` via `textOn()`). Overrides `--accent` and `--accent-fg` in `html:root`.
- `font` / `monoFont`: Replaces default `@fontsource-variable/outfit` (`--ub-font`) and `@fontsource-variable/jetbrains-mono` (`--ub-mono`) via `@font-face` (`src`) or external stylesheet (`css`), awaited up to 1500 ms before Angular mounts.

## 4. Theming (`src/app/core/theme.ts`, `src/index.html`)

- Supports three choices: `system` (Auto), `light`, and `dark`, persisted in `localStorage` under `daph.theme`.
- An inline `<script>` in `src/index.html` applies `document.documentElement.dataset.theme` before first paint to avoid flashing.
- `ThemeService.revision` increments whenever the user switches themes or `prefers-color-scheme: dark` changes, signaling Canvas/uPlot charts to redraw with updated CSS custom properties (`token(name)`).

## 5. Adaptive Terminology (`src/app/core/words.ts`)

The `WORDS` injection token provides portal vocabulary tailored to the deployment mode:
- Standard mode: `workspace`, `workflow`, `run`, `agent`, `Set up data ingestion`, `sandbox`.
- Own-houses mode: `market`, `data source`, `update`, `connection`, `Add a data source`, `test area`.

## 6. Kiosk Mode (`src/app/core/kiosk.ts`)

Triggered via URL query parameters (`?kiosk=1`, `kiosk=true`, `kiosk=on`, or bare `?kiosk`):
- Adds `.kiosk` to `<app-root>`, hides the top header, `LicenseBanner`, and `CommandBar`, removes max-width constraints on `<main>`, and keeps state across reloads.
- Supports `?rotate=<seconds>` (minimum `MIN_ROTATE_SECONDS = 10`) on Custom Boards to cycle automatically through dashboards.
