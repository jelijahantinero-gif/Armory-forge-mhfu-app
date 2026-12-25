# Security Specification — MHFU Armory Forge Discovered Sets

## 1. Data Invariants
1. Every document in `/discoveredSets/{setId}` has `visibility == 'public'`, contains no PII (no email, phone, or address), and stores only non-sensitive MHFU armor IDs, decoration placements, and short display text.
2. Only verified authenticated users (`request.auth != null && request.auth.token.email_verified == true`) may create, update, or delete discovered sets.
3. On create, `ownerId` must equal `request.auth.uid`, `id` must match the path `{setId}`, `createdAt == request.time`, `updatedAt == request.time`, and `visibility == 'public'`.
4. On update, `ownerId`, `id`, `createdAt`, `visibility`, `isCommunityCustom`, `hunterClass`, `weaponSlots`, `pieceIds`, `targets`, and `placements` are immutable. Only the owner may update allowlisted metadata fields (`name`, `category`, `archetype`, `weaponFocus`, `notes`, `tags`, `openSkillTags`, `updatedAt`).
5. On delete, only the owner (`resource.data.ownerId == request.auth.uid`) may delete the document.
6. `allow list` explicitly gates on `resource.data.visibility == 'public'` (no client-delegated filtering).
7. Every string and array field is strictly bounded in size, and every ID matches `^[a-zA-Z0-9_\-]+$` (<= 128 chars).

## 2. "Dirty Dozen" Adversarial Payloads (must return PERMISSION_DENIED)
1. **Unauthenticated create**: write to `/discoveredSets/custom-1` with `request.auth == null`.
2. **Unverified email create**: authenticated user with `email_verified: false` creating `/discoveredSets/custom-2`.
3. **Owner spoofing**: user `uidA` creating a set with `ownerId: "uidB"`.
4. **Shadow field injection**: create payload including an extra field `isAdmin: true`.
5. **ID poisoning**: create at `/discoveredSets/` + `'a'.repeat(200)` or containing `$` / spaces.
6. **Oversized notes DoW**: create with `notes` of length `2000` (exceeds `600`).
7. **Unbounded array injection**: create with `targets` containing `25` items (exceeds `12`) or `placements` containing `50` items (exceeds `24`).
8. **Fake timestamp**: create with client-forged `createdAt` not equal to `request.time`.
9. **Non-owner update**: user `uidB` updating `openSkillTags` on `uidA`'s set.
10. **Immutable field tampering**: owner `uidA` updating `ownerId` or `createdAt` or `pieceIds`.
11. **Value poisoning on update**: owner `uidA` updating `name` to a boolean or empty string or 500 chars.
12. **Non-owner delete**: user `uidB` deleting `uidA`'s set.
