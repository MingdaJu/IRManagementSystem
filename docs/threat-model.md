# Threat Model

This document summarizes the main security risks considered in the implementation and how the current code reduces them.

## 1. IDOR and tenant isolation

**Risk:** An attacker may guess a `workspaceId` or `incidentId` and try to access data from another workspace.

**Mitigation:**

- Every workspace-scoped route runs through the auth middleware and then a workspace membership check.
- The data layer always filters by `workspaceId` when reading incidents, members, and audit logs.
- Non-members always receive `404` on workspace-scoped resources, so the API does not reveal whether the workspace exists.

**Residual risk:** If a valid member account is compromised, the attacker can still access data inside that workspace until the session is revoked or expires.

## 2. Stolen bearer token

**Risk:** A stolen bearer token can be replayed by an attacker before it expires.

**Mitigation:**

- Each login or registration creates a new server-side session record.
- The JWT carries both the user id (`sub`) and the session id (`sid`).
- The auth middleware verifies the JWT signature, loads the session by `sid`, and rejects revoked or expired sessions.
- Logout revokes only the current session, so the token stops working even if the JWT has not yet expired.
- Session expiry is derived from the JWT `exp` claim, so the token expiry and the database session expiry stay aligned.

**Residual risk:** This is still a bearer-token system, so a token remains usable until it expires or the matching session is revoked.

## 3. Session replay after logout

**Risk:** A user logs out, but an old token is replayed later.

**Mitigation:**

- Logout flips the current session to revoked instead of deleting the user.
- The auth middleware rejects any request whose session has `revokedAt` set.
- Because the session id is checked on every authenticated request, a logged-out token cannot be reused.

**Residual risk:** If a token is copied before logout, it can still be used until the logout request is processed.

## 4. Idempotency replay

**Risk:** A client retries a create request and accidentally creates duplicate incidents.

**Mitigation:**

- Incident creation requires an `Idempotency-Key` header.
- The request body is normalized into canonical JSON before comparison.
- The idempotency record is stored per workspace and has a 24-hour TTL.
- The same workspace + same key + same canonical body returns the original incident instead of creating a duplicate.

**Special case:** If the incident linked to a key was soft-deleted, the same key + same body may create a fresh incident again. That keeps restore/recreate flows usable.

## 5. Privilege escalation

**Risk:** A viewer or member may try to perform admin-only actions such as managing members, deleting incidents, or restoring incidents.

**Mitigation:**

- Route-level role gates enforce the minimum role consistently.
- The workspace role order is centralized in `ROLE_ORDER`.
- The last owner is protected so a workspace cannot be left without an owner.

**Residual risk:** A legitimate admin or owner still has broad power inside the workspace, which is expected by the product model.

## 6. Audit log tampering

**Risk:** Someone may try to alter or delete audit history.

**Mitigation:**

- The API does not expose update or delete endpoints for audit rows.
- SQLite triggers block direct `UPDATE` or `DELETE` statements against `audit_logs`.
- Audit records are append-only by design.
