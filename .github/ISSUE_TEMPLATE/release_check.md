---
name: Release checklist
about: Track a ZhirenHub release candidate
title: "[Release] v"
labels: release
assignees: ""
---

## Version

- Version:
- Target: Experience / Review / Production

## Required checks

- [ ] `CHANGELOG.md` updated.
- [ ] `VERSION` updated.
- [ ] `package.json` version updated.
- [ ] `pnpm release:check` passed.
- [ ] `pnpm security:scan` passed.
- [ ] `pnpm production:check` passed for production release.
- [ ] `pnpm dev` manual smoke passed.
- [ ] `pnpm release:e2e` passed.
- [ ] WeChat Developer Tools preview passed.
- [ ] Experience version tested by at least 3 roles.

## Privacy and compliance

- [ ] Non-official declaration visible.
- [ ] WeChat privacy protection guide updated.
- [ ] Demo auth disabled for production.
- [ ] No secrets, AppSecret, NAS address, or internal IP committed.

## Rollback

- Previous stable version:
- Rollback owner:
- Data backup location:
