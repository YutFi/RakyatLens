# RakyatLens: Style guide

Files: `public/rl/tokens.css` (values), `public/rl/components.css` (shared pieces), `public/rl/icons.svg` (icons),
`public/brand/` (logos and app icons). Live preview with working switches: open `public/rl/styleguide.html` from any
static server (for example `cd public && python3 -m http.server`, then `/rl/styleguide.html`).
All class and variable names start with `rl-` / `--rl-` so they cannot clash with the original dashboard's CSS.

## 1. Direction

Modern, calm, glossy in the way recent iPhone interfaces are: frosted-glass bars, soft highlights across the top of surfaces, rounded shapes, smooth short motion. Colours are the blue, red and yellow of the Malaysian flag (colours only; see section 3).
It must read as a consumer app, not a statistics site. The owner's rules: user friendly, not over-complicated, not redundant.
In practice: one idea per card, one primary action per screen, no repeated numbers, no decoration that does not help.

## 2. Logo

A yellow lens ring with a red handle and three rising white bars inside, on a glossy flag-blue tile. Original artwork; it does not use any government emblem, flag
element, or the original site's branding. Wordmark: "Rakyat" in deep blue (cream on dark) plus "Lens" in red (yellow on dark), Inter SemiBold drawn as outlines.

| File | Use |
|---|---|
| `brand/logo-mark.svg` | App tile, avatars |
| `brand/logo-horizontal.svg` / `-dark.svg` | Headers on light / dark backgrounds |
| `brand/favicon.svg`, `favicon-32.png` | Browser tab (thicker strokes for small sizes) |
| `brand/icon-192.png`, `icon-512.png` | Manifest icons, purpose `any` |
| `brand/icon-maskable.svg`, `icon-maskable-512.png` | Manifest icon, purpose `maskable` (artwork inside the central 80%) |
| `brand/apple-touch-icon.png` | iOS home screen (full-bleed; iOS rounds the corners) |
| `brand/og-image.png` | Link previews (1200 x 630) |

Rules: keep clear space of at least half the mark's width; do not recolour, stretch, add shadows or put it on a busy photo;
the dark lockup has a thin light outline so the blue tile stays visible on dark surfaces. Always call the app "RakyatLens", one word.
Where the app might be mistaken for an official source, add "Independent. Not a government service." (Settings > About, social card).

To regenerate: `python3 tools/brand/make_wordmark.py <Inter-SemiBold.otf> | python3 tools/brand/build_logos.py`, then `node tools/brand/build_icons.mjs`.

## 3. Colour

| Role | Light | Dark |
|---|---|---|
| Page background `--rl-bg` | warm cream `#f8f6f1` | deep blue-black `#070a1c` |
| Card surface `--rl-surface` | `#fffefb` | `#0f1431` |
| Sunken / input `--rl-surface-2` | `#f0ede6` | `#171d45` |
| Text `--rl-text` | deep blue ink `#0d1233` | warm white `#f4f1ea` |
| Secondary / hint text | `#474b63` / `#5a5c72` | `#c0c4dc` / `#9298bb` |
| Primary (links, buttons, active tab) | blue `#1a2fa8` | light blue `#8ea6ff` |
| Hero card (the one big answer) | blue gradient `#1a2fa8` to `#010066`, yellow accents | `#2434b0` to `#0a1163` |
| Highlight on the hero card | flag yellow `#ffcc00` | same |

**The palette comes from the Malaysian flag, as colours only.** Blue is the main colour (flag blue `#010066` for the deepest tone), yellow (`#ffcc00`) is the highlight, red (`#c8161d`, `#ff3b3f`) is a small accent in the logo and for official warnings. White and warm cream carry the surfaces. The app does not use the flag, the crescent and star, the stripes, or any official emblem, and must not be arranged so it reads as the flag or as an official service. There is no green anywhere in the palette.

Brand palette in tokens: blue 950/900/800/700/400, red 700/600/500, yellow 400/300, cream 50/100/200 (raw `--rl-blue-*` etc.). Components use only the
semantic tokens, so dark mode needs no extra rules. Red is not used for body text or large areas; yellow is not used for text on light surfaces (it fails contrast), only on blue or dark areas.
Dark mode uses deep blue-black rather than pure black, so cream text and the light-blue primary stay soft.

**Data status chips** (always icon + word, never colour alone): Live (radio, blue), Latest (check, pale blue), Historical (history, grey),
Estimate (calculator, yellow), Official warning (triangle-alert, red), Not available (dashed outline). They map to the status values in ARCHITECTURE.md.

