# System Invariants

This document lists the core rules that must always hold in the system, along with the test that enforces each rule.

## 1. Non-members must not be able to tell whether a workspace exists

- Rule: workspace-scoped resources return `404` to users who are not members of that workspace.
- Enforced by test: `non-member cannot read workspace incidents`

## 2. Creating an incident must be idempotent within the idempotency window

- Rule: the same workspace + the same idempotency key + the same canonical request body must return the same incident instead of creating a duplicate.
- Enforced by test: `idempotency same key and same body returns a single incident`

## 3. Audit logs must be append-only

- Rule: the API must never update or delete existing audit rows, and the SQLite trigger must also block direct writes.
- Enforced by test: `audit log is append-only`

## 4. The last owner of a workspace must not be removed or demoted

- Rule: every workspace must always keep at least one owner.
- Enforced by test: `cannot remove the last owner`

## 5. The default incident feed must exclude soft-deleted incidents

- Rule: `deletedAt IS NULL` is the default filter for incident list queries.
- Enforced by test: `soft-deleted incidents stay out of the default cursor feed`
