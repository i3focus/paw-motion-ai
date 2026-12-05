# PawMotion AI — agent notes

## Git workflow (user preference)

- **Always commit the work and push to the remote branch when the task is done.** Do not leave changes uncommitted in the working tree, and do not wait for the user to ask for the push.
- The user communicates in Portuguese (pt-BR); reply in Portuguese.

## Stack

- `backend/`: Kotlin, Spring Boot, Java 21, PostgreSQL/PostGIS, Flyway. Tests: `./gradlew test` (targeted: `./gradlew test --tests 'com.pawmotionai.feed.FeedApiIT'`). Uses Testcontainers — Docker must be running.
- `frontend/`: React 19, Vite, Tailwind 4. Verify with `npm run typecheck`, `npm test`, `npm run build`.
- `mobile/`: Expo, React Native, expo-router. Verify with `npm run typecheck` and `npm test` (plain `npm test` — Jest does not accept `--run`).
- `packages/api-client`: types generated from `docs/api/openapi.yaml` via `npm run generate` (runs backend `OpenApiExportIT`, so Docker is needed). Typecheck: `npm run typecheck`.

## Gotchas

- If Gradle fails hashing files like `output 2.bin` or `Foo 2.class`, the build directory has duplicate Finder-style copies — run `./gradlew clean` (or `cleanTest`) and retry.
- Feed sponsored cards come from `/api/feed` interleaving (placement `FEED_CARD`), not from `/api/discover`. Geo-targeted campaigns require the client to send `lat/lng` or the viewer to have a profile location; otherwise they are excluded before ranking.
- Campaigns are created as `DRAFT` and only serve when `ACTIVE` (submit → approve); editing moderated content while paused can revoke approval.

## Ads / sponsored delivery debugging

- `docker compose logs backend | grep "sponsored delivery"` — one INFO line per first-page feed request with candidate count and the exact per-campaign rejection reason (species/breed/geo targeting, with both sides of the comparison). First stop whenever a campaign "does not appear" in the feed.
- The partner campaign detail page has a client-side delivery diagnosis banner (status, schedule, media, formats, non-canonical species values).
- Discover page shows ALL active campaigns regardless of format or targeting — appearing there proves nothing about feed delivery. Feed requires the `FEED_CARD` format plus viewer targeting match.
- Campaign editing is locked while ACTIVE by design (targeting is part of the approved content hash). Flow: Pause delivery → edit → Save changes → Resume delivery (goes back to IN_REVIEW when content changed) → Approve & go live.
- Species targeting is strict equality against canonical values (DOG/CAT/BIRD/RABBIT/OTHER); empty means all pets. Legacy free-text values (e.g. "PETS EM GERAL") match nothing and silently zero delivery.
- Feed insertion cadence: first sponsored after the 5th organic card, then every 5; small feeds get one trailing card; never first, never consecutive.
