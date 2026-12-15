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
Colour is calm neutrals plus one electric blue accent (see section 3), kept bright and airy: depth comes from gloss, glass and shadow, and the single accent keeps the screen from feeling busy.

## 2. Logo

**The mark is a ring of people around an open lens.** Eight identical busts (a round head above a domed pair of shoulders) stand in a circle, heads outward. Their flat
bases face the centre and together cut an eight-sided iris opening, so the circle of "Rakyat" (the people) forms the "Lens". A four-point star (the focus point, "the useful insight") sits in the
opening, in the accent blue; the people are warm near-black. It sits on a bright pearl rounded tile (white to light sand, a soft highlight top-left, a thin grey rim), which also stands out on dark screens.
The favicon uses six larger figures so it survives at 16 to 32 px. The idea (people around a lens opening, on a rounded tile) came from a reference picture the owner shared; the drawing is original
geometry, not a copy of that artwork. It uses no government emblem, no flag elements, no real person or existing mascot, and nothing from the original site. The figures have no face, hair, gender or
skin colour. The wordmark is "Rakyat" in near-black (white on dark) plus "Lens" in the accent blue `#1f4fe0` (`#8fa8ff` on dark), Inter SemiBold drawn as outlines. Earlier versions (cute character,
aperture-head person, a black-and-white black tile the owner found gloomy) are in the git history (commits `1b4e11c`, `ff3f958`, `071545a`) if they are wanted back.


## 3. Colour

| Role | Light | Dark |
|---|---|---|
| Page background `--rl-bg` | warm off-white `#f6f5f2` | soft charcoal `#0e0f14` |
| Card surface `--rl-surface` | white `#ffffff` | `#1c1d21` |
| Sunken / input `--rl-surface-2` | `#eeece8` | `#2a2b31` |
| Text `--rl-text` | near-black `#14161c` | `#f5f6f8` |
| Secondary / hint text | `#444853` / `#5c606b` | `#c4c7d0` / `#9a9ea9` |
| Accent / primary (links, active tab) | electric blue `#1f4fe0` | light blue `#8fa8ff` |
| Primary button | gradient `#3b66f0` to `#1f4fe0`, white text | `#b3c3ff` to `#8fa8ff`, dark text |
| Hero card | bright blue gradient `#264fdb` to `#1a40b8`, white text, soft white sheen | same card |
| Status colours | live = accent blue (filled), latest = pale blue, estimate = amber, warning = red; used on chips only | tuned for dark |

