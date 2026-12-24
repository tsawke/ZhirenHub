## Summary

-

## Change Type

- [ ] Feature
- [ ] Fix
- [ ] Documentation
- [ ] Refactor
- [ ] Release

## Privacy and Permission Review

- [ ] No contact field is exposed before mutual acceptance.
- [ ] `PRIVATE` and `MATCH_ONLY` fields are still filtered on the server/cloud function side.
- [ ] Organization and department scope checks are still enforced by API/cloud function.
- [ ] Logs and audit metadata do not include full questionnaire answers, tokens, or contact fields.
- [ ] Demo auth is not enabled for production.

## WeChat / CloudBase Impact

- [ ] No change.
- [ ] Cloud function changed; deployment notes updated.
- [ ] Cloud database collection or index changed; `docs/CLOUDBASE_COLLECTIONS.md` updated.
- [ ] Mini program project config changed; `docs/WECHAT_CLOUDBASE_SETUP.md` updated.

## Database / API Impact

- [ ] No change.
- [ ] Prisma schema changed; seed and `docs/DATABASE.md` updated.
- [ ] API contract changed; `packages/contracts` and `docs/API.md` updated.

## Verification

- [ ] `pnpm install`
- [ ] `pnpm db:reset`
- [ ] `pnpm lint`
- [ ] `pnpm typecheck`
- [ ] `pnpm test`
- [ ] `pnpm build`
- [ ] `pnpm build:weapp`
- [ ] `pnpm security:scan`
- [ ] `pnpm production:check` when production config changed
- [ ] `pnpm release:e2e`

## Release Notes

- [ ] `CHANGELOG.md` updated.
- [ ] `VERSION` and `package.json` version are consistent.
