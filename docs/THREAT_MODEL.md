# Threat Model

## Bulk Scraping Student Profiles

Risk: a user enumerates recommendations or users to collect profiles.

Controls: current-cohort verification, account-state checks, paginated recommendation results, block filtering, server-side contact projection, opt-in contact visibility, and per-candidate match snapshots. Verified freshmen are intentionally allowed to browse all published profiles, so monitoring and incident response remain necessary.

## Verification Enumeration And Replay

Risk: an attacker probes names, student numbers or ID-card numbers, replays an email token, or races two verification or manual-review requests.

Controls: ID-card format and checksum are validated before lookup; the cloud function applies a purpose-separated HMAC and returns a generic mismatch error, never stores or logs the original number, and atomically claims one active current-cohort eligibility. Email request responses do not reveal roster membership; codes are HMAC protected, expire after 10 minutes, allow at most five attempts, and are conditionally consumed once. Manual approval requires student-management permission, an explicit offline-verification confirmation, atomic roster claiming, notification, and audit logging.

## Unauthorized Organization Access

Risk: an organization admin accesses another organization.

Controls: server-side RBAC checks with organization and department context.

## Contact Leakage

Risk: phone, WeChat ID, QQ, or another contact method is returned to an unverified, cross-cohort, disabled, or blocked viewer.

Controls: old records have no valid consent timestamp and remain hidden. A published profile must explicitly choose `VERIFIED_FRESHMEN`; the server then requires both users to be active, verified for the same current cohort, and unblocked. Lobby responses contain only the preferred method and detail responses contain all filled methods.

## Malicious Free Text

Risk: users add sensitive or abusive text.

Controls: length validation, server-side `security.msgSecCheck` before storage, report workflow, admin moderation actions, and user-facing warnings. Production fails closed when content checking is unavailable.

## File Path Traversal

Risk: uploaded names attempt `../`, absolute paths, or executable names.

Controls: `validateSafeFileName`, sanitized storage keys, no absolute path returned.

## Malicious File Upload

Risk: unexpected MIME or very large files.

Controls: MIME allowlist helper, size threshold, local/NAS provider routing, audit logs.

## NAS Credential Exposure

Risk: internal IP or credentials leak to client or repo.

Controls: `NasGatewayProviderStub` includes no real address; clients only call API.

## Invitation Harassment

Risk: repeated invitations bother users.

Controls: rate limiting, block, report, invitation status and audit trail.

## Matching Algorithm Bias

Risk: overclaiming compatibility or using personality as science.

Controls: deterministic explanations, low personality weight, coverage notices, no guarantee claims.

## Admin Abuse

Risk: privileged users view or change sensitive data.

Controls: fixed permission codes, server-side authorization, password plus TOTP, short-lived revocable sessions, reauthentication for sensitive actions, before/after snapshots, filtered admin views, export purpose records, and immutable audit events. The final super administrator cannot be removed.

The protected root administrator is referenced by server-side setting and bound to HMAC-only campus email and/or WeChat identities. Only that account can provision other administrator accounts; raw identifiers, initial passwords, and TOTP secrets are excluded from logs and audit metadata.

## Configuration Manipulation

Risk: an administrator silently changes questionnaire IDs, matching weights, or hard constraints to bias outcomes.

Controls: stable option IDs cannot be reused, only structured fields are accepted, drafts require historical preview before publishing, each recommendation records a configuration version, and published versions can be rolled back with an audit reason.

## Spreadsheet Injection

Risk: a student-controlled value beginning with `=`, `+`, `-`, or `@` executes when an export is opened.

Controls: CSV and XLSX values are neutralized before serialization, sensitive fields require a dedicated export permission, each job stores filters, purpose, operator, hash, expiry, and audit metadata.

## Demo Backdoor in Production

Risk: `DEV_AUTH_BYPASS` is accidentally enabled.

Controls: mock user login and test verification providers refuse production mode, production configuration validation rejects insecure admin/API settings, and the deployment runbook requires an explicit smoke test.
