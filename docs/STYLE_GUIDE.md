# RakyatLens: Style guide

Files: `public/rl/tokens.css` (values), `public/rl/components.css` (shared pieces), `public/rl/icons.svg` (icons),
`public/brand/` (logos and app icons). Live preview with working switches: open `public/rl/styleguide.html` from any
static server (for example `cd public && python3 -m http.server`, then `/rl/styleguide.html`).
All class and variable names start with `rl-` / `--rl-` so they cannot clash with the original dashboard's CSS.

## 1. Direction

Modern, calm and layered, in the spirit of recent iPhone interfaces: translucent glass bars that float above the content, big rounded
shapes, deep soft shadows, a luminous colour gradient on the one hero card, large bold titles, rounded numerals, and short springy motion.
It must read as a consumer app, not a statistics site. The owner's rules: user friendly, not over-complicated, not redundant.
In practice: one idea per card, one primary action per screen, no repeated numbers, no decoration that does not help.
Colours are modern, lighter relatives of the Malaysian flag's blue, red and yellow (colours only; see section 3).

## 2. Logo

**The mark is a person whose head is a geometric aperture lens.** A clean, symmetrical head-and-shoulders figure in soft white-to-lavender that runs off the bottom of the tile like an avatar.
The head is a camera-style lens: a concentric white ring around a disc cut into six iris blades, with the opening in the middle left as negative space and a sunny-yellow four-point star (the
focus point, "the useful insight") inside it. The "Rakyat" (the people) is the figure; the "Lens" is the head. It sits on a rounded tile with a blue-to-indigo gradient, a warm coral glow in the
bottom-right corner, a soft highlight top-left and a thin light rim. It is original, deliberately generic artwork: no government emblem, no flag elements, no real person or existing mascot,
and nothing from the original site. The figure has no face, hair, gender or skin colour, so every user can see themselves in it. The wordmark is "Rakyat" in deep indigo (cream on dark) plus
"Lens" in coral red (sunny yellow on dark), Inter SemiBold drawn as outlines. An earlier cute-character version of the mark is in the git history (commit `1b4e11c`) if it is wanted back.

| File | Use |
|---|---|
| `brand/logo-mark.svg` | App tile, avatars |
| `brand/logo-horizontal.svg` / `-dark.svg` | Headers on light / dark backgrounds |
| `brand/favicon.svg`, `favicon-32.png` | Browser tab (thicker rim and blade gaps, bigger opening, for small sizes) |
| `brand/icon-192.png`, `icon-512.png` | Manifest icons, purpose `any` |
| `brand/icon-maskable.svg`, `icon-maskable-512.png` | Manifest icon, purpose `maskable` (artwork inside the central 80%) |
| `brand/apple-touch-icon.png` | iOS home screen (full-bleed; iOS rounds the corners) |
| `brand/og-image.png` | Link previews (1200 x 630) |

Rules: keep clear space of at least half the mark's width; do not recolour, stretch, rotate, outline or put it on a busy photo.
Always call the app "RakyatLens", one word. Where the app might be mistaken for an official source, add "Independent. Not a government service."
(Settings > About, social card). At 16 px the star disappears and you see a person with a round lens for a head: that is expected.

To regenerate: `python3 tools/brand/make_wordmark.py <Inter-SemiBold.otf> | python3 tools/brand/build_logos.py`, then `node tools/brand/build_icons.mjs`.

## 3. Colour

| Role | Light | Dark |
|---|---|---|
| Page background `--rl-bg` | warm off-white `#f7f5f1` | blue-black `#05070f` |
| Card surface `--rl-surface` | white `#ffffff` | `#0e1224` |
| Sunken / input `--rl-surface-2` | `#eeebe5` | `#161b36` |
| Text `--rl-text` | deep indigo ink `#0b1030` | warm white `#f5f3ee` |
| Secondary / hint text | `#454a66` / `#5b5f78` | `#c3c7de` / `#959bbd` |
| Primary (links, active tab) | blue `#2336c9` | light blue `#8da2ff` |
| Primary button | gradient `#3d56e8` to `#2336c9`, white text | `#b3c1ff` to `#8da2ff`, dark text |
| Hero card | blue gradient `#2b3fd1` to `#0e1260`, coral and yellow glows | `#2f41d4` to `#0d1166` |
| Accent | coral `#ff5a64` (logo, small highlights) and sunny yellow `#ffc93c` (on blue areas) | same |

**Where the colours come from.** They are modern, brighter relatives of the Malaysian flag's blue, red and yellow: electric blue and deep indigo
instead of the flag's heavy royal blue, coral instead of pure red, sunny amber instead of pure yellow. Colours only: the app does not use the flag,
the crescent and star, the stripes or any official emblem, and must not be arranged so it reads as the flag or as an official service. There is no
green anywhere in the palette.

Brand palette in tokens: indigo 950/900/700, blue 600/500/300, coral 600/500, sun 500/300, cream 50/100/200 (raw `--rl-indigo-*` etc.). Components use only the
semantic tokens, so dark mode needs no extra rules. Coral is not used for body text or large areas; yellow is never text on a light surface
(it fails contrast), only on blue or dark areas. Dark mode is blue-black, not pure black, so cream text and the light-blue primary stay soft.

