# IRM Time Clock

**Active deployment: shared database-backed testing.** The normal username/password login (`demo` / `test123`) uses a server-issued session and the existing D1 employee, attendance, timecard, request, schedule and settings routes. Test punches persist and are shared across devices using this account. There are no generated attendance records or browser-only sample workspaces. `ADP_MODE=simulated` disconnects payroll submission; `EMAIL_ENABLED=false` disables outbound email. The older Access setup below describes the inactive identity-provider option, not the current test login. Password test login deliberately refuses production or gateway mode.
Independent, Access-protected employee PWA and Cloudflare Worker API. Shares the geofence policy in `packages/time-clock/policy.js` with the future IRM RMS module.

## Current capabilities
- 500-ft default per-worksite geofence; administrators can set 100–2,000 ft or disable restrictions.
- Employee-level site assignment and access control via a verified Cloudflare Access JWT; employee identities are explicitly provisioned.
- Server-side distance and accuracy checks, fresh GPS reading, audit rows for denied and accepted submissions.
- Idempotent employee punch requests, append-only time punch history, simulation mode clearly labeled.
- Optional **approved ADP gateway contract**, NOT an automatically working ADP integration. A gateway must map the authorized product's event types and verify processing state.
- Standalone PWA static files live in `public/` and are served on the same origin as `/api/*`. The hostname MUST be protected by Cloudflare Access before deploying or sharing it.

## Local/production setup (manual)
1. Request written employer authorization for ADP integration and the location-use policy, including break/shift rules, exceptions, payroll corrections and retention. Confirm ADP product and approved API scopes.
2. D1 database `irm_employees` is bound in `wrangler.toml` with the owner-supplied UUID. Apply migrations and verify the dedicated preview database. Migration `0002_indianapolis_worksite.sql` seeds only the supplied Indianapolis worksite, not employee identities.
3. Configure Cloudflare Access (entire app + API) and set `ACCESS_ISSUER` and `ACCESS_AUDIENCE` secrets/vars. The Worker verifies the Access-signed JWT and rejects unprovisioned subjects.
4. Insert approved employee rows, authorized admin roles and worksite assignments using an administrator-controlled bootstrap procedure (not a public endpoint). The Indianapolis worksite is seeded at latitude 39.80869, longitude -86.05169 with a 500-foot default radius; have the manager confirm that the location marks the required facility entrance or clock-in area.
5. Keep `ADP_MODE=simulated` during development. No punches reach payroll. For real payroll, separately implement, review and deploy an authorized HTTPS ADP gateway; set `ADP_MODE=gateway`, `ADP_GATEWAY_URL`, `ADP_GATEWAY_ALLOWED_HOST` and secret `ADP_GATEWAY_TOKEN`. The gateway accepts `{eventId,workerId,type,worksiteId}` and returns `{state:'PENDING'|'CONFIRMED',reference}`. It MUST implement OAuth, product-specific mapping, idempotency, provider confirmation and reconciliation. This is a contract, not a verified vendor integration.
6. Require HTTPS and Cloudflare Access protection for the entire `workers.dev` hostname before sharing; authenticate both static page and API. Verify browsers, mobiles, geofence accuracy, role boundaries, exceptions, and signed audit/retention policy.
7. Do not use real punch controls as the official payroll clock before employee device testing, security review and ADP validation have been completed.

To enable worksite management in Settings, set `WORKSITE_OWNER_SUBJECT` on the Time Clock Worker to the verified Cloudflare Access subject of the owner's existing active admin account. Run `npx wrangler secret put WORKSITE_OWNER_SUBJECT --config apps/time-clock/wrangler.toml` from the repository root and supply the same subject used to provision that account. Without a matching subject, worksite edits and reassignments are disabled. Saving an assignment in Settings replaces that employee's previous assignments with the selected enabled worksite.

## Payroll calendar

The biweekly calendar is anchored to November 8–21, 2026, with November 27 as its payday. The Timecard API uses Indianapolis calendar dates and Monday at 9 a.m. local time for weekly overtime estimates. Before live payroll, confirm that ADP applies the same boundary during daylight-saving transitions and compare the resulting timecards.

