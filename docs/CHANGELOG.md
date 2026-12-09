# Changelog

All notable changes to RakyatLens. Format follows [Keep a Changelog](https://keepachangelog.com/). The project has no
released version yet; everything is under Unreleased until the first deployment.

## [Unreleased]

### Added (Stage 2B: identity, design system, docs)

- Brand: RakyatLens mark (a ring of eight people around an open lens with a blue focus star, on a bright pearl rounded tile), horizontal logo in light and dark variants, favicon, app icons (192, 512, maskable 512, Apple touch 180, favicon 32), and a 1200 x 630 social card, all under `public/brand/`. Tagline "Malaysia, Made Useful."; the logo is original and uses no government symbols or the original site's branding.
- Design tokens (`public/rl/tokens.css`): warm off-white and soft-charcoal neutrals with one electric blue accent and a blue hero card; layered glass and gloss; large radii; rounded heavy numerals; system-font type scale; spacing, radii and 48 px touch size; light, dark and system themes; frosted-glass tokens; motion tokens with reduced-motion overrides; status colours for live, latest, historical, estimate, warning and unavailable.
- Shared components (`public/rl/components.css`): glass surface with opaque fallback, cards, hero card, stat, buttons, EN/BM and theme segmented control, status chips, search field, tab bar, offline banner, skeleton, and four small animations.
- Self-hosted Lucide icon subset (`public/rl/icons.svg`, 43 icons, ISC licence in `public/rl/LUCIDE-LICENSE`).
- Live style guide (`public/rl/styleguide.html`) with working language, theme and "Simple look" switches.
- Tools: `tools/brand/check_contrast.mjs` (152 WCAG contrast checks), `build_icons.mjs`, `build_logos.py`, `make_wordmark.py`, `build_icon_sprite.py`.
- Docs: PRODUCT, FEATURES, ARCHITECTURE, DATA_SOURCES, ROADMAP, CHANGELOG, STYLE_GUIDE.

### Changed

- Brand wired into the app: new favicon, app icons (including a maskable one, now precached), Apple touch icon and social card replace the old files under `public/`; `manifest.webmanifest`, the page title, description, Open Graph and Twitter tags, the structured-data names and the Apple web-app title now say RakyatLens; service worker cache version bumped to `mygov-v92` so installed copies refresh. The visible header text and install label still read "Malaysia at a Glance" until the Stage 3 shell replaces them.
- `README.md` rewritten for RakyatLens (what it is, independent and not a government service, credit and link to the original MIT project, documentation index, how to run, honest limits). The upstream README is kept unmodified, with a note, at `docs/ORIGINAL_README.md`.
- Palette revised after owner feedback: from navy/teal/emerald, to flag-colour blue, yellow and red, to electric blue, indigo, coral and yellow, then to black and white (the owner's request), which the owner found gloomy; finally neutrals plus one electric blue accent, chosen from 2026 UI colour guidance at the owner's request. Status chips now differ by icon, word and edge style instead of colour.
- Look revised twice after owner feedback ("looks old"): larger radii, floating glass tab bar with an active bubble, layered shadows, aurora background, gradient hero card with glass chips, glossy primary buttons, rounded heavy numerals, springy press feedback.
- Logo redesigned twice after owner feedback: from a generic magnifier, to an "R" whose bowl is a lens, to a faceless person holding a magnifying glass, to a cute round-faced character with a magnified eye, to a person with an aperture-lens head, and now a ring of people around an open lens on a pearl tile with a blue star, inspired by a reference picture the owner shared (all the owner's requests).

### Notes

- Nothing in the original application code was edited. The new files sit beside it and are not yet linked from the app.
- The Inter typeface (SIL Open Font Licence) was used only to draw the outlined wordmark; no font is loaded by the app.

## 2026-12-09

### Added

- Stage 1 repository audit (`docs/AUDIT.md`).
