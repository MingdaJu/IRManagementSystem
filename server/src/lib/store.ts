const crypto = require("node:crypto");
const { openDatabase } = require("./database");
import type { AuditEntry, Incident, IncidentSeverity, IncidentStatus, Role, Session, User, Workspace, WorkspaceMember } from "../types";
import type { DatabaseSync } from "node:sqlite";

const ROLE_ORDER = {
  viewer: 0,
  member: 1,
  admin: 2,
  owner: 3
};

function nowIso(): string {
  return new Date().toISOString();
}

function raise(status: number, message: string, extra: Record<string, unknown> = {}) {
  const typedError = new Error(message) as Error & { status: number } & Record<string, unknown>;
  typedError.status = status;
  Object.assign(typedError, extra);
  return typedError;
}

function stableNormalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    // Normalize nested array items recursively.
    return value.map((item) => stableNormalize(item));
  }

  if (value && typeof value === "object") {
    // Sort object keys and drop undefined values so the same data always stringifies the same way.
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
      .forEach((key) => {
        sorted[key] = stableNormalize(record[key]);
      });
    return sorted;
  }

  return value;
}

function canonicalJson(value: unknown): string {
  // Normalize object keys before stringifying so logically equal bodies stay comparable.
  return JSON.stringify(stableNormalize(value));
}

function sha256(text: string): string {
  // Hash the canonical body so idempotency checks can compare a compact fingerprint.
  return crypto.createHash("sha256").update(text).digest("hex");
}

function toUser(row: any): User | null {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

function toSession(row: any): Session | null {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.userId,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    revokedAt: row.revokedAt
  };
}

function toWorkspace(row: any): Workspace | null {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

function toMember(row: any): WorkspaceMember | null {
  if (!row) return null;
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    userId: row.userId,
    role: row.role,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    user: row.userId
      ? {
          id: row.userId,
          name: row.name,
          email: row.email
        }
      : undefined
  };
}

function toIncident(row: any): Incident | null {
  if (!row) return null;
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    title: row.title,
    description: row.description ?? "",
    status: row.status,
    severity: row.severity,
    version: row.version,
    createdBy: row.createdBy,
    creatorEmail: row.creatorEmail || undefined,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt ?? null
  };
}

function toAudit(row: any): AuditEntry | null {
  if (!row) return null;
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    actorId: row.actorId,
    actorName: row.actorName || undefined,
    actorEmail: row.actorEmail || undefined,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    metadata: row.metadata ? JSON.parse(row.metadata) : null,
    createdAt: row.createdAt
  };
}

function ensureRole(role: unknown): asserts role is Role {
  if (!Object.prototype.hasOwnProperty.call(ROLE_ORDER, role)) {
    throw raise(400, "Invalid workspace role");
  }
}

function ensureIncidentStatus(status: unknown): asserts status is IncidentStatus {
  if (!["open", "investigating", "resolved"].includes(String(status))) {
    throw raise(400, "Invalid incident status");
  }
}

function ensureSeverity(severity: unknown): asserts severity is IncidentSeverity {
  if (!["low", "medium", "high"].includes(String(severity))) {
    throw raise(400, "Invalid severity");
  }
}

function withTransaction<T>(handler: (db: DatabaseSync) => T): T {
  const db = openDatabase();
  // Start an exclusive write transaction so the whole operation stays atomic.
  db.exec("BEGIN IMMEDIATE");
  try {
    // Run the business logic against the same database connection.
    const result = handler(db);
    // Commit only after every step succeeds.
    db.exec("COMMIT");
    return result;
  } catch (error) {
    try {
      // Roll back any partial writes if something fails midway.
      db.exec("ROLLBACK");
    } catch (rollbackError) {
      // No-op. The original error is more useful for callers.
    }
    throw error;
  }
}

function findUserByEmail(email: string): User | null {
  const db = openDatabase();
  const row = db.prepare("SELECT * FROM users WHERE email = ?").get(String(email).toLowerCase().trim()) as any;
  return toUser(row);
}

function findUserById(id: string): User | null {
  const db = openDatabase();
  const row = db.prepare("SELECT * FROM users WHERE id = ?").get(id) as any;
  return toUser(row);
}