The recurring nationwide U.S. federal holidays are unpaid days off on their observed dates. A Saturday holiday is observed on Friday and a Sunday holiday on Monday. Payday advances to the previous calendar day when it falls on an observed holiday. Set `PAYROLL_HOLIDAYS` only for additional approved one-time closures, using comma-separated Indianapolis dates in `YYYY-MM-DD` format. Actual attendance remains in the timecard. The calendar adds no holiday hours and makes no salary deductions.

The ADP launch integration will supply effective-dated employee salary and hourly pay rates. The preview continues to use its existing test-rate data until the approved compensation sync is available.

## Operational limits
GPS supplied by the browser is untrusted and can be spoofed; server-side calculation does not prove physical presence. Accuracy is limited to 50 meters and a 60-second capture window; the conservative boundary check requires distance plus reported accuracy to be within the radius. A blocked clock-out must have an authorized human correction path so people can report time actually worked. Location coordinates are used for the decision but not retained in punch history. Provider timeouts are marked UNKNOWN, not silently retried to prevent duplicate payroll punches. Pending events need gateway-side reconciliation before any payroll confirmation claim.

The RMS prototype's warehouse mutations, synthetic data, and release gates remain unchanged. Do not copy its demo sign-in into this live-facing application.

An employee can select **Check status** for a pending entry. This queries the configured gateway's read-back endpoint and persists CONFIRMED or FAILED once verified. UNKNOWN results require supervisor reconciliation and are deliberately not automatically retried.

## Temporary test deployment
The Worker is named `irm-time-clock-preview`, with `workers_dev = true` and `preview_urls = true`; the exact `workers.dev` URL is assigned by your Cloudflare account after deployment. This is a **test deployment name**, not an ADP production integration. Configure Cloudflare Access with an allowlist of testing identities before deploying; a public URL exposes employee UI and API traffic to anyone even though API identity is checked. Keep `ADP_MODE=simulated`.

### Verify sign-in after deployment

Use the stable Worker hostname configured in the iOS app. In a private browser, signed-out navigation to both `/` and `/api/me` should start Cloudflare Access login. Sign in and check that `/api/me` returns the expected employee. The Worker checks the Access assertion header first and verifies the application cookie with the same rules when the header is absent.

- `ACCESS_CONFIGURATION_REQUIRED` means the active Worker needs the team HTTPS origin and the exact audience tag of the Access application covering this hostname. Wrangler preserves dashboard variables across deploys.
- `ACCESS_TOKEN_NOT_FORWARDED` means the Worker received neither the assertion header nor a usable application cookie. Verify protection of the exact hostname and API path.
- `ACCESS_TOKEN_INVALID_OR_EXPIRED` means the credential failed verification. Check expiry, the configured issuer and the application-specific audience.
- `ACCOUNT_NOT_PROVISIONED` means Access verification succeeded. Check that the verified Cloudflare subject is associated with the correct active D1 employee.

From repository root, after installing dependencies and configuring the database UUID and Access settings:
```powershell
cd apps/time-clock
npx wrangler d1 migrations apply irm_employees --remote --config wrangler.toml
npx wrangler deploy --config wrangler.toml
```
Do not run these until Cloudflare Access and the D1 binding are configured. The test URL is not guaranteed until Wrangler reports a successful deployment.

