# Implementation Plan

## Phase 1: Workspace Foundation

- Initialize a pnpm workspace named `ZhirenHub` with miniapp, admin, API, shared contracts, matching, design tokens, Prisma, and docs.
- Add strict TypeScript, ESLint, Prettier, Vitest, Playwright, and common scripts.
- Record assumptions and privacy/security design decisions early.

## Phase 2: Shared Domain Layer

- Define shared roles, visibility levels, DTO schemas, unified API responses, RBAC permissions, privacy filters, and file safety helpers.
- Build deterministic roommate matching in `packages/matching` with configurable weights and coverage-aware scoring.
- Add unit tests for matching, time math, privacy filtering, RBAC, file names, token helpers, and validation.

## Phase 3: Data and API

- Model the prototype in Prisma with SQLite for development and PostgreSQL-friendly field shapes.
- Seed demo users, roommate profiles, invitations, groups, organizations, departments, records, files, notifications, audit logs, reports, and settings.
- Implement Fastify `/api/v1` routes with structured errors, server-side authorization, rate limiting, auth/provider abstractions, storage providers, notification providers, and audit logging.

## Phase 4: Mini Program and H5

- Build Taro React pages for login, home, roommate matching, organizations, profile, files, notifications, about, and privacy.
- Provide both local API and CloudBase data-source adapters. H5 uses local API; WeChat mini program can switch to `wx.cloud.callFunction`.
- Implement loading, empty, error, success, privacy notice, and demo-data states.

## Phase 5: Admin Console

- Build a Vite React admin console with independent demo login, dashboard, user management, matching, organizations, work records, file metadata, reports, audit logs, settings, and about pages.
- Keep private fields filtered in admin views and write audit logs for sensitive operations.

## Phase 6: Verification and Handoff

- Run dependency install, DB reset, lint, typecheck, tests, H5/admin builds, and weapp build where the local environment supports Node and pnpm.
- Inspect H5 and admin in browser when browser tooling and local dev servers are available.
- Update README with accurate commands, limitations, CloudBase setup, and WeChat developer tool import steps.
