# Security Specification & Data Invariants

## 1. Data Invariants
1. Every document in `/users/{userId}` can only be read or written by the authenticated, email-verified user whose `request.auth.uid == userId`.
2. Every workspace in `/workspaces/{workspaceId}` has an immutable `ownerId` strictly equal to `request.auth.uid`.
3. Every child document (`groups`, `locations`, `routes`) under `/workspaces/{workspaceId}` MUST verify via `get()` on single-document operations that the parent workspace exists and belongs to `request.auth.uid`, AND stores an immutable `ownerId == request.auth.uid` and `workspaceId == workspaceId`.
4. All `allow list` queries evaluate `resource.data.ownerId == request.auth.uid` directly without performing `get()` or `exists()` lookups.
5. Coordinates (`lat`, `lng`) are strictly bounded (`-90 <= lat <= 90`, `-180 <= lng <= 180`).
6. Bounded arrays (`tags` <= 15 strings, `waypointIds` <= 60 ID strings) enforce length and first-element type/size constraints.
7. Timestamps (`createdAt`, `updatedAt`) are strictly validated against `request.time`, with `createdAt` immutable on updates.

## 2. Dirty Dozen Attack Payloads
1. **Unauthenticated read/write**: `{ auth: null }` attempting to read or write `/workspaces/ws1` -> `PERMISSION_DENIED`.
2. **Unverified email write**: `{ auth: { uid: 'u1', token: { email_verified: false } } }` creating a location -> `PERMISSION_DENIED`.
3. **Identity spoofing on create**: `u1` creating a workspace with `ownerId: 'u2'` -> `PERMISSION_DENIED`.
4. **Ghost/shadow field injection**: `u1` creating a location with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
5. **Orphaned subcollection write**: `u1` creating a location under non-existent `/workspaces/missing_ws/locations/loc1` -> `PERMISSION_DENIED`.
6. **Cross-tenant subcollection write**: `u1` creating a group under `u2`'s `/workspaces/ws_u2/groups/g1` -> `PERMISSION_DENIED`.
7. **ID poisoning (oversized or invalid chars)**: Creating `/workspaces/ws1/locations/../../bad$id` -> `PERMISSION_DENIED`.
8. **Out-of-bounds coordinates**: Creating a location with `lat: 120, lng: -400` -> `PERMISSION_DENIED`.
9. **Array overflow / Denial of Wallet**: Creating a route with 100 `waypointIds` or 25 `tags` -> `PERMISSION_DENIED`.
10. **Immutable field tampering on update**: Updating a location to change `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
11. **Client-spoofed timestamp**: Creating a route with `createdAt: Timestamp(2020-01-01)` instead of `request.time` -> `PERMISSION_DENIED`.
12. **Unfiltered collection list scraping**: Querying `/workspaces` without `where('ownerId', '==', uid)` -> `PERMISSION_DENIED`.
