import type { Dispatch, SetStateAction, SyntheticEvent } from "react";

export type AuthTab = "login" | "register";

export type Role = "owner" | "admin" | "member" | "viewer";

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
  token: string;
}

export interface Workspace {
  id: string;
  name: string;
  role: Role;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface WorkspaceMember {
  id: string;
  workspaceId: string;
  userId: string;
  role: Role;
  createdAt?: string;
  updatedAt?: string;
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
  idempotencyKey?: string;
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

export type AuditChange = {
  from?: unknown;
  to?: unknown;
};

export type AuditMetadata = Record<string, unknown> & {
  changedFields?: Record<string, AuditChange>;
  title?: string;
  priorStatus?: string;
};

export interface IncidentDraft {
  idempotencyKey: string;
  title: string;
  description: string;
  status: IncidentStatus;
  severity: IncidentSeverity;
  version: number;
}

export interface IncidentEditorState {
  open: boolean;
  mode: "create" | "edit";
  saving: boolean;
  error: string;
  conflict: ApiErrorPayload | null;
  draft: IncidentDraft;
}

export interface AuthForm {
  email: string;
  password: string;
}

export interface WorkspaceForm {
  name: string;
}

export interface MemberForm {
  email: string;
  role: Role;
}

export interface SelectOption<T extends string> {
  value: T;
  label: string;
}

export interface ApiErrorPayload {
  message?: string;
  currentVersion?: number;
  currentIncident?: Incident;
  details?: unknown;
}

export type IncidentDraftPatch = Partial<Pick<IncidentDraft, "title" | "description" | "status" | "severity">>;

export interface RequestError extends Error {
  status?: number;
  data?: ApiErrorPayload;
}

export type RequestJson = <T = any>(path: string, options?: RequestInit) => Promise<T>;

export interface AuthScreenProps {
  authTab: AuthTab;
  authForm: AuthForm;
  authError: string;
  authLoading: boolean;
  onTabChange: Dispatch<SetStateAction<AuthTab>>;
  onFormChange: Dispatch<SetStateAction<AuthForm>>;
  onSubmit: (event: SyntheticEvent) => void | Promise<void>;
}

export interface WorkspaceSidebarProps {
  workspaces: Workspace[];
  activeWorkspaceId: string;
  onSelectWorkspace: Dispatch<SetStateAction<string>>;
  workspaceForm: WorkspaceForm;
  onWorkspaceFormChange: Dispatch<SetStateAction<WorkspaceForm>>;
  onWorkspaceSubmit: (event: SyntheticEvent) => void | Promise<void>;
  workspaceLoading: boolean;
  workspaceError: string;
  canManageMembers: boolean;
  workspaceMembers: WorkspaceMember[];
  memberForm: MemberForm;
  onMemberFormChange: Dispatch<SetStateAction<MemberForm>>;
  onMemberSubmit: (event: SyntheticEvent) => void | Promise<void>;
  memberLoading: boolean;
  memberError: string;
  onChangeMemberRole: (userId: string, role: Role) => void | Promise<void>;
  onRemoveMember: (userId: string) => void | Promise<void>;
}

export interface IncidentPanelProps {
  activeWorkspace: Workspace | null;
  canEditIncidents: boolean;
  canDeleteIncidents: boolean;
  canViewAudit: boolean;
  incidentFilter: string;
  onIncidentFilterChange: Dispatch<SetStateAction<string>>;
  showDeleted: boolean;
  onShowDeletedChange: Dispatch<SetStateAction<boolean>>;
  onCreateIncident: () => void;
  incidentError: string;
  incidentLoading: boolean;
  incidentRows: Incident[];
  selectedIncidentId: string;
  onSelectIncident: Dispatch<SetStateAction<string>>;
  incidentCursor: string | null;
  onLoadMoreIncidents: () => void;
  selectedIncident: Incident | null;
  onEditIncident: (incident: Incident) => void | Promise<void>;
  onDeleteIncident: (incident: Incident) => void | Promise<void>;
  onRestoreIncident: (incident: Incident) => void | Promise<void>;
  auditRows: AuditEntry[];
}

export interface IncidentEditorProps {
  editor: IncidentEditorState;
  canEditIncidents: boolean;
  onClose: () => void;
  onChange: (patch: IncidentDraftPatch) => void;
  onSubmit: (event: SyntheticEvent) => void | Promise<void>;
  statusOptions: SelectOption<IncidentStatus>[];
  severityOptions: SelectOption<IncidentSeverity>[];
}

export interface DashboardShellProps {
  me: User;
  notice: string;
  onLogout: () => void | Promise<void>;
}

export interface DashboardSidebarProps {
  workspaces: Workspace[];
  activeWorkspaceId: string;
  onSelectWorkspace: Dispatch<SetStateAction<string>>;
  workspaceForm: WorkspaceForm;
  onWorkspaceFormChange: Dispatch<SetStateAction<WorkspaceForm>>;
  onWorkspaceSubmit: (event: SyntheticEvent) => void | Promise<void>;
  workspaceLoading: boolean;
  workspaceError: string;
  canManageMembers: boolean;
  workspaceMembers: WorkspaceMember[];
  memberForm: MemberForm;
  onMemberFormChange: Dispatch<SetStateAction<MemberForm>>;
  onMemberSubmit: (event: SyntheticEvent) => void | Promise<void>;
  memberLoading: boolean;
  memberError: string;
  onChangeMemberRole: (userId: string, role: Role) => void | Promise<void>;
  onRemoveMember: (userId: string) => void | Promise<void>;
}

export interface DashboardIncidentProps {
  activeWorkspace: Workspace | null;
  canEditIncidents: boolean;
  canDeleteIncidents: boolean;
  canViewAudit: boolean;
  incidentFilter: string;
  onIncidentFilterChange: Dispatch<SetStateAction<string>>;
  showDeleted: boolean;
  onShowDeletedChange: Dispatch<SetStateAction<boolean>>;
  onCreateIncident: () => void;
  incidentError: string;
  incidentLoading: boolean;
  incidentRows: Incident[];
  selectedIncidentId: string;
  onSelectIncident: Dispatch<SetStateAction<string>>;
  incidentCursor: string | null;
  onLoadMoreIncidents: () => void;
  selectedIncident: Incident | null;
  onEditIncident: (incident: Incident) => void | Promise<void>;
  onDeleteIncident: (incident: Incident) => void | Promise<void>;
  onRestoreIncident: (incident: Incident) => void | Promise<void>;
  auditRows: AuditEntry[];
}

export interface DashboardProps {
  shell: DashboardShellProps;
  sidebar: DashboardSidebarProps;
  incident: DashboardIncidentProps;
}

export interface WorkspaceControllerOptions {
  requestJson: RequestJson;
  setNotice: Dispatch<SetStateAction<string>>;
}

export interface WorkspaceControllerResult {
  workspaces: Workspace[];
  workspaceError: string;
  workspaceForm: WorkspaceForm;
  setWorkspaceForm: Dispatch<SetStateAction<WorkspaceForm>>;
  workspaceLoading: boolean;
  activeWorkspaceId: string;
  setActiveWorkspaceId: Dispatch<SetStateAction<string>>;
  workspaceMembers: WorkspaceMember[];
  auditRows: AuditEntry[];
  incidentRows: Incident[];
  setIncidentRows: Dispatch<SetStateAction<Incident[]>>;
  incidentCursor: string | null;
  incidentFilter: string;
  setIncidentFilter: Dispatch<SetStateAction<string>>;
  showDeleted: boolean;
  setShowDeleted: Dispatch<SetStateAction<boolean>>;
  incidentLoading: boolean;
  incidentError: string;
  selectedIncidentId: string;
  setSelectedIncidentId: Dispatch<SetStateAction<string>>;
  memberForm: MemberForm;
  setMemberForm: Dispatch<SetStateAction<MemberForm>>;
  memberLoading: boolean;
  memberError: string;
  activeWorkspace: Workspace | null;
  canManageMembers: boolean;
  canEditIncidents: boolean;
  canDeleteIncidents: boolean;
  canViewAudit: boolean;
  selectedIncident: Incident | null;
  loadWorkspaces: () => Promise<void>;
  refreshCurrentWorkspace: () => Promise<void>;
  submitWorkspace: (event: SyntheticEvent) => void | Promise<void>;
  submitMember: (event: SyntheticEvent) => void | Promise<void>;
  changeMemberRole: (userId: string, role: Role) => Promise<void>;
  removeMember: (userId: string) => Promise<void>;
  deleteIncident: (incident: Incident) => Promise<void>;
  restoreIncident: (incident: Incident) => Promise<void>;
  loadMoreIncidents: () => Promise<void>;
  resetWorkspaceState: () => void;
}

export interface IncidentEditorControllerOptions {
  requestJson: RequestJson;
  activeWorkspaceId: string;
  selectedIncidentId: string;
  refreshCurrentWorkspace: () => Promise<void>;
  setIncidentRows: Dispatch<SetStateAction<Incident[]>>;
  setSelectedIncidentId: Dispatch<SetStateAction<string>>;
  setNotice: Dispatch<SetStateAction<string>>;
}

export interface IncidentEditorControllerResult {
  editor: IncidentEditorState;
  setEditor: Dispatch<SetStateAction<IncidentEditorState>>;
  openCreateEditor: () => void;
  openEditEditor: (incident: Incident) => void;
  closeEditor: () => void;
  submitIncident: (event: SyntheticEvent) => void | Promise<void>;
}
