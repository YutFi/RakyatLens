# RakyatLens: Product

**Made in Malaysia, Only for Malaysian.** (BM, proposed: *Dibuat di Malaysia, Hanya untuk Rakyat Malaysia.*)

RakyatLens is an independent Malaysian information app. It turns public data into plain answers to everyday questions.
It is not a government service, is not affiliated with any ministry or agency, and never uses government logos.

> Don't make people read data. Make data useful to people.

## Who it is for

Everyone in Malaysia, especially people who do not read charts. A driver checking petrol, a parent planning the
weekly shop, a student wondering whether prices are really rising. No account, no subscription, no premium tier.

## The questions it should answer

- Is petrol more expensive this week, and what would a full tank cost me?
- How do grocery prices in my district compare, and as of when?
- Is inflation going up or down?
- Will it rain today? Is there an official flood or weather warning for my state?
- What is happening in the economy, in two sentences?

## Principles

1. **Answer first, data second.** Every screen leads with a sentence a non-expert understands. Charts and tables sit one tap deeper.
2. **Simple, not crowded.** One main idea per card, a few cards per screen. If a feature needs a manual, cut it or split it.
3. **Honest about the data.** Every number shows its source, when it was updated, the period it covers, where it applies, and what it measures. It is marked live, latest, historical, estimate or official warning. If a source is down we say so; we never show placeholder numbers.
4. **Official statistics and estimates look different.** A calculator result or a user-typed value is labelled as an estimate.
5. **No claims beyond the data.** Explanations are written rules tied to dataset fields, in English and Bahasa Melayu. There is no generative AI, and the question box says it is rule-based.
6. **Free to run, free to use.** Free tiers only, none treated as unlimited (limits are written down in ARCHITECTURE.md). No paid APIs, no paid AI.
7. **Private by default.** Preferences stay in the browser (`localStorage`). No sign-up. Location is chosen as state and district; GPS is optional, never required.
8. **Fast on a cheap phone.** Small bundles, system fonts, no framework, no blocking web fonts, works offline with saved data clearly labelled.

## Experience direction (from the owner)

- User friendly, not over-complicated, not redundant: no repeated numbers, no duplicate cards, no screen that explains what the previous one already did.
- A visible **EN / BM** switch on every screen's header or in Settings; all text exists in both languages.
- **Light and dark** modes, following the system by default, switchable by the user.
- **Subtle, useful motion**: cards arrive gently, taps feel responsive; everything calm and optional under reduced-motion.
- Calm neutrals plus one electric blue accent, chosen from current UI colour guidance (see STYLE_GUIDE.md section 3): bright and airy, not gloomy. Depth comes from gloss, glass and shadow. No green, no flag, crescent, star or stripes, and nothing that suggests an official service. Status is shown by icon, word and edge style as well as colour.
- A modern, glossy, iOS-like look: frosted-glass bars that float above the content, layered depth and gloss, large rounded shapes, big rounded numerals. It must degrade to plain opaque surfaces on slow phones or when the user asks for less transparency. Details: STYLE_GUIDE.md.

Standing display rules from the owner (14 December 2026). Every screen should follow them:

- **Every chart is interactive.** On a laptop, hovering shows the exact value and its date for that point; on a phone, a tap or a drag does the same.
- **Location lists are grouped by state.** A state heading, then a bullet list of its areas. The list is not repeated below the card.
- **Sections and rows are separated by a thin divider line**, the same style as the petrol "two weeks before" list.

The five screens and what each one does are listed in [FEATURES.md](FEATURES.md).

## What RakyatLens will not claim (known data limits)

These come from the Stage 1 audit (AUDIT.md section 4) and shape the wording of every feature:

- **No "cheapest shop today".** The grocery data has no per-shop item prices and no per-shop dates. We can say which shops in a district have the lowest *overall basket price level* in a dated period, with the number of items it is based on.
- **No "cost of living by state".** State CPI is an index over time, not a price level, so it cannot rank states by cost. We can compare grocery price level and inflation, and say what that leaves out. We will not invent a composite score.
- **Fuel needs two prices.** The dataset carries both the market price (e.g. RON95) and the BUDI95 price. The fuel card and calculator show both and never assume the user is eligible.
- **Flood warnings are not district forecasts.** We can show official warnings that name the user's state and gauge stations near them.
- **District detail only where it exists.** We show a district label only for datasets that support it.
- **No push notifications yet.** They need a subscription store and KV writes per subscriber on a tight free limit.

## Out of scope for now

Accounts, payments, ads, push notifications, news radar, live flights, highway traffic ticker, election data, any generative AI. The collectors for some of these exist in the original project; they stay disabled, not deleted.

## Credit

RakyatLens builds on the open-source project [mfaizalzain/mygov](https://github.com/mfaizalzain/mygov) (MIT). Its collectors, Worker and dashboard are reused with the original author's history and copyright notice kept. Data belongs to the publishers named in DATA_SOURCES.md.
