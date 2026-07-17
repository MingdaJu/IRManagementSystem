const express = require("express");
const {
  ROLE_ORDER,
  addWorkspaceMember,
  changeWorkspaceMemberRole,
  createIncident,
  createWorkspace,
  getIncidentById,
  getWorkspace,
  getWorkspaceIncident,
  getWorkspaceMembership,
  listAuditLogs,
  listUserWorkspaces,
  listWorkspaceIncidents,
  listWorkspaceMembers,
  removeWorkspaceMember,
  restoreIncident,
  updateIncident,
  softDeleteIncident,
  raise
} = require("../lib/store");
const { auth } = require("../middleware/auth");
import type { NextFunction, Request, Response } from "express";
import type {
  CreateIncidentBody,
  CreateMemberBody,
  CreateWorkspaceBody,
  Incident,
  Role,
  UpdateIncidentBody,
  UpdateMemberBody
} from "../types";

const router = express.Router();

function requireWorkspaceMember(minRole: Role | null = null) {
  return (req, res, next) => {
    const workspace = getWorkspace(req.params.id);
    const membership = workspace ? getWorkspaceMembership(workspace.id, req.user.id) : null;

    // 1) Authorization & existence hiding - Option A: non-member -> 404 for unknown workspace / incident.
    if (!workspace || !membership) {
      return res.status(404).json({ message: "Workspace not found" });
    }

    // Members can still be blocked if their role is too low.
    if (minRole && ROLE_ORDER[membership.role] < ROLE_ORDER[minRole]) {
      return res.status(403).json({ message: "Forbidden" });
    }

    req.workspace = workspace;
    req.membership = membership;
    return next();
  };
}

function serializeWorkspaceMember(member: {
  id: string;
  workspaceId: string;
  userId: string;
  role: Role;
  createdAt: string;
  updatedAt: string;
  user?: { id: string; name: string; email: string };
}) {
  return {
    id: member.id,
    workspaceId: member.workspaceId,
    userId: member.userId,
    role: member.role,
    createdAt: member.createdAt,
    updatedAt: member.updatedAt,
    user: member.user
  };
}

function withWorkspaceScope(handler: any, minRole: Role | null = null) {
  // Attach auth first, then enforce workspace membership and role.
  return [auth, requireWorkspaceMember(minRole), handler] as any;
}

router.post("/", auth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { name } = (req.body || {}) as CreateWorkspaceBody;
    if (!name || !String(name).trim()) {
      throw raise(400, "Workspace name is required");
    }

    const result = createWorkspace({ name, createdBy: req.user.id });
    return res.status(201).json(result);
  } catch (error) {
    return next(error);
  }
});

// Return the list of workspaces the current user can access.
router.get("/", auth, async (req: Request, res: Response) => {
  const workspaces = listUserWorkspaces(req.user.id);
  return res.json({ workspaces });
});

// Admin-only member management routes.
// This GET returns the member list for a workspace.
router.get("/:id/members", ...withWorkspaceScope(async (req: Request, res: Response) => {
  const members = listWorkspaceMembers(req.workspace.id).map(serializeWorkspaceMember);
  return res.json({ members, workspace: req.workspace, role: req.membership.role });
}, "admin"));

router.post("/:id/members", ...withWorkspaceScope(async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { userId, email, role } = (req.body || {}) as CreateMemberBody;
    const targetRole = role || "member";
    const db = require("../lib/database").openDatabase();
    const targetUser = userId
      ? db.prepare("SELECT id, name, email FROM users WHERE id = ?").get(userId)
      : email
        ? db.prepare("SELECT id, name, email FROM users WHERE email = ?").get(String(email).toLowerCase())
        : null;

    if (!targetUser) {
      throw raise(404, "User not found");
    }

    const member = addWorkspaceMember({
      workspaceId: req.workspace.id,
      userId: targetUser.id,
      role: targetRole,
      actorId: req.user.id
    });

    return res.status(201).json({ member });
  } catch (error) {
    return next(error);
  }
}, "admin"));

router.patch("/:id/members/:userId", ...withWorkspaceScope(async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { role } = (req.body || {}) as UpdateMemberBody;
    const member = changeWorkspaceMemberRole({
      workspaceId: req.workspace.id,
      userId: req.params.userId,
      role,
      actorId: req.user.id
    });
    return res.json({ member });
  } catch (error) {
    return next(error);
  }
}, "admin"));

