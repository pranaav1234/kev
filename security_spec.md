# Kaveri Buildcraft — Firestore Security Specification (Phase 0)

## Data Invariants
1. **Default Deny**: No unmatched Firestore path is readable or writable.
2. **PII Isolation**: Customer PII in `enquiries` and `contactMessages` (name, email, phone, address) can be **created** by unauthenticated visitors during booking, but **cannot** be read, listed, updated, or deleted by anyone except a verified administrator.
3. **Admin Identity**: Admin access requires `request.auth != null && request.auth.token.email_verified == true` AND either `request.auth.token.email == 'pranaavsn2006@gmail.com'` OR an allowlist entry at `/admins/$(request.auth.uid)`.
4. **No Self-Assigned Roles**: Public visitors and unverified users cannot write to `/admins/{uid}`.
5. **Strict Create Integrity on Public Intake**:
   - Every public `enquiry` create MUST start with `status == 'New'`, `assignedStaff == ''`, `internalNotes == ''`, valid `enquiryNumber` (`^KB-ENQ-[A-Z0-9-]+$`), `createdAt == request.time`, `updatedAt == request.time`, and exact allowed keys.
   - Every public `contactMessage` create MUST start with `status == 'New'`, `createdAt == request.time`, and exact allowed keys.
6. **Immutable Fields & Temporal Integrity**: `createdAt`, `enquiryNumber`, and `bookingNumber` cannot be altered after creation. `updatedAt` must equal `request.time`.
7. **Append-Only Audit Log**: `auditLogs` can only be created and read by admins; updates and deletes are unconditionally denied.
8. **Size & Type Hardening**: Every document ID passes `isValidId()`, every string has explicit min/max length bounds, and every list has a strict max size cap.

## Dirty Dozen Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Public PII Read**: Unauthenticated `GET /enquiries/abc123` -> DENIED.
2. **Public PII Scrape**: Unauthenticated `LIST /enquiries` -> DENIED.
3. **Unverified Admin Spoof**: Auth user with `email: 'pranaavsn2006@gmail.com'`, `email_verified: false` reading `/enquiries` -> DENIED.
4. **Shadow Field Injection on Enquiry Create**: Public create including `{ ..., isAdmin: true, verified: true }` -> DENIED (`hasOnly`).
5. **Status Skipping on Enquiry Create**: Public create with `status: 'Converted'` -> DENIED (`status == 'New'`).
6. **Staff Note Injection on Enquiry Create**: Public create with `internalNotes: 'Approved free work'` -> DENIED.
7. **Timestamp Forgery on Enquiry Create**: Public create with client timestamp `createdAt: '2020-01-01'` -> DENIED (`request.time`).
8. **Document ID Poisoning**: Public create at `/enquiries/` with 500-character ID or spaces/symbols -> DENIED (`isValidId`).
9. **Oversized Message Poisoning**: Public create on `/contactMessages` with 100KB `message` -> DENIED (`size() <= 3000`).
10. **Non-Admin Catalog Write**: Unauthenticated `UPDATE /services/s1` -> DENIED.
11. **Self-Privilege Escalation**: Signed-in non-admin user `CREATE /admins/{theirUid}` -> DENIED.
12. **Audit Log Tampering**: Even admin `UPDATE /auditLogs/log1` or `DELETE /auditLogs/log1` -> DENIED.
