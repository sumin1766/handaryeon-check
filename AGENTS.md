<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Regional church statistics use a dedicated SELECT-only shared-password server function resolving the active season internally; this preserves existing storage, fee, and attendee calculations.
- Region display and list exports deduplicate linked submissions by church ID and choose a designated representative's valid address, otherwise the earliest valid confirmed address; this preserves shared classification without automatic name merging or data mutations.
- Both regional views consume the same query and pure aggregation module; this keeps map, subtotals, and exports consistent without introducing persisted aggregates.
- The pre-registration duplicate summary consumes the shared regional query, and intake-only manager deduplication is opt-in at rendering time; this preserves other tabs, source counts and representative actions.
- Embed simplified licensed province SVG paths locally and generate paginated PDF/PNG exports in browser event handlers; this avoids paid map services and server-only rendering dependencies.
- Regional list exports reuse confirmedRegionUnits with an on-demand SELECT-only password-authorized read, and intake/registry people-row counts; this keeps contact data out of the map query and totals consistent without persisted calculations.
- Dashboard and exported maps share path, label geometry and bin definitions; this prevents geographic and legend drift while browser Canvas supplies portable PDF/PNG output.
- MCP uses OAuth with client-claim verification and static reference-only tools; shared-password authorization does not establish OAuth row access, so private camp data remains outside MCP until an explicitly approved identity mapping exists.
- Browser tools mount inside the unlocked app shell and resolve targets from visible permitted navigation; this preserves role and season gates without introducing data mutations.
- Church-list export summaries derive only from unchanged grouped rows, with separate CSV and TSV serializers; this keeps presentation totals consistent and clipboard spreadsheet columns intact without altering server calculations.
- Season reset runs through one admin-only server function that re-verifies the active season and typed name, then calls a service-role-only transactional SQL function scoped by season ID; this guarantees no other season is touched and seasons are never deleted.
- Past-season import for lodgings/places reads the source season into a local draft and writes only to the current season on explicit save; source seasons stay read-only.
- View-only mode blocks every client write except the exact seasons is_active-only update (isSeasonActivationWrite); activation is a season-level switch and must never deadlock behind past-season browsing.
- Deleted registrations move to the isolated registration_trash table (standalone jsonb snapshots, no FKs, service-role only) via trash_season_registrations; restore always creates a new unconfirmed pre-registration with a fresh token, so operating queries never need to know about the trash.
- Pre-registration admin deletes call the same trash_season_registrations RPC (scoped by IDs) as season reset; there is no separate hard-delete path from that screen.
- Confirmed (applied) pre-registrations display members, head count and fee from operating `people` rows tracked by `people.pre_registration_id` (set at confirm, inherited by roster additions); pre-registration originals stay untouched so re-confirm keeps working.
- Change history rows carry `actor` (admin/staff/user, server-resolved) and `details` (lines from `src/lib/change-diff.ts`); roster edits log through `recordRegistryEdit` as resolved entries so they never trigger re-review.
- Attendee edits (rename/category/lodging/add/remove) happen only on /rosters (명단 수정) via per-row people update/insert/delete plus recordRegistryEdit; registry and pre-registration admin attendee views are read-only so person ↔ pre-registration links stay intact.
- Name-tag row building/export lives in src/lib/nametag-rows.ts and is shared by /nametags and the per-church roster detail; never fork the logic.
- Confirmation Alimtalk uses server-only secret reads and verified shared-password authorization; additive service-role delivery records atomically lock each registration, and notification errors never enter the existing confirmation rollback.
- Private shell entry revalidates the session password before rendering; lock clears both query caches, while public apply routes remain outside the gate to preserve intake.
- Menu reads retry twice and use season-local successful copies only for display fallback; editing requires a completed successful server read to avoid overwriting settings during outages.
- Pre-registration confirmation runs inside a persistent server lock (claim/release_registration_operation, no auto-expiry; admins release locks older than 5 minutes); reconfirm rewrites only system note tokens via src/lib/people-note.ts so staff notes survive.
- Additional-payment notice/badge derive from needs_review status plus the sum of unresolved pre_registration_changes.fee_delta (confirm resolves them) and unlinked (person_id null) members; display-only in src/lib/additional-payment.ts, no stored state.
- Public guides use a server-only season table, admin-password-verified dedicated writes/uploads and a pure text parser; public object reads must not grant storage listing or client mutations.
- Guide callouts parse their inner blocks through the shared safe parser; editor-only snapshot history stores text and selection so undo never changes persisted data.
- Public intake and self-edit share denomination options and a selector that preserves legacy free-text values; this avoids divergent choices without changing stored submissions or server validation.
- Admin basic-info edits (church/denomination/manager/phone) use a dedicated lock-wrapped server function that syncs churches only for source='pre' primary-or-sole registrations, with compensating rollback and a resolved zero-fee history row; this keeps reconfirm sync rules and additional-payment status unchanged without DB changes.
- The Expo staff app (expo/) reaches data only through zod operations in src/routes/api/public/mobile-*.ts; the shared password travels as a URL-encoded Bearer value re-verified per call in src/lib/supabase-auth-api.server.ts (role returned as userId), and web server functions share read/save bodies with these routes via *.server.ts helpers so web and app rules cannot drift.
