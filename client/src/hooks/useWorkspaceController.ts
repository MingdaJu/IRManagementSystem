import { useEffect, useMemo, useState } from "react";
import { roleOrder } from "../constants";
import type {
  AuditEntry,
  Incident,
  MemberForm,
  Role,
  WorkspaceControllerOptions,
  WorkspaceControllerResult,
  Workspace,
  WorkspaceForm,
  WorkspaceMember
} from "../types";

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong";
}

export function useWorkspaceController({
  requestJson,
  setNotice
}: WorkspaceControllerOptions): WorkspaceControllerResult {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspaceError, setWorkspaceError] = useState<string>("");
  const [workspaceForm, setWorkspaceForm] = useState<WorkspaceForm>({ name: "" });
  const [workspaceLoading, setWorkspaceLoading] = useState<boolean>(false);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>("");
  const [workspaceMembers, setWorkspaceMembers] = useState<WorkspaceMember[]>([]);
  const [auditRows, setAuditRows] = useState<AuditEntry[]>([]);
  const [incidentRows, setIncidentRows] = useState<Incident[]>([]);
  const [incidentCursor, setIncidentCursor] = useState<string | null>(null);
  const [incidentFilter, setIncidentFilter] = useState<string>("");
  const [showDeleted, setShowDeleted] = useState<boolean>(false);
  const [incidentLoading, setIncidentLoading] = useState<boolean>(false);
  const [incidentError, setIncidentError] = useState<string>("");
  const [selectedIncidentId, setSelectedIncidentId] = useState<string>("");
  const [memberForm, setMemberForm] = useState<MemberForm>({ email: "", role: "member" });
  const [memberLoading, setMemberLoading] = useState<boolean>(false);
  const [memberError, setMemberError] = useState<string>("");

  const activeWorkspace = useMemo(
    () => workspaces.find((workspace) => workspace.id === activeWorkspaceId) || null,
    [workspaces, activeWorkspaceId]
  );

  const currentRole = activeWorkspace?.role;
  const canManageMembers = currentRole ? roleOrder[currentRole] >= roleOrder.admin : false;
  const canEditIncidents = currentRole ? roleOrder[currentRole] >= roleOrder.member : false;
  const canDeleteIncidents = currentRole ? roleOrder[currentRole] >= roleOrder.admin : false;
  const canViewAudit = currentRole ? roleOrder[currentRole] >= roleOrder.admin : false;

  // Load the signed-in user's workspaces and keep the active selection valid.
  async function loadWorkspaces(preferredActiveWorkspaceId?: string): Promise<{ workspaces: Workspace[]; activeWorkspaceId: string }> {
    const data = await requestJson<{ workspaces: Workspace[] }>("/workspaces");
    setWorkspaces(data.workspaces);
    const currentActiveWorkspaceId = activeWorkspaceId;
    let nextActiveWorkspaceId = currentActiveWorkspaceId;

    if (preferredActiveWorkspaceId) {
      nextActiveWorkspaceId = data.workspaces.some((workspace) => workspace.id === preferredActiveWorkspaceId)
        ? preferredActiveWorkspaceId
        : data.workspaces[0]?.id || "";
    } else if (!currentActiveWorkspaceId && data.workspaces.length > 0) {
      nextActiveWorkspaceId = data.workspaces[0].id;
    } else if (currentActiveWorkspaceId && !data.workspaces.some((workspace) => workspace.id === currentActiveWorkspaceId)) {
      nextActiveWorkspaceId = data.workspaces[0]?.id || "";
    }

    if (nextActiveWorkspaceId !== currentActiveWorkspaceId) {
      setActiveWorkspaceId(nextActiveWorkspaceId);
    }

    return { workspaces: data.workspaces, activeWorkspaceId: nextActiveWorkspaceId };
  }

  async function loadWorkspaceData(workspaceId: string, workspaceList: Workspace[] = workspaces): Promise<void> {
    if (!workspaceId) {
      // Clearing the selection should also clear all workspace-specific data.
      setWorkspaceError("");
      setIncidentError("");
      setMemberError("");
      setWorkspaceMembers([]);
      setAuditRows([]);
      setIncidentRows([]);
      setIncidentCursor(null);
      setSelectedIncidentId("");
      return;
    }

    const workspace = workspaceList.find((item) => item.id === workspaceId) || null;
    const workspaceRole = workspace?.role || null;
    const workspaceCanManageMembers = workspaceRole ? roleOrder[workspaceRole] >= roleOrder.admin : false;
    const workspaceCanViewAudit = workspaceRole ? roleOrder[workspaceRole] >= roleOrder.admin : false;

    setWorkspaceError("");
    setIncidentError("");
    setMemberError("");
    setIncidentLoading(true);

    try {
      // Fetch incidents, members, and audit logs in parallel for a full workspace refresh.
      const [incidents, members, audit] = await Promise.all([
        requestJson<{ incidents: Incident[]; nextCursor?: string | null }>(
          `/workspaces/${workspaceId}/incidents?status=${incidentFilter}&includeDeleted=${showDeleted ? "1" : "0"}&limit=20`
        ),
        workspaceCanManageMembers
          ? requestJson<{ members: WorkspaceMember[] }>(`/workspaces/${workspaceId}/members`)
          : Promise.resolve({ members: [] as WorkspaceMember[] }),
        workspaceCanViewAudit
          ? requestJson<{ audit: AuditEntry[] }>(`/workspaces/${workspaceId}/audit`)
          : Promise.resolve({ audit: [] as AuditEntry[] })
      ]);

      setIncidentRows(incidents.incidents);
      setIncidentCursor(incidents.nextCursor || null);
      setWorkspaceMembers(members.members || []);
      setAuditRows(audit.audit || []);
      setSelectedIncidentId(incidents.incidents[0]?.id || "");
    } catch (error) {
      const message = getErrorMessage(error);
      setIncidentError(message);
      setWorkspaceError(message);
    } finally {
      setIncidentLoading(false);
    }
  }

  async function refreshCurrentWorkspace(): Promise<void> {
    setMemberError("");
    const result = await loadWorkspaces();
    await loadWorkspaceData(result.activeWorkspaceId, result.workspaces);
  }

  async function submitWorkspace(event: any): Promise<void> {
    event.preventDefault();
    setWorkspaceLoading(true);
    setWorkspaceError("");

    try {
      // Creating a workspace is a single POST, then we refresh the workspace list.
      const result = await requestJson<{ workspace?: Workspace }>("/workspaces", {
        method: "POST",
        body: JSON.stringify({ name: workspaceForm.name })
      });
      setWorkspaceForm({ name: "" });
      await loadWorkspaces(result.workspace?.id);
      setNotice("Workspace created.");
    } catch (error) {
      setWorkspaceError(getErrorMessage(error));
    } finally {
      setWorkspaceLoading(false);
    }
  }

  async function submitMember(event: any): Promise<void> {
    event.preventDefault();
    if (!activeWorkspaceId) return;

    setMemberLoading(true);
    setMemberError("");
    try {
      await requestJson(`/workspaces/${activeWorkspaceId}/members`, {
        method: "POST",
        body: JSON.stringify(memberForm)
      });
      setMemberForm({ email: "", role: "member" });
      await refreshCurrentWorkspace();
      setMemberError("");
      setNotice("Member added.");
    } catch (error) {
      setMemberError(getErrorMessage(error));
    } finally {
      setMemberLoading(false);
    }
  }

  async function changeMemberRole(userId: string, role: Role): Promise<void> {
    setMemberError("");
    try {
      await requestJson(`/workspaces/${activeWorkspaceId}/members/${userId}`, {
        method: "PATCH",
        body: JSON.stringify({ role })
      });
      await refreshCurrentWorkspace();
      setMemberError("");
      setNotice("Member role updated.");
    } catch (error) {
      setMemberError(getErrorMessage(error));
    }
  }

  async function removeMember(userId: string): Promise<void> {
    if (!window.confirm("Remove this member?")) return;

    setMemberError("");
    try {
      await requestJson(`/workspaces/${activeWorkspaceId}/members/${userId}`, {
        method: "DELETE"
      });
      await refreshCurrentWorkspace();
      setMemberError("");
      setNotice("Member removed.");
    } catch (error) {
      setMemberError(getErrorMessage(error));
    }
  }

  async function deleteIncident(incident: Incident): Promise<void> {
    if (!activeWorkspaceId || !window.confirm(`Delete ${incident.title}?`)) return;

    try {
      await requestJson(`/workspaces/${activeWorkspaceId}/incidents/${incident.id}`, {
        method: "DELETE"
      });
      await refreshCurrentWorkspace();
      setNotice("Incident deleted.");
    } catch (error) {
      setWorkspaceError(getErrorMessage(error));
    }
  }

  async function restoreIncident(incident: Incident): Promise<void> {
    try {
      await requestJson(`/workspaces/${activeWorkspaceId}/incidents/${incident.id}/restore`, {
        method: "POST"
      });
      await refreshCurrentWorkspace();
      setNotice("Incident restored.");
    } catch (error) {
      setWorkspaceError(getErrorMessage(error));
    }
  }

  async function loadMoreIncidents(): Promise<void> {
    if (!incidentCursor || !activeWorkspaceId) return;

    setIncidentLoading(true);
    try {
      // Ask the backend for the next page of incidents in the current workspace.
      // limit controls the page size, and cursor tells the server where to continue.
      const data = await requestJson<{ incidents: Incident[]; nextCursor?: string | null }>(
        `/workspaces/${activeWorkspaceId}/incidents?status=${incidentFilter}&includeDeleted=${showDeleted ? "1" : "0"}&limit=20&cursor=${incidentCursor}`
      );
      // Append the new page instead of replacing the existing list.
      setIncidentRows((current) => [...current, ...data.incidents]);
      setIncidentCursor(data.nextCursor || null);
    } catch (error) {
      setIncidentError(getErrorMessage(error));
    } finally {
      setIncidentLoading(false);
    }
  }

  function resetWorkspaceState(): void {
    setWorkspaces([]);
    setWorkspaceError("");
    setWorkspaceForm({ name: "" });
    setWorkspaceLoading(false);
    setActiveWorkspaceId("");
    setWorkspaceMembers([]);
    setAuditRows([]);
    setIncidentRows([]);
    setIncidentCursor(null);
    setIncidentFilter("");
    setShowDeleted(false);
    setIncidentLoading(false);
    setIncidentError("");
    setSelectedIncidentId("");
    setMemberForm({ email: "", role: "member" });
    setMemberLoading(false);
    setMemberError("");
  }

  useEffect(() => {
    if (!activeWorkspaceId) {
      setWorkspaceError("");
      setIncidentError("");
      setMemberError("");
      setWorkspaceMembers([]);
      setAuditRows([]);
      setIncidentRows([]);
      setIncidentCursor(null);
      setSelectedIncidentId("");
      return;
    }
    loadWorkspaceData(activeWorkspaceId, workspaces).catch((error: unknown) => {
      setWorkspaceError(getErrorMessage(error));
    });
  }, [activeWorkspaceId, incidentFilter, showDeleted, workspaces]);

  const selectedIncident = incidentRows.find((incident) => incident.id === selectedIncidentId) || null;

  return {
    workspaces,
    workspaceError,
    workspaceForm,
    setWorkspaceForm,
    workspaceLoading,
    activeWorkspaceId,
    setActiveWorkspaceId,
    workspaceMembers,
    auditRows,
    incidentRows,
    setIncidentRows,
    incidentCursor,
    incidentFilter,
    setIncidentFilter,
    showDeleted,
    setShowDeleted,
    incidentLoading,
    incidentError,
    selectedIncidentId,
    setSelectedIncidentId,
    memberForm,
    setMemberForm,
    memberLoading,
    memberError,
    activeWorkspace,
    canManageMembers,
    canEditIncidents,
    canDeleteIncidents,
    canViewAudit,
    selectedIncident,
    loadWorkspaces,
    refreshCurrentWorkspace,
    submitWorkspace,
    submitMember,
    changeMemberRole,
    removeMember,
    deleteIncident,
    restoreIncident,
    loadMoreIncidents,
    resetWorkspaceState
  };
}
