# VitaChow Firestore Security Specification

## 1. Data Invariants
1. Every document under `/users/{userId}` and `/users/{userId}/dayLogs/{dateId}` belongs strictly to the authenticated, email-verified user whose `request.auth.uid == userId`.
2. `ownerId` is immutable after creation (`incoming().ownerId == existing().ownerId == userId`), and `createdAt` on `/users/{userId}` is immutable (`incoming().createdAt == existing().createdAt`).
3. All timestamps (`createdAt`, `updatedAt`) must match `request.time`.
4. All IDs (`userId`, `activeCharacterId`) and `dateId` (`YYYY-MM-DD`) are length-bounded and regex-validated.
5. Arrays are strictly size-bounded (`unlockedCosmetics.size() <= 100`, `entries.size() <= 80`, `mealsRewarded.size() <= 4`, `bonusGoalsRewarded.size() <= 4`).
6. No PII (`email`, `phone`, `address`) is stored in Firestore user documents; identity comes from Firebase Auth tokens.

## 2. Dirty Dozen Adversarial Payloads
1. Unauthenticated read/write to `/users/uid1`.
2. Authenticated user `uid2` reading `/users/uid1` (cross-tenant read).
3. Unverified email user (`email_verified == false`) writing `/users/uid1`.
4. Shadow field injection (`isAdmin: true`) on `/users/uid1` create/update.
5. Identity spoofing (`ownerId: 'uid2'` inside `/users/uid1`).
6. Changing immutable `ownerId` or `createdAt` during update.
7. Client-forged timestamp (`updatedAt` != `request.time`).
8. Oversized `activeCharacterId` (1,500 chars) or invalid characters (`../admin`).
9. Unbounded `unlockedCosmetics` array (> 100 elements) or invalid first element type.
10. Invalid `dateId` path (`not-a-date` instead of `YYYY-MM-DD`) or mismatched `date != dateId`.
11. `entries` array exceeding 80 items or `xpEarnedToday > 200` / `coinsAwarded > 20`.
12. Negative `coins`, negative `waterMl`, or negative `steps` poisoning numeric invariants.
