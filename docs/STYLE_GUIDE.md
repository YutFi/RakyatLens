# RakyatLens: Style guide

Files: `public/rl/tokens.css` (values), `public/rl/components.css` (shared pieces), `public/rl/icons.svg` (icons),
`public/brand/` (logos and app icons). Live preview with working switches: open `public/rl/styleguide.html` from any
static server (for example `cd public && python3 -m http.server`, then `/rl/styleguide.html`).
All class and variable names start with `rl-` / `--rl-` so they cannot clash with the original dashboard's CSS.

## 1. Direction

Modern, calm, glossy in the way recent iPhone interfaces are: frosted-glass bars, soft depth, rounded shapes, smooth short motion.
It must read as a consumer app, not a statistics site. The owner's rules: user friendly, not over-complicated, not redundant.
In practice: one idea per card, one primary action per screen, no repeated numbers, no decoration that does not help.

## 2. Logo

A lens ring with three rising bars inside, on a navy tile. Original artwork; it does not use any government emblem, flag
element, or the original site's branding. Wordmark: "Rakyat" plus "Lens" in a second colour, Inter SemiBold drawn as outlines.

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
the dark lockup has a thin outline so the navy tile stays visible on dark surfaces. Always call the app "RakyatLens", one word.
Where the app might be mistaken for an official source, add "Independent. Not a government service." (Settings > About, social card).

To regenerate: `python3 tools/brand/make_wordmark.py <Inter-SemiBold.otf> | python3 tools/brand/build_logos.py`, then `node tools/brand/build_icons.mjs`.

## 3. Colour

| Role | Light | Dark |
|---|---|---|
| Page background `--rl-bg` | warm cream `#faf7f2` | deep navy `#0b121c` |
| Card surface `--rl-surface` | `#fffdf9` | `#121c2a` |
| Sunken / input `--rl-surface-2` | `#f3eee5` | `#182436` |
| Text `--rl-text` | navy ink `#12213b` | warm white `#f2eee6` |
| Secondary / hint text | `#4b5565` / `#666054` | `#bcc4cf` / `#929dac` |
| Primary (links, buttons, active tab) | teal `#0f766e` | bright teal `#2dd4bf` |
| Hero card (the one big answer) | navy `#0b2545` | `#12335f` |

Brand palette: navy 950/900/800, teal 700/600/400, emerald 700/400, cream 50/100/200 (raw `--rl-navy-*` etc.). Components use only the
semantic tokens, so dark mode needs no extra rules. Emerald is for "good / live" meanings and the logo handle; do not add more hues.
Dark mode uses deep navy rather than pure black, so cream text and teal accents stay soft.

**Data status chips** (always icon + word, never colour alone): Live (radio), Latest (check), Historical (history),
Estimate (calculator), Official warning (triangle-alert), Not available (dashed outline). They map to the status values in ARCHITECTURE.md.

**Contrast.** Run `node tools/brand/check_contrast.mjs` after any colour change. It checks 82 pairs in both themes: all text at 4.5:1 or better
(including text on glass over the strongest background glow and on the hero card's sheen), focus ring and input edges at 3:1 or better.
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

The soft teal and blue glow behind the page (`--rl-glow`) is the only gradient in the layout; it is what gives the glass something to blur.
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
- Visible focus ring on everything focusable (`:focus-visible`, 3 px, blue distinct from the brand teal).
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
