# Changelog

All notable changes to RakyatLens. Format follows [Keep a Changelog](https://keepachangelog.com/). The project has no
released version yet; everything is under Unreleased until the first deployment.

## [Unreleased]

### Added (Stage 2B: identity, design system, docs)

- Brand: RakyatLens mark (a yellow lens with a red handle over rising white bars on a glossy blue tile), horizontal logo in light and dark variants, favicon, app icons (192, 512, maskable 512, Apple touch 180, favicon 32), and a 1200 x 630 social card, all under `public/brand/`. Tagline "Malaysia, Made Useful."; the logo is original and uses no government symbols or the original site's branding.
- Design tokens (`public/rl/tokens.css`): a palette taken from the Malaysian flag's colours only (blue, yellow, red; no green) on warm cream and deep blue-black dark surfaces, with a glossy finish (highlight bands on the hero card, buttons and cards); system-font type scale; spacing, radii and 48 px touch size; light, dark and system themes; frosted-glass tokens; motion tokens with reduced-motion overrides; status colours for live, latest, historical, estimate, warning and unavailable.
- Shared components (`public/rl/components.css`): glass surface with opaque fallback, cards, hero card, stat, buttons, EN/BM and theme segmented control, status chips, search field, tab bar, offline banner, skeleton, and four small animations.
- Self-hosted Lucide icon subset (`public/rl/icons.svg`, 43 icons, ISC licence in `public/rl/LUCIDE-LICENSE`).
- Live style guide (`public/rl/styleguide.html`) with working language, theme and "Simple look" switches.
- Tools: `tools/brand/check_contrast.mjs` (116 WCAG contrast checks), `build_icons.mjs`, `build_logos.py`, `make_wordmark.py`, `build_icon_sprite.py`.
- Docs: PRODUCT, FEATURES, ARCHITECTURE, DATA_SOURCES, ROADMAP, CHANGELOG, STYLE_GUIDE.

### Changed

- Palette revised after owner feedback: from navy/teal/emerald to flag-colour blue, yellow and red, with more gloss. No green remains.

### Notes

- Nothing in the original application code was edited. The new files sit beside it and are not yet linked from the app.
- The Inter typeface (SIL Open Font Licence) was used only to draw the outlined wordmark; no font is loaded by the app.

## 2026-12-09

### Added

- Stage 1 repository audit (`docs/AUDIT.md`).
