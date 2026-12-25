# CampaignOS Design System (`apps/web/`)

Editorial-minimalist enterprise SaaS light theme designed for **Spend It Right** (an AI-native creator campaign decision workspace). All tokens live in [app/globals.css](file:///D:/CampaignOS/apps/web/app/globals.css) and map directly into Tailwind v4 via `@theme inline`.

---

## 1. Color System & Semantic Rules

Every text-on-surface pairing is calibrated for **WCAG AA (>= 4.5:1 normal text, >= 3.0:1 UI components/icons)**.

| Role | Token | Hex | Usage |
| :--- | :--- | :--- | :--- |
| Canvas | `--bg-canvas` | `#F6F7F9` | Page canvas behind white decision cards |
| Surface | `--bg-surface` | `#FFFFFF` | Primary cards, inputs, dialogs, drawers |
| Subtle surface | `--bg-subtle` | `#F8F9FB` | Context rails, callout wells, table headers |
| Hover / Selected | `--bg-hover` / `--bg-selected` | `#EFF2F6` / `#F0EFFC` | Interactive hover and active row selection |
| Primary text | `--text-primary` | `#172033` | Headings, primary metrics, decision labels |
| Secondary / Muted text | `--text-secondary` / `--text-muted` | `#435066` / `#586377` | Body rationale, metadata, `creator_id` captions |
| Borders & Focus | `--border-subtle` / `--border-control` / `--focus-ring` | `#E3E7EE` / `#7D8A9F` / `#635BDB` | Hairline dividers, 3:1+ input edges, `2px` focus rings |
| Primary accent | `--accent-primary` / `--accent-primary-hover` | `#635BDB` / `#4E46C6` | Primary CTAs, active tabs, selected borders |
| Positive (verified) | `--positive-accent` / `--positive-text` / `--positive-tint` | `#16866A` / `#0F6E56` / `#ECF7F3` | Verified signals/readiness (`#0F6E56` text ensures >5.6:1 contrast) |
| Review (neutral check) | `--review-accent` / `--review-text` / `--review-tint` | `#B7791F` / `#8A560E` / `#FDF6E7` | Items to verify (`#8A560E` text ensures >5.7:1 contrast) |
| Info | `--info-accent` / `--info-text` / `--info-tint` | `#2563EB` / `#1D4ED8` / `#EFF6FF` | Neutral model/simulation notices |
| Destructive / Error | `--destructive-accent` / `--destructive-text` / `--destructive-tint` | `#DC2626` / `#B91C1C` / `#FEF2F2` | System errors & destructive confirmations **only** |

### Guardrails
- **Do not** use positive green for unverified ML predictions.
- **Do not** use red/destructive styling to accuse creators of fraud; audit checks always use neutral `--review-*` styling and non-accusatory phrasing (*"Needs verification"*, *"Item to check"*).
- Never rely on color alone: pair badges/alerts with explicit text labels and icons.

---

## 2. Typography & Tabular Numerals

Local-first font stacks avoid mandatory network font downloads during offline/sandboxed builds. Note that `Manrope`, `Inter`, and `Geist Mono` are **not bundled** as webfont assets; browsers use them only if installed on the user's OS and otherwise render the system fallbacks below:
- **Headings (`--font-display` / `.font-heading`):** `"Manrope", "Inter", ui-sans-serif, system-ui, sans-serif`
- **Body & UI (`--font-sans`):** `"Inter", ui-sans-serif, system-ui, sans-serif`
- **Technical Identifiers (`--font-mono` / `font-mono`):** `"Geist Mono", "Cascadia Mono", ui-monospace, monospace` for `creator_id`, `item_id`, model versions, and API keys.
- **Numeric alignment (`.tabular-nums`):** Required on all INR budgets, rates, and `low` / `p50` / `high` quantile figures.

| Role | Size / Line-Height | Weight | Tracking |
| :--- | :--- | :--- | :--- |
| Display | `24px / 32px` | `600` | `-0.02em` |
| Page Heading (`h1`) | `20px / 28px` | `600` | `-0.015em` |
| Section Heading (`h2`) | `16px / 24px` | `600` | `-0.01em` |
| Sub-panel Heading (`h3`) | `14px / 20px` | `600` | `0em` |
| Body | `14px / 21px` | `400` / `500` | `0em` |
| Dense Supporting Text | `13px / 18px` | `400` / `500` | `0em` |
| Caption / Field Label | `12px / 16px` | `500` | `+0.01em` |

---

## 3. Spacing, Radii, Elevation & Motion

- **Spacing:** `4px` base grid (`4, 8, 12, 16, 20, 24, 32, 48px`). Outer `AppShell` / `WorkspaceHeader` container width widened to `max-w-[1440px]` with responsive horizontal padding (`px-4 sm:px-6`) across viewports `320px`–`1920px`.
- **Radii:** `--radius-sm` (`6px`) for tags/badges, `--radius-md` (`8px`) for buttons/inputs, `--radius-lg` (`10px`) for panels/dialogs/drawers.
- **Shadows:** Prefer `1px solid var(--border-subtle)` + surface separation; reserve `--shadow-drawer` and `--shadow-modal` for overlays.
- **Z-index:** `--z-header: 30`, `--z-overlay: 40`, `--z-modal: 50`, `--z-tooltip: 60`.
- **Motion:** Transitions (`120ms`–`240ms`) collapse to `0.01ms` / `scroll-behavior: auto` globally under `@media (prefers-reduced-motion: reduce)` in [app/globals.css](file:///D:/CampaignOS/apps/web/app/globals.css).

### Creator Categorical Encoding & Non-Color Differentiation
- **8-hue deterministic palette (`lib/creator-colors.ts`):** Expanded `CREATOR_PALETTE_CLASSES` to 8 accessible categorical hues (`#635BDB`, `#16866A`, `#2563EB`, `#D97706`, `#DB2777`, `#0891B2`, `#7C3AED`, `#EA580C`) so all 7 simulated creators (`cr_001..cr_007`) map to unique colors without collision.
- **Pattern overlays (`getCreatorPatternStyle`):** Paired every creator color swatch and allocation bar segment (`BudgetAllocationBar`, `CreatorPredictionComparison`, `CreatorAllocationTable`, `PlanComparisonView`) with deterministic CSS stripe/dot overlays so charts never rely on color alone.

### WCAG 2.2 AA Interaction & Accessibility Standards
- **Minimum Target Sizes:** Interactive inline chips (`Keep`/`Exclude`, staged constraints, clarification options), `"Inspect"`/`"Forecast"`/`"Evidence"` links, disclosure toggles, `<summary>` controls, and workspace jump anchors maintain `>= 24px` height (`min-h-6` / `min-h-7` / `min-h-8`).
- **Heading & Landmark Discipline:** `EmptyState` and `ErrorState` expose `headingAs` (`"h2"` / `"h3"` / `"h4"`) and `PanelTitle` exposes `as` so `h1 -> h2 -> h3` sequences remain unbroken across empty, invalid, comparison, and evaluation states.
- **Accessible Tables & Overlays:** All data tables render `<caption className="sr-only">`; `Drawer` renders `<div role="dialog" aria-modal="true">`; `useOverlayBehavior` marks non-portal `document.body` siblings `inert` (with `aria-hidden="true"` fallback) and falls back to `#main-content` focus if a trigger unmounts while open.

---

## 4. Primitive & Layout Inventory

- **UI Primitives (`components/ui/`):** `Button`, `IconButton`, `Input`, `Textarea`, `Select`, `Badge`, `Tooltip`, `Divider`, `Skeleton`, `EmptyState`, `ErrorState`, `Alert`, `Panel` (+ subcomponents), `Dialog` (+ subcomponents), `Drawer` (+ subcomponents), `Tabs` (+ subcomponents).
- **Layout Primitives (`components/layout/`):** `AppShell`, `WorkspaceHeader`, `DecisionRegion`, `ContextPanel`, `EvidenceDrawer`.
- **Dev Preview Route:** `/design-system` (`app/design-system/page.tsx`) — development-only inspection showcase using neutral specimen copy only.