**Data status chips** (always icon + word, never colour alone): Live (radio, blue), Latest (check, pale blue), Historical (history, grey),
Estimate (calculator, yellow), Official warning (triangle-alert, red), Not available (dashed outline). They map to the status values in ARCHITECTURE.md.

**Contrast.** Run `node tools/brand/check_contrast.mjs` after any colour change. It checks 150 pairs in both themes: all text at 4.5:1 or better
(including text on glass over each background glow, on cards with their gloss, on the active-tab bubble, on the top of the primary button, and on the
hero card's lightest corner with each glow), focus ring and input edges at 3:1 or better. Last run: all pass. This is a calculation from the token
values; the style guide's tab-bar demo deliberately puts saturated bars behind the glass, which real screens will not. Real-device checks are Stage 6.

## 4. Type

System font stack (`system-ui`: San Francisco on Apple devices, Roboto on Android). Big numbers use `ui-rounded` (SF Pro Rounded) where available, for a friendlier
look, and fall back to the normal system font elsewhere. No web font is downloaded: faster, offline-safe, no new CSP host.
Sizes: 13 px captions and source lines (the minimum), 15 secondary, 17 body, 21 card titles, fluid 30 to 36 for the large screen title (heavy weight, tight tracking, like an iOS
large title), fluid 44 to 56 for the one big number on a card (heavy, tabular figures). Body line height 1.5.
Write short sentences; a card has at most one plain-language sentence plus its source line.
Malay text runs longer than English: leave room in buttons and tabs (labels may wrap to two lines) and test every screen in BM.

## 5. Shape, space, depth

- 4 px spacing scale (`--rl-space-1` to `-7`). Cards 28 px radius, hero and the floating tab bar 36 px, buttons, chips and fields fully round, icon tiles 10 px.
- Minimum tap target 48 x 48 px (`--rl-touch`); primary buttons and fields are 52 to 56 px tall. Keep 8 px between targets.
- Depth is layered: a faint 1 px top highlight, a tight shadow and a wide soft shadow on cards; the hero card also gets a blue-tinted shadow so it looks lit from within. No hard borders as decoration.
- The tab bar **floats**: a rounded capsule inset 12 px from the screen edges and the bottom safe area, with the active tab shown as a tinted bubble that scales its icon slightly. Content scrolls under and past it (the page leaves room for it).
- Reading column is 40 rem wide, centred, so tablets and desktops look intentional.

## 6. Glass (the "iOS" look) with a fast fallback

`.rl-glass` makes a frosted surface: translucent fill, `backdrop-filter` blur (28 px) with boosted saturation, a bright inner edge and a soft shadow. It is used on **at most three layers at a time**:
the header, the floating tab bar and one open sheet. Glass chips on the coloured hero card (`.rl-pill`) use a lighter blur. Never on list cards: blur costs GPU time on slow phones.

It switches itself off, leaving a solid surface, when any of these is true:

1. the browser has no `backdrop-filter`;
2. the device asks for reduced transparency or more contrast;
3. the user turns on **Simple look** (`<html data-glass="off">`, saved as `rl.glass`).

The soft aurora behind the page (`--rl-glow`: blue, coral and sunny yellow, all faint) is what gives the glass something to refract.

**Gloss.** The polished finish comes from CSS gradients only, no images: a white highlight band across the top of the hero card (`--rl-gloss-hero`), a glossy gradient on primary
buttons (from `--rl-btn-top` to `--rl-primary`) with a bright top edge, a faint highlight on ordinary cards (`--rl-gloss-card`, very faint in dark mode), and a thin light rim around the
hero card. Gloss is decoration only: text contrast is checked against the glossed colour, and it stays on when blur is off because it is just a gradient.

## 7. Controls every screen needs

- **Language switch**, a two-button segmented control `EN | BM`. It shows both languages and marks the current one; the group label is bilingual ("Language / Bahasa"); each button carries its own `lang`. Sets `<html lang>`, saves `rl.lang`, updates text immediately without reload. On first visit use the browser language if it is Malay, else English.
- **Theme switch**, Auto / Light / Dark (sun-moon, sun, moon). Auto follows the system. Sets `<html data-theme>`, saves `rl.theme`.
- Reference wiring: `public/rl/styleguide.js`. A missing translation key shows as `[key]` in review builds instead of silently showing English.

## 8. Motion

Four moves, all short and small:

| Move | Class | Duration | Use |
|---|---|---|---|
| Rise | `.rl-rise` (+ `.rl-delay-1..6`) | 400 ms, ease-out | Cards arrive one after another on a screen (max 6 steps of 50 ms), rising 14 px and settling from 98.5% size |
| Fade | `.rl-view-enter` | 240 ms | New tab content |
| Press | built into buttons, segments and tabs | 240 ms with a small spring overshoot on release | Scale to 0.93 to 0.96 on tap; the active tab's icon grows 8% |
| Slide up | `.rl-sheet-enter` | 400 ms | Bottom sheets |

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
