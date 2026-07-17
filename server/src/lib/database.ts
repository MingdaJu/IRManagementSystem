const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

let database;

function resolveDatabasePath() {
  const configured = process.env.SQLITE_PATH;
  if (configured) {
    return path.isAbsolute(configured) ? configured : path.join(process.cwd(), configured);
  }

  return path.join(__dirname, "../../data/workspace-incident.sqlite");
}

function ensureDatabaseDir(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
}

function createSchema(db) {
  // Schema is kept in SQLite so the project runs without any external service.
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      passwordHash TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      userId TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      expiresAt TEXT NOT NULL,
      revokedAt TEXT,
      FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS workspaces (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      createdBy TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      FOREIGN KEY (createdBy) REFERENCES users(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS workspace_members (
      id TEXT PRIMARY KEY,
      workspaceId TEXT NOT NULL,
      userId TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'member', 'viewer')),
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      UNIQUE (workspaceId, userId),
      FOREIGN KEY (workspaceId) REFERENCES workspaces(id) ON DELETE CASCADE,
      FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS incidents (
      id TEXT PRIMARY KEY,
      workspaceId TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      status TEXT NOT NULL CHECK (status IN ('open', 'investigating', 'resolved')),
      severity TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high')),
      version INTEGER NOT NULL,
      createdBy TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      deletedAt TEXT,
      FOREIGN KEY (workspaceId) REFERENCES workspaces(id) ON DELETE CASCADE,
      FOREIGN KEY (createdBy) REFERENCES users(id) ON DELETE RESTRICT
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_incidents_active_title
      ON incidents(workspaceId, title)
      WHERE deletedAt IS NULL;

    CREATE INDEX IF NOT EXISTS idx_incidents_workspace_feed
      ON incidents(workspaceId, deletedAt, status, createdAt DESC, id DESC);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      workspaceId TEXT NOT NULL,
      actorId TEXT NOT NULL,
      action TEXT NOT NULL,
      entityType TEXT NOT NULL,
      entityId TEXT NOT NULL,
      metadata TEXT,
      createdAt TEXT NOT NULL,
      FOREIGN KEY (workspaceId) REFERENCES workspaces(id) ON DELETE CASCADE,
      FOREIGN KEY (actorId) REFERENCES users(id) ON DELETE RESTRICT
    );

    CREATE INDEX IF NOT EXISTS idx_audit_workspace_time
      ON audit_logs(workspaceId, createdAt DESC, id DESC);

    CREATE TABLE IF NOT EXISTS idempotency_keys (
      workspaceId TEXT NOT NULL,
      key TEXT NOT NULL,
      bodyHash TEXT NOT NULL,
      bodyCanonical TEXT NOT NULL,
      incidentId TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      PRIMARY KEY (workspaceId, key),
      FOREIGN KEY (workspaceId) REFERENCES workspaces(id) ON DELETE CASCADE,
      FOREIGN KEY (incidentId) REFERENCES incidents(id) ON DELETE CASCADE
    );

    -- 9) Audit log is append-only: no API or code path may update/delete audit rows.
    CREATE TRIGGER IF NOT EXISTS audit_logs_block_update
      BEFORE UPDATE ON audit_logs
      BEGIN
        SELECT RAISE(ABORT, 'audit logs are append only');
      END;

    CREATE TRIGGER IF NOT EXISTS audit_logs_block_delete
      BEFORE DELETE ON audit_logs
      BEGIN
        SELECT RAISE(ABORT, 'audit logs are append only');
      END;
  `);
}

function openDatabase() {
  if (!database) {
    const filePath = resolveDatabasePath();
    ensureDatabaseDir(filePath);
    database = new DatabaseSync(filePath);
    createSchema(database);
  }

  return database;
}

function closeDatabase() {
  if (database) {
    database.close();
    database = undefined;
  }
}

function resetDatabase() {
  const db = openDatabase();
  db.exec(`
    DROP TRIGGER IF EXISTS audit_logs_block_update;
    DROP TRIGGER IF EXISTS audit_logs_block_delete;

    DELETE FROM idempotency_keys;
    DELETE FROM audit_logs;
    DELETE FROM incidents;
    DELETE FROM workspace_members;
    DELETE FROM sessions;
    DELETE FROM workspaces;
    DELETE FROM users;

    -- 9) Audit log is append-only: no API or code path may update/delete audit rows.
    CREATE TRIGGER IF NOT EXISTS audit_logs_block_update
      BEFORE UPDATE ON audit_logs
      BEGIN
        SELECT RAISE(ABORT, 'audit logs are append only');
      END;

    CREATE TRIGGER IF NOT EXISTS audit_logs_block_delete
      BEFORE DELETE ON audit_logs
      BEGIN
        SELECT RAISE(ABORT, 'audit logs are append only');
      END;
  `);
}

module.exports = {
  openDatabase,
  closeDatabase,
  resetDatabase
};
