# Design language

The portal is built to answer first and explain second. These rules keep every screen consistent; the values live as
tokens at the top of `src/styles.css`.

## Principles

1. **Answer first, evidence second, records last.** A screen opens with one sentence and a few figures. Charts and
   breakdowns come next; rows come last, folded until asked for.
2. **One main thing per screen height.** Detail sits behind a tab or a click, not beside everything else.
3. **Whitespace instead of borders.** Sections are separated by space and a small numbered label (`01 · Over time`).
   A boxed surface marks content that works as one unit, such as a chart or a list.
4. **Colour means data or state.** The interface is black and white. Series colours identify data; green, amber and
   red mean a state and always come with words.
5. **Ask and search are always one key away** (Cmd-K / Ctrl-K).
6. **Every click lands in the URL**, so Back, a reload and a shared link restore the view.

## Tokens

| Token                                    | Use                                                                    |
| ---------------------------------------- | ---------------------------------------------------------------------- |
| `--fs-2xs` … `--fs-hero`                 | The type scale, 11 px to 56 px. Components use these, not pixel sizes. |
| `--fw-regular` … `--fw-display`          | Weights 400 to 700. A brand font without 700 uses its boldest weight.  |
| `--tracking-*`                           | Tight tracking for headings and figures; wide for mono labels.         |
| `--sp-1` … `--sp-8`                      | Spacing, 4 px to 64 px.                                                |
| `--r-sm`, `--r-md`, `--r-lg`, `--r-pill` | Radii: controls, menus, cards, pills.                                  |
| `--s1` … `--s8`                          | Series colours, in a fixed order, checked for colour-blind separation. |

Shared classes: `.eyebrow` (mono label above a section), `.figure` (a headline number), `.page-lead`, and the dashboard
layout `.dash`, `.scope`, `.answer`, `.block`, `.block-head`, `.surface`.

## Series colours

The eight series colours are a validated categorical palette, with their own steps for the dark theme. Neighbouring
series stay apart for the common kinds of colour blindness, and in the dark theme every colour has at least 3:1
contrast with the chart surface. In the light theme four of them are lighter than that, so charts name their series in a legend,
tooltips and table views. A ninth series is never a new colour; it folds into "Other".

Branding changes the accent and the fonts, not the series colours. See [branding.md](branding.md).
