export type Role = "viewer" | "member" | "admin" | "owner";

export type IncidentStatus = "open" | "investigating" | "resolved";

export type IncidentSeverity = "low" | "medium" | "high";

export interface User {
  id: string;
  name: string;
  email: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Session {
  id: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
}

export interface Workspace {
  id: string;
  name: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceMember {
  id: string;
  workspaceId: string;
  userId: string;
  role: Role;
  createdAt: string;
  updatedAt: string;
  user?: User;
}

export interface Incident {
  id: string;
  workspaceId: string;
  title: string;
  description: string;
  status: IncidentStatus;
  severity: IncidentSeverity;
  version: number;
  createdBy: string;
  creatorEmail?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface AuditEntry {
  id: string;
  workspaceId: string;
  actorId: string;
  actorName?: string;
  actorEmail?: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface AuthTokenPayload {
  sub: string;
  sid: string;
  iat?: number;
  exp?: number;
}

export interface AppErrorLike extends Error {
  status?: number;
  currentVersion?: number;
  currentIncident?: Incident;
  details?: unknown;
}

export interface RegisterBody {
  email?: unknown;
  password?: unknown;
}

export interface LoginBody {
  email?: unknown;
  password?: unknown;
}

export interface CreateWorkspaceBody {
  name?: unknown;
}

export interface CreateMemberBody {
  userId?: unknown;
  email?: unknown;
  role?: unknown;
}

export interface UpdateMemberBody {
  role?: unknown;
}

export interface CreateIncidentBody {
  title?: unknown;
  description?: unknown;
  status?: unknown;
  severity?: unknown;
}

export interface UpdateIncidentBody extends CreateIncidentBody {
  version?: unknown;
}

declare global {
  namespace Express {
    interface Request {
      user: User;
      session: Session;
      workspace: Workspace;
      membership: WorkspaceMember;
    }
  }
}

export {};
