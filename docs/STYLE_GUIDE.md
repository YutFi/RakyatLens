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
Colour is white, black and neutral grey only (see section 3), kept bright and airy: the interface gets its depth from gloss, glass and shadow, not hue.

## 2. Logo

**The mark is a ring of people around an open lens.** Eight identical busts (a round head above a domed pair of shoulders) stand in a circle, heads outward. Their flat
bases face the centre and together cut an eight-sided iris opening, so the circle of "Rakyat" (the people) forms the "Lens". A four-point star (the focus point, "the useful insight") sits in the
opening. The mark is black on a bright pearl-white rounded tile (white to light silver, a soft highlight top-left, a thin grey rim), which also stands out on dark screens. The favicon uses six
larger figures so it survives at 16 to 32 px. The idea (people around a lens opening, on a rounded tile) came from a reference picture the owner shared; the drawing is original geometry, not a
copy of that artwork. It uses no government emblem, no flag elements, no real person or existing mascot, and nothing from the original site. The figures have no face, hair, gender or skin colour.
The wordmark is "Rakyat" in black (white on dark) plus "Lens" in grey `#6b6b6b` (`#a6a6a6` on dark), Inter SemiBold drawn as outlines. Earlier versions (cute character, aperture-head person,
blue palette, a black tile that the owner found gloomy) are in the git history (commits `1b4e11c`, `ff3f958`, `071545a`) if they are wanted back.


## 3. Colour

| Role | Light | Dark |
|---|---|---|
| Page background `--rl-bg` | near-white `#f7f7f7` | soft charcoal `#111112` |
| Card surface `--rl-surface` | white `#ffffff` | `#1c1c1e` |
| Sunken / input `--rl-surface-2` | `#efefef` | `#2c2c2e` |
| Text `--rl-text` | near-black `#0a0a0a` | white `#ffffff` |
| Secondary / hint text | `#404040` / `#595959` | `#c7c7cc` / `#a1a1a6` |
| Primary (links, active tab) | black `#000000` | white `#ffffff` |
| Primary button | gradient `#3a3a3a` to `#000000`, white text | `#ffffff` to `#cfcfcf`, black text |
| Hero card | bright pearl gradient `#ffffff` to `#dedede`, black text, white sheen | same card: the one bright thing on a dark screen |
| Accent | none: emphasis comes from weight, size, the black button and the filled black chip | same, in white |

**Why black and white.** The owner asked for a black-and-white interface and logo, and then asked that it not look gloomy. So white leads and black is used sparingly (type, the primary button, the live chip). Dark mode uses soft iOS-style charcoal rather than pure black. This avoids any resemblance to the flag
or to an official service. There is no hue anywhere in the palette, so a status can never be told apart by colour alone (see chips below).

Raw palette in tokens: black, ink 900/800/700, grey 600/500/300/200/100/50, white (`--rl-black`, `--rl-ink-*`, `--rl-grey-*`, `--rl-white`). Components use only the semantic tokens, so dark mode
needs no extra rules. The old blue, indigo, coral and yellow tokens were removed.

**Data status chips** (always icon + word + a different edge, never colour): Live (radio, filled black), Latest (check, soft grey, no edge), Historical (history, thin grey edge),
Estimate (calculator, dashed edge), Official warning (triangle-alert, heavy 2 px edge, bold), Not available (dotted outline). They map to the status values in ARCHITECTURE.md.

**Contrast.** Run `node tools/brand/check_contrast.mjs` after any colour change. It checks 150 pairs in both themes: all text at 4.5:1 or better
(including text on glass over each background glow, on cards with their gloss, on the active-tab bubble, on the top and bottom of the primary button, and on the
hero card's lightest corner with each sheen), focus ring and input edges at 3:1 or better. Last run: all pass. This is a calculation from the token
values; the style guide's tab-bar demo puts grey bars behind the glass. Real-device checks are Stage 6.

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
- Depth is layered: a faint 1 px top highlight, a tight shadow and a wide soft shadow on cards; the primary button has a short dark shadow and a bright top edge so it looks glossy. No hard borders as decoration.
- The tab bar **floats**: a rounded capsule inset 12 px from the screen edges and the bottom safe area, with the active tab shown as a tinted bubble that scales its icon slightly. Content scrolls under and past it (the page leaves room for it).
- Reading column is 40 rem wide, centred, so tablets and desktops look intentional.

## 6. Glass (the "iOS" look) with a fast fallback

`.rl-glass` makes a frosted surface: translucent fill, `backdrop-filter` blur (28 px) with boosted saturation, a bright inner edge and a soft shadow. It is used on **at most three layers at a time**:
the header, the floating tab bar and one open sheet. Glass chips on the coloured hero card (`.rl-pill`) use a lighter blur. Never on list cards: blur costs GPU time on slow phones.

It switches itself off, leaving a solid surface, when any of these is true:

1. the browser has no `backdrop-filter`;
2. the device asks for reduced transparency or more contrast;
3. the user turns on **Simple look** (`<html data-glass="off">`, saved as `rl.glass`).

The soft aurora behind the page (`--rl-glow`: soft greys and whites, all faint) is what gives the glass something to refract.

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
- Visible focus ring on everything focusable (`:focus-visible`, 3 px: black in light mode, white in dark mode and on the hero card).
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