router.delete("/:id/members/:userId", ...withWorkspaceScope(async (req: Request, res: Response, next: NextFunction) => {
  try {
    removeWorkspaceMember({
      workspaceId: req.workspace.id,
      userId: req.params.userId,
      actorId: req.user.id
    });
    return res.status(204).send();
  } catch (error) {
    return next(error);
  }
}, "admin"));

// Member+ can create incidents; admin-only actions are handled later.
router.post("/:id/incidents", ...withWorkspaceScope(async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { title, description, status, severity } = (req.body || {}) as CreateIncidentBody;
    if (!title || !String(title).trim()) {
      throw raise(400, "Title is required");
    }

    const result = createIncident({
      workspaceId: req.workspace.id,
      actorId: req.user.id,
      title,
      description,
      status: status || "open",
      severity: severity || "medium",
      // The header is required so repeated submits can reuse the same incident.
      idempotencyKey: req.headers["idempotency-key"],
      body: { title, description: description ?? "", status: status || "open", severity: severity || "medium" }
    });

    return res.status(result.idempotent ? 200 : 201).json({ incident: result.incident });
  } catch (error) {
    return next(error);
  }
}, "member"));

// 8) Cursor pagination (required — not offset)
// GET .../incidents supports limit (default 20, max 50), cursor (opaque), and optional status filter.
// List incidents in the current workspace, with optional filters and cursor paging.
router.get("/:id/incidents", ...withWorkspaceScope(async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { status, limit, cursor, includeDeleted } = req.query || {};
    const result = listWorkspaceIncidents({
      workspaceId: req.workspace.id,
      status,
      limit,
      cursor,
      includeDeleted: includeDeleted === "1" || includeDeleted === "true"
    });
    return res.json(result);
  } catch (error) {
    return next(error);
  }
}));

// GET detail for soft-deleted incident -> 404.
// Return a single incident inside the workspace.
router.get("/:id/incidents/:incidentId", ...withWorkspaceScope(async (req: Request, res: Response) => {
  const incident = getWorkspaceIncident(req.workspace.id, req.params.incidentId);
  if (!incident) {
    return res.status(404).json({ message: "Incident not found" });
  }
  return res.json({ incident });
}));

// PATCH uses optimistic locking, so callers must send the current version.
router.patch("/:id/incidents/:incidentId", ...withWorkspaceScope(async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { version, ...updates } = (req.body || {}) as UpdateIncidentBody;
    if (version === undefined || version === null) {
      throw raise(400, "version is required");
    }

    const incident = updateIncident({
      workspaceId: req.workspace.id,
      actorId: req.user.id,
      incidentId: req.params.incidentId,
      version,
      updates,
      actorRole: req.membership.role
    });

    return res.json({ incident });
  } catch (error) {
    if (error.status === 409 && error.currentIncident) {
      return res.status(409).json({
        message: error.message,
        currentVersion: error.currentVersion,
        currentIncident: error.currentIncident
      });
    }
    return next(error);
  }
}, "member"));

// DELETE .../incidents/:id — soft-delete (deletedAt); row stays in DB.
// Soft delete and restore are reserved for admin or owner.
router.delete("/:id/incidents/:incidentId", ...withWorkspaceScope(async (req: Request, res: Response, next: NextFunction) => {
  try {
    // This endpoint hides deleted incidents from the default feed instead of removing them.
    const current = getIncidentById(req.workspace.id, req.params.incidentId, { includeDeleted: true });
    if (!current) {
      return res.status(404).json({ message: "Incident not found" });
    }

    if (current.deletedAt) {
      return res.status(204).send();
    }

    softDeleteIncident({
      workspaceId: req.workspace.id,
      actorId: req.user.id,
      incidentId: req.params.incidentId
    });

    return res.status(204).send();
  } catch (error) {
    return next(error);
  }
}, "admin"));

// POST .../incidents/:id/restore — owner/admin only.
router.post("/:id/incidents/:incidentId/restore", ...withWorkspaceScope(async (req: Request, res: Response, next: NextFunction) => {
  try {
    // Restore brings a soft-deleted row back into the active incident list.
    const incident = restoreIncident({
      workspaceId: req.workspace.id,
      actorId: req.user.id,
      incidentId: req.params.incidentId
    });

    return res.json({ incident });
  } catch (error) {
    return next(error);
  }
}, "admin"));

// Read the workspace audit log in newest-first order.
router.get("/:id/audit", ...withWorkspaceScope(async (req: Request, res: Response, next: NextFunction) => {
  try {
    const audit = listAuditLogs(req.workspace.id);
    return res.json({ audit });
  } catch (error) {
    return next(error);
  }
}, "admin"));

module.exports = router;
