# Hoot — Visual & Interaction Design System

Hoot uses the **Warm Ledger** palette paired with the **Sage Accent Ladder** aesthetic, **IBM Plex Sans** typography, hairline structure, and flat paper surfaces. Light mode only.

## Brand Assets

- **Mark & Icons:** Preserve the existing Hoot quill icon (`frontend/public/icons/icon.svg`, `frontend/public/favicon.svg`, and PNG/maskable PWA icons under `frontend/public/icons/`).
- **Wordmark:** `hoot.` in crisp ink (`#232019`) with the `#d49b4c` amber period dot. Never introduce an illustrative owl mascot.

## Color Tokens (Warm Ledger + Sage Accent Ladder)

Define all color tokens in `:root` in `frontend/src/styles/tokens.css`. Never use raw hex or `rgba()` outside `:root`.

### Surfaces & Ink

| Role | Hex | Usage |
| :--- | :--- | :--- |
| Canvas | `#f5efe3` | App background & desktop left navigation rail |
| Paper Surface | `#fffaf1` | Primary ledger panels, inspector panes, dialogs |
| Quiet Surface | `#f9f5ea` | Secondary inset rows, table headers, subtle recesses |
| Tinted Surface | `#ece4d5` | Track backgrounds, hover recesses, dividers |
| Hairline Border | `#e2d8c6` | `1px` structural dividers between surfaces |
| Strong Border | `#cbbda5` | Card/panel outlines, active input edges |
| Control Border | `#9a8b72` | Interactive control borders (checkboxes, inputs) |
| Primary Ink | `#232019` | Headings, item titles, primary values |
| Soft Ink | `#5f5749` | Body metadata, secondary labels (`>= 4.5:1` on paper) |
| Faint Ink | `#6a6152` | Muted captions, timestamps (`>= 4.5:1` on paper) |
| Night Ink | `#1a2b33` | High-contrast emphasis / dark receipt headers |
| Amber Dot | `#d49b4c` | Wordmark period accent |
| Focus Ring | `#7c4a22` | `--focus` WCAG `:focus-visible` outlines (`>= 3:1` against canvas & paper) |

### Sage Accent Ladder

| Token | Hex | Usage |
| :--- | :--- | :--- |
| Sage Pale Tint | `#e7eedd` | Active nav row fill, active tab/surface state (with `#374731` ink) |
| Sage Primary | `#4e6247` | Primary screen CTA (*Start Shop Run*, *Log purchase*) & key data tracks |
| Sage Hover | `#42553c` | Hover state for primary sage actions |
| Sage Active | `#374731` | Pressed state & high-contrast ink on `#e7eedd` tint |

### Semantic Urgency (Dual-Coded)

Every urgency state must pair color with explicit text or icon label—never color alone:

- **Overdue:** Ink `#9a3420` on tint `#f8e6de` · bar `#b8492f`
- **Due Soon:** Ink `#8a5208` on tint `#f8ead0` · bar `#c98a2e`
- **Watch:** Ink `#3d5a73` on tint `#e6ecee` · bar `#5f7d94`
- **Steady / On Track:** Ink `#46603f` on tint `#e7eedd` · bar `#6b8562`

## Typography

- **Font Family:** **IBM Plex Sans** (`400`, `500`, `600`, `700`) across all UI, headings, and body copy, bundled via `@fontsource/ibm-plex-sans` so tests and offline views never fall back to system fonts.
- **Tabular Numerals:** Apply `font-variant-numeric: tabular-nums` on all dates, intervals, counts, quantities, percentages, and prices.
- **Alignment & Scale:** Right-align numeric columns in lists and tables. Keep app-shell headings restrained (`24–28px` max). Never use a decorative monospace font costume.

## Geometry, Surfaces & Depth

- **Strict 3-Step Radius Scale:**
  - `8px` — panels, sheets, inspector panes, dialogs
  - `6px` — buttons, form inputs, active navigation rows
  - `4px` — inline status tags, allergen/nutrition badges
- **Flat Surfaces & Hairlines:** Separate `#fffaf1` paper panels on `#f5efe3` canvas strictly with `1px` warm hairlines (`#e2d8c6`) or a single tone step (`#f9f5ea`).
- **Zero Resting Shadows:** Do not put drop shadows on cards, lists, or navigation panels. Reserve subtle shadows strictly for floating popovers and modal dialogs.

## Signature Patterns & Action Restraint

- **Accent Restraint:** One primary solid-sage CTA per work area. List rows use restrained outlined or ghost actions rather than loud filled buttons repeated down every row.
- **Inline Metrics Strip:** Present summary metrics in a single hairline-divided horizontal strip (`Avg cycle | Confidence | Typical price`), never in boxed KPI stat grids.
- **Rhythm Interval Track:** Item Detail and Inspector views feature a horizontal interval track visualizing historical purchase gaps and today's position relative to the predicted restock window.

## Anti-AI-UI Bans

Actively reject these template tropes in every component and CSS rule:

- Zero `> 1px` colored `border-left` accent stripes on cards or rows
- Zero boxed KPI stat-tile grids
- Zero floating rounded blob cards with heavy shadows
- Zero eyebrow kickers above headings
- Zero fake/decorative monospace labels
- Zero repeated bright primary buttons on every list row

## Responsive Breakpoints & Accessibility Floor

- **Layout Breakpoints:**
  - `< 768px` (verified at `320px` and `390px`): Phone header + 4-tab bottom navigation + push detail views.
  - `>= 768px` (verified at `980px` and `1440px`): Desktop left navigation rail + Persistent Split Inspector (`Today`), Catalog table + slide-over drawer (`Catalog`), and `Planning` workbench.
- **Accessibility:**
  - WCAG 2.1 AA contrast (`>= 4.5:1`) for all readable text, including muted labels and semantic tags.
  - Full keyboard navigation, visible focus rings, semantic landmarks/headings, and `>= 44px` comfortable touch targets on phone controls.
  - Zero horizontal page overflow at `320px`, `390px`, `768px`, `980px`, and `1440px`.