function createUser({ name, email, passwordHash }: { name: string; email: string; passwordHash: string }): User {
  const db = openDatabase();
  const timestamp = nowIso();
  const user = {
    id: crypto.randomUUID(),
    name: name.trim(),
    email: email.toLowerCase().trim(),
    passwordHash,
    createdAt: timestamp,
    updatedAt: timestamp
  };

  db.prepare(
    `INSERT INTO users (id, name, email, passwordHash, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(user.id, user.name, user.email, user.passwordHash, user.createdAt, user.updatedAt);

  return toUser(user)!;
}

function createSession(userId: string, expiresAt: string, id = crypto.randomUUID()): Session {
  const db = openDatabase();
  const timestamp = nowIso();
  const session = {
    id,
    userId,
    createdAt: timestamp,
    expiresAt,
    revokedAt: null
  };
  db.prepare(
    `INSERT INTO sessions (id, userId, createdAt, expiresAt, revokedAt)
     VALUES (?, ?, ?, ?, ?)`
  ).run(session.id, session.userId, session.createdAt, session.expiresAt, session.revokedAt);
  return toSession(session)!;
}

function findSessionById(id: string): Session | null {
  const db = openDatabase();
  const row = db.prepare("SELECT * FROM sessions WHERE id = ?").get(id) as any;
  return toSession(row);
}

function revokeSession(id: string): boolean {
  const db = openDatabase();
  const timestamp = nowIso();
  const result = db.prepare("UPDATE sessions SET revokedAt = ? WHERE id = ?").run(timestamp, id);
  return result.changes > 0;
}

function createWorkspace({ name, createdBy }: { name: string; createdBy: string }): { workspace: Workspace; member: WorkspaceMember } {
  return withTransaction((db) => {
    const timestamp = nowIso();
    const workspace = {
      id: crypto.randomUUID(),
      name: name.trim(),
      createdBy,
      createdAt: timestamp,
      updatedAt: timestamp
    };

    db.prepare(
      `INSERT INTO workspaces (id, name, createdBy, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?)`
    ).run(workspace.id, workspace.name, workspace.createdBy, workspace.createdAt, workspace.updatedAt);

    const member = {
      id: crypto.randomUUID(),
      workspaceId: workspace.id,
      userId: createdBy,
      role: "owner",
      createdAt: timestamp,
      updatedAt: timestamp
    };

    db.prepare(
      `INSERT INTO workspace_members (id, workspaceId, userId, role, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(member.id, member.workspaceId, member.userId, member.role, member.createdAt, member.updatedAt);

    insertAudit(db, {
      workspaceId: workspace.id,
      actorId: createdBy,
      action: "member.added",
      entityType: "member",
      entityId: member.id,
      metadata: {
        userId: createdBy,
        role: "owner"
      }
    });

    return { workspace: toWorkspace(workspace)!, member: toMember(member)! };
  });
}

function getWorkspace(workspaceId: string): Workspace | null {
  const db = openDatabase();
  return toWorkspace(db.prepare("SELECT * FROM workspaces WHERE id = ?").get(workspaceId) as any);
}

function getWorkspaceMembership(workspaceId: string, userId: string): WorkspaceMember | null {
  const db = openDatabase();
  // 2) Tenant isolation
  // Every incident/audit/member query must include workspaceId scoping in the data layer (not only route params). We will look for IDOR in review.
  const row = db.prepare(
    `SELECT m.*, u.name, u.email
     FROM workspace_members m
     JOIN users u ON u.id = m.userId
     WHERE m.workspaceId = ? AND m.userId = ?`
  ).get(workspaceId, userId) as any;
  return row
    ? {
        id: row.id,
        workspaceId: row.workspaceId,
        userId: row.userId,
        role: row.role,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        user: {
          id: row.userId,
          name: row.name,
          email: row.email
        }
      }
    : null;
}

function listUserWorkspaces(userId: string): Array<Workspace & { role: Role }> {
  const db = openDatabase();
  const rows = db.prepare(
    `SELECT w.*, m.role, m.userId AS membershipUserId
     FROM workspaces w
     JOIN workspace_members m ON m.workspaceId = w.id
     WHERE m.userId = ?
     ORDER BY w.createdAt DESC, w.id DESC`
  ).all(userId) as any[];

  return rows.map((row) => ({
    ...toWorkspace(row as any)!,
    role: row.role
  }));
}

