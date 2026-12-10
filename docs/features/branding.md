# Branding

Whoever installs daph can give it their own name, logo, accent color and fonts.
They do it in the delivered portal (the release tarball, or `dist/daph/browser`), not in this repository.
Nothing is rebuilt: the portal reads the `brand` section of `config.json` each time it starts (`src/app/core/brand.ts`).

## Steps

1. Put the brand files in a folder next to `index.html`, for example `brand/`:

   ```
   daph/
     index.html
     config.json
     brand/
       logo.svg
       logo-dark.svg
       favicon.svg
       Inter.woff2
   ```

2. Add a `brand` section to `config.json`:

   ```json
   {
     "apiUrl": "",
     "auth": { "authority": "https://keycloak.example/realms/fbmcp", "clientId": "fbmcp-portal" },
     "brand": {
       "name": "Acme Ops",
       "logo": "brand/logo.svg",
       "logoDark": "brand/logo-dark.svg",
       "favicon": "brand/favicon.svg",
       "accent": "#16a34a",
       "accentDark": "#4ade80",
       "font": { "family": "Inter", "src": "brand/Inter.woff2" },
       "monoFont": {
         "family": "IBM Plex Mono",
         "css": "https://fonts.googleapis.com/css2?family=IBM+Plex+Mono&display=swap"
       }
     }
   }
   ```

3. Reload the portal. `config.json` is never cached, so the change shows at once.

In the Docker stack (`fbmcp-docker`), set the `BRAND_*` settings in `.env` instead: they write this section and also brand the Keycloak sign-in page. See the Branding section of `fbmcp-docker/README.md`.

Every key is optional. Without a `brand` section the portal looks like daph.

A complete sample is in [`docs/examples/config.acne-corp.json`](../examples/config.acne-corp.json): a portal named ACNE CORP, with a dark green accent and the Sora font.

## Keys

| Key          | Meaning                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`       | The portal's name. It replaces "daph" everywhere the portal shows it: the top bar (next to the chip mark, or next to `logo`), the browser tab ("Workspaces · Acme Ops"), the home link's screen-reader label, the license pages, the license banner and the AI model settings. When the logo already shows the name, leave `name` out: the top bar then shows only the logo, and the rest keeps "daph". |
| `logo`       | An image (SVG or PNG) that replaces the daph chip mark in the top bar. It is shown 28px high and at most 200px wide. With `name` set, the name is written next to it.                                                                                                                                                                                                                                   |
| `logoDark`   | The logo for the dark theme. Without it, `logo` is used in both themes.                                                                                                                                                                                                                                                                                                                                 |
| `favicon`    | The browser tab icon.                                                                                                                                                                                                                                                                                                                                                                                   |
| `accent`     | The interface highlight color, black by default. It colors primary buttons, the picked option of every toggle, the user's avatar, the user's AI chat messages and run progress bars. Any CSS color works: `#16a34a`, `rgb(22 163 74)`, `green`. The text on it turns white or black by itself, whichever reads better.                                                                                  |
| `accentDark` | The accent in the dark theme. Without it, `accent` is used in both themes. A lighter shade usually reads better on the dark background.                                                                                                                                                                                                                                                                 |
| `font`       | Replaces Outfit, the font of the interface (labels, buttons, headings).                                                                                                                                                                                                                                                                                                                                 |
| `monoFont`   | Replaces JetBrains Mono, the font of data (values, names, ids, times, chart axes). A monospaced font keeps numbers aligned in tables.                                                                                                                                                                                                                                                                   |

A font is `{ "family": "...", "src": "..." }` or `{ "family": "...", "css": "..." }`:

- `family` is the font's name. It is required.
- `src` is a font file in the delivered portal (`.woff2` is best). The portal declares it for every weight, so a variable font covers bold too.
- `css` is a stylesheet that declares the font itself, for example a Google Fonts link. Use it for hosted fonts or fonts with separate files per weight.
- With only `family`, the font must already be installed on the users' computers.

## What stays

- File names and ids keep "daph": the license file is still `daph.lic`, and the license upload still sends the product `daph`, because fbmcp-c knows the portal by that id.
- Chart and data series colors stay as they are. Color in daph is reserved for data, so the accent never colors a chart.
- Error, success and focus colors stay red, green and blue, because they carry meaning.
- Light, dark and system themes work as before; the brand applies to both.

## When something is wrong

A broken brand never stops the portal. Each problem is written to the browser console (F12), starting with `config.json brand`:

- an `accent` that is not a CSS color is ignored, and the default black is used;
- a font that did not load falls back to the system font.

A logo or favicon path that does not exist shows as a missing image. Paths are relative to `index.html`.

## How it works

`src/main.ts` calls `applyBrand` after `config.json` is loaded and before Angular starts.
It adds one `<style>` element that overrides the `--accent`, `--accent-fg`, `--ub-font` and `--ub-mono` tokens of `src/styles.css`, and a `<link>` for each font stylesheet.
It waits up to 1.5 s for the fonts, so the first screen and the charts already use them.
The top bar (`src/app/app.ts`) shows the logo images when `brand.logo` is set, followed by `brand.name` if there is one; without a logo it shows the chip mark with `brand.name` (or "daph") as the wordmark (`src/app/ui/brand-logo.ts`), and `core/brand-title.ts` puts `brand.name` in the route titles.
Every other text that names the portal uses `portalName` from `core/brand.ts`, which is `brand.name` or "daph". A new mention of the portal in the interface should use it too.
