# AGENTS.md — CampaignOS Frontend (`apps/web/`)

## Ownership & Scope
- **Owner:** Member 3 (Frontend & Product Experience).
- **Exclusive directory:** `apps/web/` only. Never modify `backend/`, `ml/`, `contracts/`, `data/`, `artifacts/`, or root configs (`README.md`, `.gitignore`, `.env.example`, `requirements.txt`, etc.) without team approval.
- **Package management:** Standalone `npm` inside `apps/web/` (`apps/web/package.json` + `apps/web/package-lock.json`). Do not use `pnpm` or create a root workspace.

## Authoritative Product Rules (*Spend It Right* — EnCode UDGAM 2027 · Live2.ai)
- Build an **AI-native creator campaign decision workspace**, not a conventional BI analytics dashboard, influencer search directory, or generic chatbot.
- Present the three backend agents (**Trend Scout**, **Influencer Intel**, **Campaign Auditor**) as **one coherent experience**, surfacing disagreements and trade-offs explicitly.
- **Privacy & non-accusatory wording:** Hide real creator names in UI/submissions (preserve `creator_id`) and present suspicious metrics neutrally as items to check, never as accusations.
- **No invented numbers:** Every figure must originate from backend models/data or manager inputs; clearly label simulated figures (e.g., prices/campaigns).

## Contract-First Integration Rules
- `contracts/` at the repository root is the single source of truth for API schemas and example payloads.
- Do not invent speculative creator, campaign, plan, or prediction DTOs in `apps/web/types/` or fake production payloads in `apps/web/mocks/` before `contracts/` is published.
- Use `NEXT_PUBLIC_API_BASE_URL` (via `lib/env.ts` and `lib/api-client.ts`) for all backend communication; never hardcode or guess backend ports.
- Follow shared data conventions:
  - `snake_case` JSON keys
  - Integer INR monetary values (`formatInr` in `lib/formatters.ts`)
  - Normalized `0..1` rates (`formatRate` in `lib/formatters.ts`)
  - ISO-8601 date strings (`formatIsoDate` in `lib/formatters.ts`)
  - Preserve `creator_id`, `item_id`, model version, baseline, and confidence fields
  - Display `low` / `p50` / `high` quantile ranges verbatim (`formatQuantileRange` in `lib/formatters.ts`); never treat `p50` as an arithmetic mean.

## Verification Commands (Run inside `apps/web/`)
- `npm run typecheck`
- `npm run lint`
- `npm run test`
- `npm run build`

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
