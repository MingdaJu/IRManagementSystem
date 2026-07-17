# Workspace Incident Tracker

A complete multi-tenant incident tracker: React frontend + Node.js/Express backend + SQLite database.

## Project Overview

- `client`: React + Vite frontend
- `server`: Node.js + Express API
- Database: SQLite (Node 22 built-in `node:sqlite`)
- Authentication: JWT access token + per-session revocation
- Goal: implement the Stage A core platform and extend it with Stage B soft delete / restore capabilities in the same codebase

## Quick Start

### 1. Start the backend

```bash
cd server
npm install
copy .env.example .env
npm run dev
```

### 2. Start the frontend

```bash
cd client
npm install
npm run dev
Optional: copy .env.example to .env if you want to override the API base URL.
```

Open `http://localhost:5173`

## Environment Variables

### `server/.env`

- `PORT=4000`
- `JWT_SECRET=replace-with-a-long-random-string`
- `JWT_EXPIRES_IN=12h`
- `SQLITE_PATH=./data/workspace-incident.sqlite`

### `client/.env`

- `VITE_API_BASE=http://localhost:4000/api`

## Data Model

### users

- `id`
- `name`
- `email`
- `passwordHash`
- `createdAt`
- `updatedAt`

### sessions

- `id`
- `userId`
- `createdAt`
- `expiresAt`
- `revokedAt`

### workspaces

- `id`
- `name`
- `createdBy`
- `createdAt`
- `updatedAt`

### workspace_members

- `id`
- `workspaceId`
- `userId`
- `role` (`owner` | `admin` | `member` | `viewer`)
- `createdAt`
- `updatedAt`

### incidents

- `id`
- `workspaceId`
- `title`
- `description`
- `status` (`open` | `investigating` | `resolved`)
- `severity` (`low` | `medium` | `high`)
- `version`
- `createdBy`
- `createdAt`
- `updatedAt`
- `deletedAt`

### audit_logs

- `id`
- `workspaceId`
- `actorId`
- `action`
- `entityType`
- `entityId`
- `metadata`
- `createdAt`

## Key Invariants

- Non-members always get `404` to hide whether a workspace / incident exists
- `Idempotency-Key` is scoped to a workspace, with a TTL of 24 hours
- `PATCH /incidents/:id` uses optimistic locking and returns `409` on version conflict
- Resolved incidents cannot change severity and return `422`
- Active incident titles must be unique within the same workspace
- The last owner cannot be removed or demoted
- The default list does not include soft-deleted incidents
- Audit logs are append-only and cannot be updated or deleted

## API Summary

### Auth


| Method | Path                 | Description                                       |
| ------ | -------------------- | ------------------------------------------------- |
| `POST` | `/api/auth/register` | Register with email + password and return a token |
| `POST` | `/api/auth/login`    | Log in and return a token                         |
| `GET`  | `/api/auth/me`       | Current user                                      |
| `POST` | `/api/auth/logout`   | Revoke the current session                        |

Registration derives the display name from the email local part, so the UI still has a friendly name without asking for a separate `Your name` field.

### Workspaces


| Method   | Path                                  | Description                                      |
| -------- | ------------------------------------- | ------------------------------------------------ |
| `POST`   | `/api/workspaces`                     | Create a workspace; the caller becomes the owner |
| `GET`    | `/api/workspaces`                     | List workspaces visible to the current user      |
| `GET`    | `/api/workspaces/:id/members`         | List members, admin+                             |
| `POST`   | `/api/workspaces/:id/members`         | Invite a member, admin+                          |
| `PATCH`  | `/api/workspaces/:id/members/:userId` | Update member role, admin+                       |
| `DELETE` | `/api/workspaces/:id/members/:userId` | Remove member, admin+                            |

### Incidents


| Method   | Path                                                | Description                                                              |
| -------- | --------------------------------------------------- | ------------------------------------------------------------------------ |
| `POST`   | `/api/workspaces/:id/incidents`                     | Create incident, member+, requires`Idempotency-Key`                      |
| `GET`    | `/api/workspaces/:id/incidents`                     | Cursor pagination, supports`status`, `limit`, `cursor`, `includeDeleted` |
| `GET`    | `/api/workspaces/:id/incidents/:incidentId`         | Detail view; soft-deleted incidents return`404`                          |
| `PATCH`  | `/api/workspaces/:id/incidents/:incidentId`         | Optimistic-lock update                                                   |
| `DELETE` | `/api/workspaces/:id/incidents/:incidentId`         | Soft delete, admin+                                                      |
| `POST`   | `/api/workspaces/:id/incidents/:incidentId/restore` | Restore, admin+                                                          |

