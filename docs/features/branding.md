# Branding

Whoever installs daph can give it their own name, logo, accent color and fonts. They do it in the delivered portal (the
release tarball or the built files), not in this repository. Nothing is rebuilt: the portal reads the `brand` section of
`config.json` each time it starts.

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

In the Docker stack, set the `BRAND_*` settings in `.env` instead: they write this section and also brand the Keycloak
sign-in page.

Every key is optional. Without a `brand` section the portal looks like daph. A complete sample is in
[`docs/examples/config.acne-corp.json`](../examples/config.acne-corp.json).

## closr

The real-estate portal is sold as **closr**. Its brand is in [`docs/examples/closr/`](../examples/closr/): a house mark
in daph's style (`logo.svg`, `logo-dark.svg`, `favicon.svg`), with
[`docs/examples/config.closr.json`](../examples/config.closr.json) as the matching `brand` section. The logo is the mark
alone; `name` writes "closr" next to it in the interface font, as daph's chip mark and wordmark do.

In the Docker stack, copy the three SVGs into `brand/` and set:

```
BRAND_NAME=closr
BRAND_LOGO=logo.svg
BRAND_LOGO_DARK=logo-dark.svg
BRAND_FAVICON=favicon.svg
```

## Keys

| Key          | Meaning                                                                                                                                                          |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`       | The portal's name, in the top bar, the browser tab, the license pages, the usage page, the AI model settings and exported reports. Without it, those say "daph". |
| `logo`       | An image that replaces the daph chip mark in the top bar. With `name` set, the name is written next to it.                                                       |
| `logoDark`   | The logo for the dark theme. Without it, `logo` is used in both themes.                                                                                          |
| `favicon`    | The browser tab icon.                                                                                                                                            |
| `accent`     | The interface highlight color, black by default. It colors primary buttons, picked options, the user's avatar and chat messages, and run progress bars.          |
| `accentDark` | The accent in the dark theme. Without it, `accent` is used in both themes.                                                                                       |
| `font`       | Replaces the interface font.                                                                                                                                     |
| `monoFont`   | Replaces the data font: values, names, ids, times and chart axes.                                                                                                |

A font is `{ "family": "...", "src": "..." }` or `{ "family": "...", "css": "..." }`:

- `family` is the font's name and is required.
- `src` is a font file in the delivered portal; `.woff2` is best.
- `css` is a stylesheet that declares the font, for example a hosted font link.
- With only `family`, the font must already be installed on the users' computers.

## Limits

- File names and ids keep "daph": the license file is `daph.lic` and the license product is `daph`.
- Chart and data series colors are not branded. The accent never colors a chart.
- Error, success and focus colors keep their meaning: red, green and blue.
- Light, dark and system themes work with the brand, which applies to both.

## When something is wrong

A broken brand never stops the portal. Each problem is written to the browser console, starting with `config.json
brand`:

- an `accent` that is not a CSS color is ignored and the default black is used;
- a font that did not load falls back to the system font;
- a logo or favicon path that does not exist shows as a missing image.

Paths are relative to `index.html`.
