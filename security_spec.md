# Security Specification — ContábilClaro (Phase 0)

## 1. Data Invariants

1. **Tenant Isolation**: Every document lives under `/users/{userId}/...` and carries `ownerId == userId == request.auth.uid`. Cross-user reads, lists, creates, updates, and deletes are strictly denied.
2. **Email Verification Gate**: All mutating writes (`create`, `update`, `delete`) require `request.auth != null && request.auth.token.email_verified == true`.
3. **Immutable Ownership & Temporal Integrity**: `ownerId` and `createdAt` can never change after creation; `createdAt == request.time` on create and `updatedAt == request.time` on create/update.
4. **Strict Key Allowlists & Size Bounds**: Every `create` verifies `hasAll` and `hasOnly` (blocking shadow fields). Every `string` is strictly bounded with `.size()`. Every document ID path variable matches `^[a-zA-Z0-9_\-]+$` (<= 128 chars).
5. **Terminal State Locking on Invoices**: Once an invoice reaches `status == 'cancelled'`, NO further updates are allowed. Allowed transitions: `draft -> draft | authorized | cancelled`, `authorized -> authorized (only metadata/linkedTransactionId) | cancelled`.
6. **Bounded Arrays**: Invoice `items` list is strictly bounded `1 <= items.size() <= 15` and validates the first element is a map.
7. **PII Protection**: Company profile (`cnpj`, `emailFiscal`, `telefone`, `endereco`) and invoice customer PII are strictly owner-only — zero blanket reads.
8. **Secure List Queries**: Every `allow list` verifies `request.auth.uid == userId && resource.data.ownerId == request.auth.uid`.
9. **Immutable Audit Logs**: `imports/{importId}` records cannot be updated once created.

## 2. The "Dirty Dozen" Payloads

1. **Cross-Tenant Read**: User B attempts `get /users/userA/transactions/tx1` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: User with `email_verified: false` attempts `create /users/userA/transactions/tx1` -> `PERMISSION_DENIED`.
3. **OwnerId Spoofing**: User A creates transaction with `ownerId: "userB"` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: User A creates transaction with extra key `isAdmin: true` -> `PERMISSION_DENIED`.
5. **ID Poisoning**: User A writes to `/users/userA/invoices/` + `'a'.repeat(200)` -> `PERMISSION_DENIED`.
6. **Client Timestamp Forgery**: User A creates transaction with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> `PERMISSION_DENIED`.
7. **Negative / NaN / Absurd Amount**: User A creates transaction with `amount: -500` -> `PERMISSION_DENIED`.
8. **Terminal State Bypass**: User A updates invoice already in `status: 'cancelled'` back to `'authorized'` -> `PERMISSION_DENIED`.
9. **Unbounded Array Bomb**: User A creates invoice with `items` containing 50 elements -> `PERMISSION_DENIED`.
10. **Immutable Field Mutation**: User A updates transaction changing `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
11. **Value Poisoning on Update**: User A updates whitelisted key `status` on transaction to `"hacked_status"` -> `PERMISSION_DENIED`.
12. **Blanket List Scraping**: User B executes `list /users/userA/invoices` -> `PERMISSION_DENIED`.