## Attendance implementation increment (November 18, 2026)
- Schema migrations 0003 and 0004 add scoped correction requests, supervisor role grants and assignments, schedules, attendance events, in-app notification records, rate/classification history, optional email contacts and inactive identity staging.
- `attendance.js` adds secure application-session-based routes at `/api/attendance/*` for simulation attendance, correction submission/approval, assigned schedules, timecard previews, notifications and restricted admin configuration. Supervisor capabilities are granted through `supervisor_roles` and `supervisor_assignments`; no supervisor role is created in the original employee-role CHECK.
- UI supports six distinct clock/break actions, employee correction requests and statuses, supervisor approval, schedules, and admin staging/pay configuration. Correction approval does not post to ADP. The timecard displays the biweekly period described above.
- Resend adapter uses the requested display sender `IRM Time Clock <clock@alphazonelabs.com>`. **Important:** requested domain `mail.alphazonelabs.com` differs from the From domain `alphazonelabs.com`. Sending is disabled until the exact From domain is verified and keys are securely configured. `EMAIL_ENABLED=false` by default.
- Do not treat archived or current `/api/punches` entries as a complete payroll ledger; the new simulated attendance event stream and old prototype stream are separate pending a reviewed migration plan.
- No live Cloudflare deployment or migration has been executed by this implementation. The worker and app have not been tested against a real identity provider, physical Android kiosk or actual ADP environment.
- Tests have been added under `tests/time-clock-attendance.test.js` and `tests/time-clock-resend.test.js` but successful execution has not been verified. Run `npm ci && npm test && npm run build:web` at repo root and `npx wrangler deploy --dry-run --config apps/time-clock/wrangler.toml` only in an authorized development environment.
- Still incomplete: managed identity provider selection/configuration; email-password sign-in, verified invitations/activation, kiosk ID/PIN and trusted fixed-device presence, offline encrypted request queue, ADP adapter/reconciliation, actual payroll schedule, device test acceptance, reporting accuracy, notification retry/delivery audit policies, archival/retention and production security review.

## Standalone iOS preview builds and simulated location testing (November 19, 2026)

A **separate Expo iOS client** now exists at `apps/time-clock-ios/`. Do not use `apps/mobile` to build it. Repository root convenience scripts:
- `npm run clock:ios:doctor`
- `npm run clock:ios:preview`
- `npm run clock:ios:ota:preview`

Before EAS build/OTA, install iOS app dependencies, verify SDK-compatible versions via `npx expo install --fix`, configure `EXPO_PUBLIC_CLOCK_URL` with a deployed and Access-protected HTTPS time-clock origin, create the separate EAS project with `eas init` and supply its actual `EAS_PROJECT_ID`. Configure Apple Developer provisioning and internal testers. Expo OTA changes JS/assets only and requires an installed native app with matching runtime. Nothing has been built or deployed from this session; build validation is pending.

**Preview location bypass:** Preview Wrangler config uses `APP_ENV=preview`, `ADP_MODE=simulated`, `CLOCK_TESTING_ENABLED=true` and `PREVIEW_DISABLE_GEOFENCE=true`. All four server-controlled values must match to bypass location checks. Both the original punch path and the newer attendance path use the same policy. Bypass applies only to enabled worksites and emits simulated/non-payroll status; it cannot be requested by a client. Set `PREVIEW_DISABLE_GEOFENCE=false` to test real GPS/geofencing. In production or ADP gateway mode the bypass automatically fails closed. Do not deploy this preview configuration as payroll production.

## Rollout implementation and activation

- Apply and verify migration `0005_rollout_operations.sql` before deploying this revision. It adds email delivery records, reminder deduplication, supporting indexes, and provider status fields. Use a dedicated staging or production D1 database, capture a recovery bookmark before applying migrations, and verify recovery against a disposable database. Run the repository tests and the Time Clock Wrangler dry run.
- The Settings attendance report limits supervisors to their assigned employees. It includes timestamped attendance state, scheduled versus worked hours, correction status and GPS exception summaries. Approved corrections are included as separate timecard entries with payroll state `NOT_SUBMITTED`. Original punch rows are preserved.
- Employees can unlock an encrypted offline correction vault with a device passphrase. A signed-in setup caches the app shell for offline use. Drafts enter supervisor review only after the same employee signs in online; drafts waiting to sync do not create payroll entries. Use personal browser profiles for this feature. Browser storage clearing removes drafts that have not synced.
- The scheduled Worker deduplicates 35- and 40-hour reminders and flags scheduled shifts without a clock-in for review. Configure `ATTENDANCE_DEVIATION_MINUTES` with the approved early/late tolerance to enable those notices. Reports show the measured deviation regardless of the alert threshold.
- Email delivery uses a durable outbox, employee preference, provider idempotency key and delivery history. Enable email only after verifying the exact From domain and provisioning credential scopes to send and read status. Review Failed, Bounced and Unconfirmed counts in Settings. The in-app inbox and email delivery history have separate lifecycles.
- The current Clock sends and reconciles punches through the configured gateway contract after ADP approval. Production rejects simulated punch submission. Keep the preview in simulation until approved product mappings, sandbox acceptance, employee IDs, credentials and production environment are ready. ADP correction posting and salary/hourly rate sync need their approved product endpoints and permissions.
- Production onboarding and invitations need the chosen identity provider and verified sender. Kiosk activation needs the approved managed Android device policy, a trusted device enrollment method, physical placement validation and employee PIN acceptance. Verify shared-device session expiry, GPS and iPhone WebView behavior on physical devices. Apply real retention or legal-hold rules only after approval. Configure the owner last.