**Contrast.** Run `node tools/brand/check_contrast.mjs` after any colour change. It checks 116 pairs in both themes: all text at 4.5:1 or better
(including text on glass over each background glow, on cards with their gloss, on the top of a button, and on the hero card's lightest corner with gloss and yellow glow), focus ring and input edges at 3:1 or better.
Last run: all pass. This is a calculation from the token values; screen testing on real devices is Stage 6.

## 4. Type

System font stack (`system-ui`, San Francisco on Apple devices, Roboto on Android). No web font is downloaded: faster, offline-safe, no new CSP host.
Sizes: 13 px captions and source lines (the minimum), 15 secondary, 17 body, 20 card titles, fluid 24 to 30 screen titles, fluid 32 to 44 for the one big number.
Body line height 1.5. Numbers use tabular figures. Write short sentences; a card has at most one plain-language sentence plus its source line.
Malay text runs longer than English: leave room in buttons and tabs (labels may wrap to two lines) and test every screen in BM.

## 5. Shape, space, depth

- 4 px spacing scale (`--rl-space-1` to `-7`). Cards 20 px radius, hero and sheets 28 px, buttons and chips fully round.
- Minimum tap target 48 x 48 px (`--rl-touch`); keep 8 px between targets.
- Depth is soft: a faint shadow plus a 1 px top highlight (`--rl-glass-shine`). No hard borders on cards, no heavy shadows.
- Reading column is 40 rem wide, centred, so tablets and desktops look intentional.

## 6. Glass (the "iOS" look) with a fast fallback

`.rl-glass` makes a frosted surface: translucent fill, `backdrop-filter` blur and saturation, a bright inner edge. It is used on **at most three layers at a time**: the header, the tab bar and one open sheet. Never on list cards (blur is costly on slow phones).

It switches itself off, leaving a solid surface, when any of these is true:

1. the browser has no `backdrop-filter`;
2. the device asks for reduced transparency or more contrast;
3. the user turns on **Simple look** (`<html data-glass="off">`, saved as `rl.glass`).

The faint blue, red and yellow glow behind the page (`--rl-glow`) is what gives the glass something to blur.

**Gloss.** To get the polished iOS finish without extra weight, three surfaces carry a soft white highlight band across their top half (a CSS gradient, no images): the hero card (`--rl-gloss-hero`), primary buttons (`--rl-gloss-btn`) and ordinary cards (`--rl-gloss-card`, very faint in dark mode). Each also has a 1 px light top edge. Gloss is decoration only: text contrast is checked against the glossed colour, and it stays on when blur is off because it is just a gradient.
If the app feels slow on a device, Simple look removes all blur at once.

## 7. Controls every screen needs

- **Language switch**, a two-button segmented control `EN | BM`. It shows both languages and marks the current one; the group label is bilingual ("Language / Bahasa"); each button carries its own `lang`. Sets `<html lang>`, saves `rl.lang`, updates text immediately without reload. On first visit use the browser language if it is Malay, else English.
- **Theme switch**, Auto / Light / Dark (sun-moon, sun, moon). Auto follows the system. Sets `<html data-theme>`, saves `rl.theme`.
- Reference wiring: `public/rl/styleguide.js`. A missing translation key shows as `[key]` in review builds instead of silently showing English.

## 8. Motion

Four moves, all short and small:

| Move | Class | Duration | Use |
|---|---|---|---|
| Rise | `.rl-rise` (+ `.rl-delay-1..6`) | 360 ms, ease-out | Cards arrive one after another on a screen (max 6 steps of 45 ms) |
| Fade | `.rl-view-enter` | 220 ms | New tab content |
| Press | built into buttons and tabs | 120 ms | Scale to 0.95 to 0.97 on tap |
| Slide up | `.rl-sheet-enter` | 360 ms | Bottom sheets |

Plus a slow pulse on the "Live" chip and a shimmer on loading skeletons. Nothing else loops. With `prefers-reduced-motion: reduce`, durations
and delays become zero, the pulse and shimmer stop, and press scaling is removed; every state change still happens, it just does not move.
Do not animate layout properties on large lists, and do not use motion to carry meaning.

## 9. Icons

Lucide (ISC licence), self-hosted as one sprite of the 43 icons in use. Usage:
`<svg class="rl-icon" aria-hidden="true"><use href="/rl/icons.svg#fuel"/></svg>` next to a visible text label. An icon-only button needs a visually hidden label (`.rl-sr-only`).
To add an icon: add its name to `tools/brand/build_icon_sprite.py`, run it, commit the sprite. Do not use another icon set.

## 10. Accessibility checklist for every new screen

- Contrast per section 3; no information by colour alone.
- Visible focus ring on everything focusable (`:focus-visible`, 3 px: blue in light mode, yellow in dark mode and on the hero card).
- Landmarks (`header`, `main`, `nav`), one `h1`, headings in order; `aria-pressed` on toggle buttons, `aria-current="page"` on the active tab.
- Works at 200% zoom and in BM; no text smaller than 13 px; input font 16 px or larger so iOS does not zoom.
- Respects reduced motion, reduced transparency and dark mode without extra code (use the tokens).
- No inline scripts, inline event handlers or inline `style=` attributes (the Content Security Policy forbids them); use classes.

## 11. Do and do not

| Do | Do not |
|---|---|
| Lead with the answer sentence, then the number, then the source line | Open with a chart |
| One hero card on Home, then a short list of plain cards | Stack many cards of equal weight |
| Show the data status chip next to any number that is not plainly current | Show a stale number as if current |
| Use the tokens | Hard-code a hex value or a duration |
| Offer "How is this worked out?" as a quiet button | Explain everything up front |