function listWorkspaceMembers(workspaceId: string): WorkspaceMember[] {
  const db = openDatabase();
  // 2) Tenant isolation
  // Every incident/audit/member query must include workspaceId scoping in the data layer (not only route params). We will look for IDOR in review.
  const rows = db.prepare(
    `SELECT m.*, u.name, u.email
     FROM workspace_members m
     JOIN users u ON u.id = m.userId
     WHERE m.workspaceId = ?
     ORDER BY m.createdAt ASC, m.id ASC`
  ).all(workspaceId) as any[];

  return rows.map((row) => toMember(row as any)).filter(Boolean) as WorkspaceMember[];
}

function countOwners(workspaceId: string): number {
  const db = openDatabase();
  const row = db.prepare(
    `SELECT COUNT(*) AS count
     FROM workspace_members
     WHERE workspaceId = ? AND role = 'owner'`
  ).get(workspaceId) as any;
  return row.count;
}

function addWorkspaceMember({ workspaceId, userId, role, actorId }: { workspaceId: string; userId: string; role: Role; actorId: string }): WorkspaceMember {
  ensureRole(role);
  return withTransaction((db) => {
    const existing = db.prepare(
      "SELECT * FROM workspace_members WHERE workspaceId = ? AND userId = ?"
    ).get(workspaceId, userId) as any;

    if (existing) {
      throw raise(409, "User is already a workspace member");
    }

    const timestamp = nowIso();
    const member = {
      id: crypto.randomUUID(),
      workspaceId,
      userId,
      role,
      createdAt: timestamp,
      updatedAt: timestamp
    };

    db.prepare(
      `INSERT INTO workspace_members (id, workspaceId, userId, role, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(member.id, member.workspaceId, member.userId, member.role, member.createdAt, member.updatedAt);

    const persistedMember = toMember(
      db.prepare(
        `SELECT m.*, u.name, u.email
         FROM workspace_members m
         JOIN users u ON u.id = m.userId
         WHERE m.id = ?`
      ).get(member.id) as any
    )!;

    insertAudit(db, {
      workspaceId,
      actorId,
      action: "member.added",
      entityType: "member",
      entityId: member.id,
      metadata: {
        userId,
        userName: persistedMember.user?.name,
        userEmail: persistedMember.user?.email,
        role
      }
    });

    return persistedMember;
  });
}

function changeWorkspaceMemberRole({ workspaceId, userId, role, actorId }: { workspaceId: string; userId: string; role: Role; actorId: string }): WorkspaceMember {
  ensureRole(role);
  return withTransaction((db) => {
    const member = db.prepare(
      `SELECT * FROM workspace_members WHERE workspaceId = ? AND userId = ?`
    ).get(workspaceId, userId) as any;
    if (!member) {
      throw raise(404, "Member not found");
    }

    const ownerCount = db.prepare(
      `SELECT COUNT(*) AS count
       FROM workspace_members
       WHERE workspaceId = ? AND role = 'owner'`
    ).get(workspaceId) as any;
    // 7) Last owner protection
    // You cannot demote or remove the last owner of a workspace. Attempt -> 409 (or 400 - document).
    if (member.role === "owner" && role !== "owner" && ownerCount.count <= 1) {
      throw raise(409, "Cannot demote the last owner");
    }

    const timestamp = nowIso();
    db.prepare(
      `UPDATE workspace_members
       SET role = ?, updatedAt = ?
       WHERE workspaceId = ? AND userId = ?`
    ).run(role, timestamp, workspaceId, userId);

    const updatedMember = toMember(
      db.prepare(
        `SELECT m.*, u.name, u.email
         FROM workspace_members m
         JOIN users u ON u.id = m.userId
         WHERE m.workspaceId = ? AND m.userId = ?`
      ).get(workspaceId, userId) as any
    )!;

    insertAudit(db, {
      workspaceId,
      actorId,
      action: "member.role_changed",
      entityType: "member",
      entityId: member.id,
      metadata: {
        userId,
        userName: updatedMember.user?.name,
        userEmail: updatedMember.user?.email,
        from: member.role,
        to: role
      }
    });

    return updatedMember;
  });
}

function removeWorkspaceMember({ workspaceId, userId, actorId }: { workspaceId: string; userId: string; actorId: string }): boolean {
  return withTransaction((db) => {
    const member = db.prepare(
      `SELECT * FROM workspace_members WHERE workspaceId = ? AND userId = ?`
    ).get(workspaceId, userId) as any;
    const user = db.prepare(
      `SELECT id, name, email FROM users WHERE id = ?`
    ).get(userId) as any;

    if (!member) {
      throw raise(404, "Member not found");
    }

    const ownerCount = db.prepare(
      `SELECT COUNT(*) AS count
       FROM workspace_members
       WHERE workspaceId = ? AND role = 'owner'`
    ).get(workspaceId) as any;
    // 7) Last owner protection
    // You cannot demote or remove the last owner of a workspace. Attempt -> 409 (or 400 - document).
    if (member.role === "owner" && ownerCount.count <= 1) {
      throw raise(409, "Cannot remove the last owner");
    }

    db.prepare(
      `DELETE FROM workspace_members WHERE workspaceId = ? AND userId = ?`
    ).run(workspaceId, userId);

    insertAudit(db, {
      workspaceId,
      actorId,
      action: "member.removed",
      entityType: "member",
      entityId: member.id,
      metadata: {
        userId,
        userName: user?.name,
        userEmail: user?.email,
        role: member.role
      }
    });

    return true;
  });
}

function insertAudit(
  db: DatabaseSync,
  { workspaceId, actorId, action, entityType, entityId, metadata }: {
    workspaceId: string;
    actorId: string;
    action: string;
    entityType: string;
    entityId: string;
    metadata?: Record<string, unknown> | null;
  }
): AuditEntry {
  // 9) Audit log is append-only
  // No API or code path may update/delete audit rows. Include a test proving audit entries only grow.
  const timestamp = nowIso();
  const row = {
    id: crypto.randomUUID(),
    workspaceId,
    actorId,
    action,
    entityType,
    entityId,
    metadata: metadata ? JSON.stringify(metadata) : null,
    createdAt: timestamp
  };

  db.prepare(
    `INSERT INTO audit_logs (id, workspaceId, actorId, action, entityType, entityId, metadata, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    row.id,
    row.workspaceId,
    row.actorId,
    row.action,
    row.entityType,
    row.entityId,
    row.metadata,
    row.createdAt
  );

  return toAudit(row)!;
}

function recordAudit(payload: Parameters<typeof insertAudit>[1]): AuditEntry {
  return withTransaction((db) => insertAudit(db, payload));
}

function listAuditLogs(workspaceId: string): AuditEntry[] {
  const db = openDatabase();
  const rows = db.prepare(
    `SELECT a.*, u.name AS actorName, u.email AS actorEmail
     FROM audit_logs a
     JOIN users u ON u.id = a.actorId
     WHERE a.workspaceId = ?
     ORDER BY a.createdAt DESC, a.id DESC`
  ).all(workspaceId);
  return rows.map((row) => toAudit(row as any)).filter(Boolean) as AuditEntry[];
}

function cleanupExpiredIdempotencyKeys(db: DatabaseSync, now = nowIso()): void {
  // Idempotency keys only live for a short window, so old entries can be removed safely.
  const cutoff = new Date(Date.parse(now) - 24 * 60 * 60 * 1000).toISOString();
  db.prepare("DELETE FROM idempotency_keys WHERE createdAt < ?").run(cutoff);
}

function getIdempotencyRecord(db: DatabaseSync, workspaceId: string, key: string): { workspaceId: string; key: string; bodyHash: string; bodyCanonical: string; incidentId: string; createdAt: string; updatedAt: string } | undefined {
  return db.prepare(
    `SELECT * FROM idempotency_keys WHERE workspaceId = ? AND key = ?`
  ).get(workspaceId, key) as any;
}

function setIdempotencyRecord(
  db: DatabaseSync,
  { workspaceId, key, bodyCanonical, bodyHash, incidentId, timestamp }: {
    workspaceId: string;
    key: string;
    bodyCanonical: string;
    bodyHash: string;
    incidentId: string;
    timestamp: string;
  }
): void {
  // Store the canonical request body so the same key cannot be reused with different payloads.
  db.prepare(
    `INSERT INTO idempotency_keys (workspaceId, key, bodyHash, bodyCanonical, incidentId, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(workspaceId, key) DO UPDATE SET
       bodyHash = excluded.bodyHash,
       bodyCanonical = excluded.bodyCanonical,
       incidentId = excluded.incidentId,
       createdAt = excluded.createdAt,
       updatedAt = excluded.updatedAt`
  ).run(workspaceId, key, bodyHash, bodyCanonical, incidentId, timestamp, timestamp);
}

function getIncidentById(workspaceId: string, incidentId: string, { includeDeleted = false } = {}): Incident | null {
  const db = openDatabase();
  const row = includeDeleted
    ? db.prepare(
        `SELECT i.*, u.email AS creatorEmail
         FROM incidents i
         JOIN users u ON u.id = i.createdBy
         WHERE i.workspaceId = ? AND i.id = ?`
      ).get(workspaceId, incidentId)
    : db.prepare(
        `SELECT i.*, u.email AS creatorEmail
         FROM incidents i
         JOIN users u ON u.id = i.createdBy
         WHERE i.workspaceId = ? AND i.id = ? AND i.deletedAt IS NULL`
      ).get(workspaceId, incidentId);
  return toIncident(row);
}

function findConflictingActiveIncident(db: DatabaseSync, workspaceId: string, title: string, excludeIncidentId: string | null = null): any {
  // Only active incidents participate in title uniqueness checks.
  return db.prepare(
    `SELECT * FROM incidents
     WHERE workspaceId = ? AND title = ? AND deletedAt IS NULL
       AND (? IS NULL OR id <> ?)
     LIMIT 1`
  ).get(workspaceId, title, excludeIncidentId, excludeIncidentId) as any;
}

function buildCursor(row: any): string {
  return Buffer.from(JSON.stringify({ createdAt: row.createdAt, id: row.id }), "utf8").toString("base64url");
}

function parseCursor(cursor: string): { createdAt: string; id: string } {
  try {
    const payload = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (!payload || typeof payload.createdAt !== "string" || typeof payload.id !== "string") {
      throw new Error("invalid");
    }
    return payload;
  } catch (error) {
    throw raise(400, "Malformed cursor");
  }
}

function listIncidents({ workspaceId, status, limit = 20, cursor = null, includeDeleted = false }: { workspaceId: string; status?: IncidentStatus | null; limit?: number | string; cursor?: string | null; includeDeleted?: boolean }): { incidents: Incident[]; nextCursor: string | null } {
  const db = openDatabase();
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);
  const filters = ["i.workspaceId = ?"];
  const params: any[] = [workspaceId];

  // Default lists exclude soft-deleted incidents.
  if (!includeDeleted) {
    filters.push("i.deletedAt IS NULL");
  }

  if (status) {
    ensureIncidentStatus(status);
    filters.push("i.status = ?");
    params.push(status);
  }

  if (cursor) {
    const parsed = parseCursor(cursor);
    filters.push("(i.createdAt < ? OR (i.createdAt = ? AND i.id < ?))");
    params.push(parsed.createdAt, parsed.createdAt, parsed.id);
  }

  params.push(safeLimit + 1);

  const rows = db.prepare(
    `SELECT i.*, u.email AS creatorEmail
     FROM incidents i
     JOIN users u ON u.id = i.createdBy
     WHERE ${filters.join(" AND ")}
     ORDER BY i.createdAt DESC, i.id DESC
     LIMIT ?`
  ).all(...params) as any[];

  const items = rows.slice(0, safeLimit).map((row) => toIncident(row)!);
  const nextCursor = rows.length > safeLimit ? buildCursor(rows[safeLimit - 1]) : null;

  return { incidents: items, nextCursor };
}

function createIncident({
  workspaceId,
  actorId,
  title,
  description = "",
  status = "open",
  severity = "medium",
  idempotencyKey,
  body
}: {
  workspaceId: string;
  actorId: string;
  title: string;
  description?: string;
  status?: IncidentStatus;
  severity?: IncidentSeverity;
  idempotencyKey?: string | string[];
  body: Record<string, unknown>;
}): { incident: Incident; idempotent: boolean } {
  // 3) Idempotency (POST .../incidents)
  // Header: Idempotency-Key (required on create). Keys are scoped per workspace. TTL 24 hours.
  if (!idempotencyKey) {
    throw raise(400, "Idempotency-Key header is required");
  }

  ensureIncidentStatus(status);
  ensureSeverity(severity);

  // Body comparison: canonical JSON (document how you normalize).
  // Canonicalize the request body so retries can be compared byte-for-byte.
  const canonical = canonicalJson(body);
  const bodyHash = sha256(canonical);
  const key = Array.isArray(idempotencyKey) ? idempotencyKey[0] : idempotencyKey;
  if (!key) {
    throw raise(400, "Idempotency-Key header is required");
  }

  return withTransaction((db) => {
    // Clean out expired keys before checking or storing a new idempotency record.
    cleanupExpiredIdempotencyKeys(db);

    const existingRecord = getIdempotencyRecord(db, workspaceId, key);
    if (existingRecord && existingRecord.bodyCanonical !== canonical) {
      throw raise(422, "Idempotency key reuse conflict");
    }

    if (existingRecord && existingRecord.bodyCanonical === canonical) {
      // Same key + same body should return the original incident instead of creating a duplicate.
      // Idempotency after delete: if the incident created under a key was soft-deleted, the same Idempotency-Key + same body may create a new incident (do not resurrect via idempotency).
      const currentIncident = db.prepare(
        `SELECT i.*, u.email AS creatorEmail
         FROM incidents i
         JOIN users u ON u.id = i.createdBy
         WHERE i.workspaceId = ? AND i.id = ?`
      ).get(workspaceId, existingRecord.incidentId) as any;

      if (currentIncident && !currentIncident.deletedAt) {
        return {
          incident: toIncident(currentIncident)!,
          idempotent: true
        };
      }
    }

    const timestamp = nowIso();
    const incident = {
      id: crypto.randomUUID(),
      workspaceId,
      title: title.trim(),
      description: description?.trim?.() ?? description ?? "",
      status,
      severity,
      version: 1,
      createdBy: actorId,
      createdAt: timestamp,
      updatedAt: timestamp,
      deletedAt: null
    };

    const conflict = findConflictingActiveIncident(db, workspaceId, incident.title);
    if (conflict) {
      throw raise(409, "Incident title already exists in this workspace");
    }

    try {
      db.prepare(
        `INSERT INTO incidents
         (id, workspaceId, title, description, status, severity, version, createdBy, createdAt, updatedAt, deletedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        incident.id,
        incident.workspaceId,
        incident.title,
        incident.description,
        incident.status,
        incident.severity,
        incident.version,
        incident.createdBy,
        incident.createdAt,
        incident.updatedAt,
        incident.deletedAt
      );
    } catch (error) {
      if (String((error as any)?.message || "").includes("UNIQUE constraint failed")) {
        throw raise(409, "Incident title already exists in this workspace");
      }
      throw error;
    }

    setIdempotencyRecord(db, {
      workspaceId,
      key,
      bodyCanonical: canonical,
      bodyHash,
      incidentId: incident.id,
      timestamp
    });

    insertAudit(db, {
      workspaceId,
      actorId,
      action: "incident.created",
      entityType: "incident",
      entityId: incident.id,
      metadata: {
        title: incident.title,
        status: incident.status,
        severity: incident.severity
      }
    });

    const createdIncident = db.prepare(
      `SELECT i.*, u.email AS creatorEmail
       FROM incidents i
       JOIN users u ON u.id = i.createdBy
       WHERE i.workspaceId = ? AND i.id = ?`
    ).get(workspaceId, incident.id) as any;

    return { incident: toIncident(createdIncident)!, idempotent: false };
  });
}

function updateIncident({
  workspaceId,
  actorId,
  incidentId,
  version,
  updates,
  actorRole
}: {
  workspaceId: string;
  actorId: string;
  incidentId: string;
  version: string | number;
  updates: Partial<Pick<Incident, "title" | "description" | "status" | "severity">>;
  actorRole: Role;
}): Incident {
  return withTransaction((db) => {
    // 4) Optimistic locking (PATCH .../incidents/:id)
    // Request must include version. If stale: 409 Conflict.
    // Response body must include currentVersion and the current incident object (so the client can reconcile).
    // Successful PATCH increments version by 1.
    // Optimistic locking: only update if the client still has the latest version.
    const current = db.prepare(
      `SELECT i.*, u.email AS creatorEmail
       FROM incidents i
       JOIN users u ON u.id = i.createdBy
       WHERE i.workspaceId = ? AND i.id = ? AND i.deletedAt IS NULL`
    ).get(workspaceId, incidentId) as any;

    if (!current) {
      throw raise(404, "Incident not found");
    }

    if (Number(version) !== Number(current.version)) {
      throw raise(409, "Incident version conflict", {
        currentVersion: current.version,
        currentIncident: toIncident(current)
      });
    }

    const next = {
      title: typeof updates.title === "string" ? updates.title.trim() : current.title,
      description:
        Object.prototype.hasOwnProperty.call(updates, "description") && updates.description !== undefined
          ? String(updates.description)
          : current.description ?? "",
      status: Object.prototype.hasOwnProperty.call(updates, "status") ? updates.status : current.status,
      severity: Object.prototype.hasOwnProperty.call(updates, "severity") ? updates.severity : current.severity
    };

    ensureIncidentStatus(next.status);
    ensureSeverity(next.severity);

    // 5) Business rule: resolved incidents
    // If current status is resolved:
    // - PATCH may change status (e.g. back to investigating)
    // - PATCH must reject severity changes -> 422
    if (current.status === "resolved" && next.severity !== current.severity) {
      throw raise(422, "Resolved incidents cannot change severity");
    }

    if (actorRole === "member" && next.severity !== current.severity && current.status === "resolved") {
      throw raise(422, "Resolved incidents cannot change severity");
    }

    const changedFields: Record<string, { from: unknown; to: unknown }> = {};
    ["title", "description", "status", "severity"].forEach((field) => {
      if ((current[field] ?? "") !== (next[field] ?? "")) {
        changedFields[field] = {
          from: current[field] ?? null,
          to: next[field] ?? null
        };
      }
    });

    // 6) Title uniqueness (active incidents)
    // title must be unique per workspace among non-deleted incidents (Stage B will rely on this).
    // Duplicate create -> 409.
    if (next.title !== current.title) {
      // Changing title still respects active-title uniqueness inside the workspace.
      const conflict = findConflictingActiveIncident(db, workspaceId, next.title, incidentId);
      if (conflict) {
        throw raise(409, "Incident title already exists in this workspace");
      }
    }

    const timestamp = nowIso();
    db.prepare(
      `UPDATE incidents
       SET title = ?, description = ?, status = ?, severity = ?, version = version + 1, updatedAt = ?
       WHERE workspaceId = ? AND id = ?`
    ).run(
      next.title,
      next.description,
      next.status,
      next.severity,
      timestamp,
      workspaceId,
      incidentId
    );

    const updated = db.prepare(
      `SELECT i.*, u.email AS creatorEmail
       FROM incidents i
       JOIN users u ON u.id = i.createdBy
       WHERE i.workspaceId = ? AND i.id = ?`
    ).get(workspaceId, incidentId) as any;

    insertAudit(db, {
      workspaceId,
      actorId,
      action: "incident.updated",
      entityType: "incident",
      entityId: incidentId,
      metadata: {
        title: current.title,
        changedFields
      }
    });

    return toIncident(updated)!;
  });
}

function softDeleteIncident({ workspaceId, actorId, incidentId }: { workspaceId: string; actorId: string; incidentId: string }): Incident {
  return withTransaction((db) => {
    // DELETE .../incidents/:id — soft-delete (deletedAt); row stays in DB.
    // Soft delete means we mark the row as deleted instead of removing it.
    const current = db.prepare(
      `SELECT i.*, u.email AS creatorEmail
       FROM incidents i
       JOIN users u ON u.id = i.createdBy
       WHERE i.workspaceId = ? AND i.id = ?`
    ).get(workspaceId, incidentId) as any;

    if (!current) {
      throw raise(404, "Incident not found");
    }

    if (current.deletedAt) {
      // Repeat DELETE on already-deleted incident -> 204 idempotent (no duplicate audit row).
      return toIncident(current)!;
    }

    const timestamp = nowIso();
    db.prepare(
      `UPDATE incidents
       SET deletedAt = ?, updatedAt = ?
       WHERE workspaceId = ? AND id = ?`
    ).run(timestamp, timestamp, workspaceId, incidentId);

    insertAudit(db, {
      workspaceId,
      actorId,
      action: "incident.deleted",
      entityType: "incident",
      entityId: incidentId,
      metadata: {
        // Audit: incident.deleted and incident.restored (include title + prior status in metadata).
        title: current.title,
        priorStatus: current.status
      }
    });

    return toIncident(
      db.prepare(
        `SELECT i.*, u.email AS creatorEmail
         FROM incidents i
         JOIN users u ON u.id = i.createdBy
         WHERE i.workspaceId = ? AND i.id = ?`
      ).get(workspaceId, incidentId) as any
    )!;
  });
}

function restoreIncident({ workspaceId, actorId, incidentId }: { workspaceId: string; actorId: string; incidentId: string }): Incident {
  return withTransaction((db) => {
    // POST .../incidents/:id/restore — owner/admin only.
    // Restore only works for rows that were previously soft-deleted.
    const current = db.prepare(
      `SELECT i.*, u.email AS creatorEmail
       FROM incidents i
       JOIN users u ON u.id = i.createdBy
       WHERE i.workspaceId = ? AND i.id = ?`
    ).get(workspaceId, incidentId) as any;

    if (!current) {
      throw raise(404, "Incident not found");
    }

    if (!current.deletedAt) {
      return toIncident(current)!;
    }

    // Restore conflict: if another active incident already has the same title -> 409.
    const conflict = findConflictingActiveIncident(db, workspaceId, current.title, incidentId);
    if (conflict) {
      throw raise(409, "Another active incident already uses this title");
    }

    const timestamp = nowIso();
    db.prepare(
      // Restore increments version.
      `UPDATE incidents
       SET deletedAt = NULL, version = version + 1, updatedAt = ?
       WHERE workspaceId = ? AND id = ?`
    ).run(timestamp, workspaceId, incidentId);

    insertAudit(db, {
      workspaceId,
      actorId,
      action: "incident.restored",
      entityType: "incident",
      entityId: incidentId,
      metadata: {
        // Audit: incident.deleted and incident.restored (include title + prior status in metadata).
        title: current.title,
        priorStatus: current.status
      }
    });

    return toIncident(
      db.prepare(
        `SELECT i.*, u.email AS creatorEmail
         FROM incidents i
         JOIN users u ON u.id = i.createdBy
         WHERE i.workspaceId = ? AND i.id = ?`
      ).get(workspaceId, incidentId) as any
    )!;
  });
}

function listWorkspaceIncidents({ workspaceId, status, limit, cursor, includeDeleted = false }: { workspaceId: string; status?: IncidentStatus | null; limit?: number | string; cursor?: string | null; includeDeleted?: boolean }): { incidents: Incident[]; nextCursor: string | null } {
  return listIncidents({ workspaceId, status, limit, cursor, includeDeleted });
}

function getWorkspaceIncident(workspaceId: string, incidentId: string, { includeDeleted = false } = {}): Incident | null {
  return getIncidentById(workspaceId, incidentId, { includeDeleted });
}

module.exports = {
  ROLE_ORDER,
  canonicalJson,
  createIncident,
  createSession,
  createUser,
  createWorkspace,
  countOwners,
  findSessionById,
  findUserByEmail,
  findUserById,
  getIncidentById,
  getWorkspace,
  getWorkspaceIncident,
  getWorkspaceMembership,
  listAuditLogs,
  listUserWorkspaces,
  listWorkspaceIncidents,
  listWorkspaceMembers,
  recordAudit,
  removeWorkspaceMember,
  revokeSession,
  softDeleteIncident,
  restoreIncident,
  stableNormalize,
  updateIncident,
  changeWorkspaceMemberRole,
  addWorkspaceMember,
  raise
};