### Audit


| Method | Path                        | Description          |
| ------ | --------------------------- | -------------------- |
| `GET`  | `/api/workspaces/:id/audit` | Newest-first, admin+ |

Stage B audit events include:

- `incident.deleted` with `title` and prior `status` in `metadata`
- `incident.restored` with `title` and prior `status` in `metadata`

## Cursor Pagination

Lists are ordered by `createdAt DESC, id DESC`. `cursor` is an opaque token containing a base64url-encoded `{ createdAt, id }`.

Responses include `nextCursor`. The client can pass it back as-is.

## Idempotency

Creating an incident requires the `Idempotency-Key` header.

- Same workspace + same key + same canonical body: return the same incident
- Same workspace + same key + different canonical body: return `422`
- If the incident for a key was soft-deleted, reusing the same key + same body can create a new incident
- The canonical body is the JSON string after recursive key sorting, so field order does not affect the result

## Security Notes

### Impact of a stolen bearer token

An attacker can use the token before it expires to call APIs and access workspace data they are allowed to reach.

### Token TTL

Default is `12h`, configurable through `JWT_EXPIRES_IN`.

### Per-session revoke

Each login/register flow creates a new session and embeds `sid` into the JWT.
Logout revokes only the current session, so other devices are not affected.

## ADR

See [docs/adr.md](./docs/adr.md)

## Threat Model

See [docs/threat-model.md](./docs/threat-model.md)

## System Invariants

See [docs/invariants.md](./docs/invariants.md)

## Tests

Backend tests:

```bash
cd server
npm test
```

Frontend tests:

```bash
cd client
npm test
```

Frontend coverage:

```bash
cd client
npx vitest run --coverage --environment jsdom
```

Backend coverage:

```bash
cd server
npm test -- --experimental-test-coverage
```

Coverage snapshot:


| Area     | Line coverage | Branch coverage | Function coverage |
| -------- | ------------- | --------------- | ----------------- |
| Frontend | 76.38%        | 70.66%          | 63.04%            |
| Backend  | 91.47%        | 70.97%          | 87.05%            |

Test coverage:

Frontend tests cover the auth shell, dashboard rendering, workspace/member UI states, incident panel states, and the controller flows behind them.

1. Non-members cannot read workspace incidents
2. Viewers cannot create incidents
3. Same idempotency key + same body creates only one incident
4. Same idempotency key + different body returns 422
5. Stale version returns 409 and includes the current incident
6. Resolved + severity change returns 422
7. The last owner cannot be removed
8. Duplicate active title returns 409
9. Audit is append-only
10. Cross-workspace access is blocked
11. Restore is blocked by active title conflict
12. Default list does not include soft-deleted incidents
13. Members cannot restore
14. Same idempotency key can create a new incident after soft delete
15. Malformed cursor returns 400

To run both backend tests and the frontend build from the repository root:

```bash
npm test
```

## Time Spent

- Stage A: about 8 hours
- Stage B: about 4 hours
- Documentation: about 1.5 hours

## AI Usage

I used Codex for the following, all reviewed and adjusted before committing:

- **Frontend CSS**: AI helped generate the base layout, spacing, and initial class naming for the workspace and incident list views.
- **TypeScript type definitions**: I used AI to help me shape and refine the TypeScript types, then I adjusted them to match the actual code and data flow.
- **Hook refactoring**: I used AI to review `useAppController.ts` and help me split the logic into smaller, more focused hooks and controllers when the file started getting too large.
- **API learning**: I used AI to help me understand idempotency design and apply it correctly in this project.
- **SQL review**: I used AI to check my SQL statements and catch possible query or constraint issues before I ran them.
- **Code review pass**: I used AI to review implementation for missing edge cases before writing tests — it flagged that I hadn't handled the case where
  `Idempotency-Key` reuse happens after a soft delete. I then designed and wrote the fix and the corresponding test myself.
- **Documentation polish**: I used AI to tighten the wording in the README and docstrings after I wrote the technical content.

The final business rules, boundary behavior, and test results were manually reviewed and confirmed by me.