**How the palette was chosen.** The owner asked me to search the web for the best palette and use it. Current 2026 guidance, from
[UpDivision](https://updivision.com/blog/post/ui-color-trends-to-watch-in-2026) and [UXPin](https://www.uxpin.com/studio/blog/color-schemes-in-design/), points the same way:
(1) soft "elevated" neutrals (sand, soft grey) instead of stark white backgrounds; (2) a single vivid accent used sparingly; (3) soft gradients with glass for hero areas;
(4) dark mode designed in layers of charcoal (they suggest `#121212`-type greys), not an inverted light theme and not flat black; (5) check contrast first (WCAG 4.5:1 text, 3:1 UI parts) and keep a small
semantic set for warning states. Blue is the usual "trust and utility" colour for information apps. So: warm off-white and charcoal neutrals, one electric blue, amber and red only for
estimate and warning chips, and no green. These are guidance, not a proof that the palette is "best": it is a defensible default that can be changed in `tokens.css` and re-checked.
The colour is not the Malaysian flag and is not arranged to look like it or like an official service.

Raw palette in tokens: ink 950/900/700, grey 600, sand 50/100/200, white, blue 700/600/500/300/100 (`--rl-ink-*`, `--rl-sand-*`, `--rl-blue-*`). Components use only the
semantic tokens, so dark mode needs no extra rules.

**Data status chips** (always icon + word + a different edge, never colour alone): Live (radio, filled blue), Latest (check, pale blue, no edge), Historical (history, thin grey edge),
Estimate (calculator, amber, dashed edge), Official warning (triangle-alert, red, heavy 2 px edge, bold), Not available (dotted outline). They map to the status values in ARCHITECTURE.md.

**Contrast.** Run `node tools/brand/check_contrast.mjs` after any colour change. It checks 150 pairs in both themes: all text at 4.5:1 or better
(including text on glass over each background glow, on cards with their gloss, on the active-tab bubble, on the top and bottom of the primary button, and on the
hero card's lightest corner with each sheen), focus ring and input edges at 3:1 or better. Last run: all pass. This is a calculation from the token
values; the style guide's tab-bar demo puts blue, sand and charcoal bars behind the glass. Real-device checks are Stage 6.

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
- Depth is layered: a faint 1 px top highlight, a tight shadow and a wide soft shadow on cards; the primary button has a soft blue shadow and a bright top edge so it looks glossy. No hard borders as decoration.
- The tab bar **floats**: a rounded capsule inset 12 px from the screen edges and the bottom safe area, with the active tab shown as a tinted bubble that scales its icon slightly. Content scrolls under and past it (the page leaves room for it).
- Reading column is 40 rem wide, centred, so tablets and desktops look intentional.

## 6. Glass (the "iOS" look) with a fast fallback

`.rl-glass` makes a frosted surface: translucent fill, `backdrop-filter` blur (28 px) with boosted saturation, a bright inner edge and a soft shadow. It is used on **at most three layers at a time**:
the header, the floating tab bar and one open sheet. Glass chips on the coloured hero card (`.rl-pill`) use a lighter blur. Never on list cards: blur costs GPU time on slow phones.

It switches itself off, leaving a solid surface, when any of these is true:

1. the browser has no `backdrop-filter`;
2. the device asks for reduced transparency or more contrast;
3. the user turns on **Simple look** (`<html data-glass="off">`, saved as `rl.glass`).

The soft aurora behind the page (`--rl-glow`: pale blue and white, all faint) is what gives the glass something to refract.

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

Design pass (service worker `rakyatlens-v141`) adds, all transform/opacity/translate only and all off for reduced motion:

| Move | Where | Use |
|---|---|---|
| Aurora drift | `body.rl-app::before` (colours from `--rl-glow`) | A fixed layer of blue and warm-sand blobs, 48 s, off for reduced motion and Simple look |
| Slide between tabs | `#view[data-dir]` set by `app.js` | New screen slides 22 px from the side you are heading to, 400 ms |
| Scroll reveal | `reveal.js`, `.rl-reveal` | A card that starts below the screen rises in as it scrolls into view; classes are removed when it ends |
| Tab bubble | `.rl-tabbar::before` (phones, needs `:has()`) | One bubble slides between tabs with a soft spring |
| Card lift | `.rl-card:hover` (mouse only) | `translate` -2 px and a deeper shadow |

Cards are a see-through colour (`--rl-card-bg`) so the aurora tints them; Simple look, reduced transparency and more contrast make them solid.

Plus a slow pulse on the "Live" chip and a shimmer on loading skeletons. Nothing else loops. With `prefers-reduced-motion: reduce`, durations
and delays become zero, the pulse and shimmer stop, and press scaling is removed; every state change still happens, it just does not move.
Do not animate layout properties on large lists, and do not use motion to carry meaning.

## 9. Icons

Lucide (ISC licence), self-hosted as one sprite of the icons in use. Usage:
`<svg class="rl-icon" aria-hidden="true"><use href="/rl/icons.svg#fuel"/></svg>` next to a visible text label. An icon-only button needs a visually hidden label (`.rl-sr-only`).
To add an icon: add its name to `tools/brand/build_icon_sprite.py`, run it, commit the sprite. Do not use another icon set.

## 10. Accessibility checklist for every new screen

- Contrast per section 3; no information by colour alone.
- Visible focus ring on everything focusable (`:focus-visible`, 3 px: blue in light mode, light blue in dark mode, white on the hero card).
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

## 12. App screens (Stage 3A)

`public/rl/app.css` holds the screen-level pieces, all from the tokens: `.rl-header` (sticky glass bar, logo and EN | BM), `.rl-greet`, `.rl-ask` (question box), `.rl-figs` / `.rl-fig` (two prices side by side on the hero, aligned with subgrid), `.rl-wx` (weather), `.rl-brieflist` / `.rl-brief` (icon tile, one sentence, its source line), `.rl-link` (tappable row) and `.rl-tag` ("Soon"), `.rl-more` (the quiet "What does this mean?" disclosure, a native `<details>`), `.rl-empty` (the honest unavailable box: dotted edge, chip, reason, optional Try again), `.rl-row` / `.rl-select` / `.rl-src` / `.rl-legend` (Settings). Rules kept: one hero card on Home, glass only on the header and tab bar, every figure followed by one source line (source, period, coverage, updated), the status chip shown only when a figure is not plainly current (the petrol hero always shows its chip), and no inline styles (sizes are classes such as `.rl-skeleton--lg`).

## 13. Discover screen (Stage 3B, hero cards since the pop-up change)

Discover is a grid of compact **hero cards** (two across on a phone, one on a very narrow screen). A card is: icon and title, one key figure (a big rounded number with a small unit),
a one-line caption, a status chip only when the figure is not plainly current, and a "See details" hint. Cards have no source line, charts or actions: all of that is in the **pop-up** (`sheet.js`, section 14 when
the Living tools thread lands it) that opens on tap. The title is the one real button; its `::after` stretches over the whole card, and it is described by the figure
(`aria-describedby`), so a screen reader hears "Population, button, 34.4 million people in Malaysia · 2026". A card whose data is missing says "Tap to see why, and to try again" with the Not available chip, never a number.
All cards have the same minimum height whether loading or loaded, so nothing moves when data arrives.

`public/rl/discover.css`: `.rl-hcard` (+ `__top`, `__title`, `__btn`, `__fig`, `__big`, `__num`, `__unit`, `__cap`, `__chip`, `__hint`) for the hero cards; inside the pop-up: `.rl-dc__lead` (the one plain sentence that opens it, larger and bold), `.rl-dc__facts` (up to two supporting lines), `.rl-dc__explain` (the three-part "Explain this" body with small headings), `.rl-dc__chart` / `--tall` (a fixed-height frame so the pop-up does not jump while Chart.js draws), `.rl-pick` (state pills: the chosen ones carry a tick, a heavier edge and bold text, not colour alone), `.rl-table` inside `.rl-dc__scroll` (scrolls inside its own box on a narrow phone), `.rl-dc__list` / `.rl-dc__row` (district list).
Rules kept: the pop-up for a topic is lead sentence, one comparison line, source line (source, period, coverage, last updated), then three quiet actions (Explain this, See the chart, Share); the Historical / Estimate chip sits in the pop-up header; charts are never open by default and load Chart.js only when opened; chart colours are read from the tokens and change with the theme, extra lines differ by dash pattern; every chart has a text label and a table (hidden for sighted users unless the chart cannot load).
Links: `#/discover?topic=gdp` (also `population`, `jobs`, `tourism`, `transport`, `states` with `&states=selangor,johor`, `districts` with `&dstate=sabah`) opens that pop-up straight away; the share buttons, the Ask answers and old links all use them. Closing a pop-up opened from a link removes `?topic=` from the address. Compare states and Districts keep their choice while the screen is on view and show it on their card.

## 14. Hero cards and the pop-up sheet (Living, Discover)

Long cards (calculators, pay-versus-prices, grocery prices) are **hero cards** on the screen and open their full content in a **pop-up sheet**, so a screen is a short list of cards instead of a long scroll.
- Hero card (`.rl-lvhero`, `living.css`): the title with its icon, one key figure or one plain prompt, a short source line when a figure is shown, and an **Open** button. The whole card is the tap target (the button's `::after` covers it) and the focus ring surrounds the card. A figure on a hero is always an estimate chip plus its source line; an unavailable source shows the "Not available" chip, never a number. The hero has a fixed minimum height so loading and loaded look the same. Do not copy the pop-up's content onto the hero.
- Sheet (`public/rl/sheet.js`, styles in `components.css`): a native `<dialog>` opened with `showModal()`; bottom sheet on a phone, centred panel from 42 rem. The head (grab handle, title, **Close** button 48 px) is the one glass layer, the body is solid and scrolls inside the sheet. It has `aria-labelledby` pointing at its title, focus goes to the title and returns to the card's button, Tab is trapped, Escape and the Back button close it, the page behind is inert and cannot scroll (gutter kept only when a scrollbar was there). Motion uses the duration tokens, so reduced motion removes it.
- API: `openSheet({ id, title, icon, status, body, returnFocusTo, onClose })`, `closeSheet()`, `refreshSheet()`, `currentSheet()`. `body` may be a node, a promise or a function. One sheet at a time; a route change closes it.
- Deep links: Living opens the pop-up for `#/living?calc=fuel`, `?calc=pay` and `?topic=groceries` (petrol, inflation and income links still scroll to the card). The card's state (typed numbers) is kept while the screen is shown, so closing and reopening does not lose it.
