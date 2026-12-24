# AGENTS.md

## Directory Guide

- `apps/miniapp`: Taro + React WeChat mini program and H5 preview.
- `apps/admin`: React + Vite administration console.
- `apps/api`: Fastify API, adapters, RBAC checks, and local providers.
- `packages/contracts`: shared DTOs, Zod schemas, RBAC, privacy filters, and validation helpers.
- `packages/matching`: deterministic roommate matching algorithm.
- `packages/design-tokens`: shared brand tokens for miniapp and admin UI.
- `prisma`: SQLite development schema and seed data.
- `docs`: product, architecture, privacy, deployment, and integration notes.

## Common Commands

- `pnpm install`
- `pnpm db:generate`
- `pnpm db:reset`
- `pnpm dev`
- `pnpm lint`
- `pnpm typecheck`
- `pnpm test`
- `pnpm build`
- `pnpm build:weapp`
- `pnpm verify`
- `pnpm release:check`
- `pnpm release:e2e`

## Coding Rules

- TypeScript strict mode stays on.
- Keep API permission checks on the server. Do not rely on hidden frontend buttons.
- Use shared schemas from `packages/contracts` when changing API payloads.
- Use design tokens from `packages/design-tokens`; do not add one-off brand colors.
- Keep logs free of tokens, contact fields, and full questionnaire answers.

## Privacy Red Lines

- Never commit real keys, AppID secrets, NAS addresses, school accounts, or internal IPs.
- Expose contact methods only when the owner explicitly selected `VERIFIED_FRESHMEN` visibility and the viewer is an active, verified student in the same current cohort with no block relationship.
- Keep `PRIVATE` and `MATCH_ONLY` answers out of recommendation cards and admin tables.
- Do not turn health, religion, snoring, or accessibility answers into public novelty labels.

## Change Discipline

- Database model changes must update Prisma migrations, seed data, and `docs/DATABASE.md`.
- API route or DTO changes must update `packages/contracts` and `docs/API.md`.
- Matching algorithm changes must include unit tests in `packages/matching/test`.
- User-facing release changes must update `CHANGELOG.md` and `VERSION`.
- WeChat CloudBase setup changes must update `docs/WECHAT_CLOUDBASE_SETUP.md`.
- A change is done when lint, typecheck, tests, and the relevant build command pass in a Node/pnpm environment.