## Access application recovery

After recreating the Cloudflare Access application, update `ACCESS_AUDIENCE` in this app’s `wrangler.toml` to the new application AUD tag and deploy the Time Clock Worker. Retest sign-in with a fresh browser session. The December 4, 2026 configuration update reconnects the recreated application; employee provisioning remains separate.

## Cloudflare Git build settings

Use `main` with root directory `apps/time-clock`, an empty build command, and deploy command `npx wrangler deploy --config wrangler.toml`. This app serves static files directly and has no `build` script. Its committed `package-lock.json` supports Cloudflare’s automatic `npm ci` dependency installation; keep it in sync with this directory’s `package.json` using `npm install` from this directory. Repository CI checks this standalone install and its Worker dry run. The Worker imports shared policy files from `../../packages/time-clock`; keep the complete repository checkout available to the build.

## Shared test login and persistence

Open the normal Time Clock URL in web or iOS and sign in with username `demo`, password `test123`. This is one shared test identity: both testers see and add to the same attendance history. Data stays in the existing `irm_employees` D1 database after reload, sign-out, app closure and deployment. No seed punches, fake employee roster, prefilled timecard, sample adapter, demo banner or in-memory attendance store is used.

`CLOCK_AUTH_MODE=password`, `APP_ENV=preview`, `ADP_MODE=simulated`, and `CLOCK_TESTING_ENABLED=true` must all be present. Test password mode fails closed in production or gateway mode. API requests use an HttpOnly, Secure, SameSite cookie; sessions expire after 12 hours and are revoked on sign-out. Password hashes and session-token hashes are stored server-side, with persistent login throttling. The known shared test credential is not suitable for production.

Migration `0006_password_test_sessions.sql` adds only login/session/rate-limit tables and does not erase or modify attendance rows. The preview also idempotently creates these tables on first login so an ordinary Worker deployment works with the existing database and does not require a manual migration. It reuses the sole active administrator if one exists, preserving that person's historical punches and worksite assignments. If there are multiple administrators or none, it creates a shared Test User administrator; previous employees and punches remain visible through the administrator attendance report. No existing credentials or records are overwritten. If the original tables/migrations 0001–0005 are missing, apply the existing migrations before testing; login reports storage unavailability rather than fabricating data.

The code does not require Cloudflare Access. Remove any leftover preview Access policy in the dashboard if it still intercepts the hostname. No EAS rebuild is needed for the shared PWA changes when the installed iOS app already points to this Worker URL.

All original server-side punch sequencing, idempotency, worksite policy, correction review, reports and role checks remain active. Simulated ADP state indicates a disconnected payroll provider; it does not mean records are disposable browser fixtures. Email stays disabled and no ADP request is sent in simulated mode. The current preview location bypass remains as previously configured; set `PREVIEW_DISABLE_GEOFENCE=false` to test actual location enforcement.

Before production, back up and explicitly review/clear the test database in a separate authorized cleanup step, replace the shared credentials/authentication mode, configure real employee identities, and obtain ADP configuration and acceptance. This change deletes no previous test punches and does not turn on payroll.

### Login startup recovery

The username/password form is rendered directly in HTML. Startup requests and imports have a 10-second timeout with a retry action. Current session cookies are checked before showing the form. Credentials are validated by the Worker; the client contains no successful-login shortcut. Closing a tab does not delete records or invalidate another tester's session.
