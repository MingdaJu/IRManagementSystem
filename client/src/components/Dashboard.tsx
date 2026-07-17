import WorkspaceSidebar from "./WorkspaceSidebar";
import IncidentPanel from "./IncidentPanel";
import type { DashboardProps } from "../types";

export default function Dashboard({ shell, sidebar, incident }: DashboardProps) {
  const { me, notice, onLogout } = shell;
  const {
    workspaces,
    activeWorkspaceId,
    onSelectWorkspace,
    workspaceForm,
    onWorkspaceFormChange,
    onWorkspaceSubmit,
    workspaceLoading,
    workspaceError,
    canManageMembers,
    workspaceMembers,
    memberForm,
    onMemberFormChange,
    onMemberSubmit,
    memberLoading,
    memberError,
    onChangeMemberRole,
    onRemoveMember
  } = sidebar;
  const {
    activeWorkspace,
    canEditIncidents,
    canDeleteIncidents,
    canViewAudit,
    incidentFilter,
    onIncidentFilterChange,
    showDeleted,
    onShowDeletedChange,
    onCreateIncident,
    incidentError,
    incidentLoading,
    incidentRows,
    selectedIncidentId,
    onSelectIncident,
    incidentCursor,
    onLoadMoreIncidents,
    selectedIncident,
    onEditIncident,
    onDeleteIncident,
    onRestoreIncident,
    auditRows
  } = incident;

  return (
    <div className="app-shell">
      <header className="topbar card">
        <div>
          <h1>Workspace Incident Control Center</h1>
        </div>

        <div className="topbar-meta">
          <div className="pill">
            <span>Signed in as</span>
            <strong>{me.email}</strong>
          </div>
          <button className="ghost-button" onClick={onLogout}>
            Sign out
          </button>
        </div>
      </header>

      {notice ? <p className="notice">{notice}</p> : null}

      <main className="workspace-grid">
        <WorkspaceSidebar
          workspaces={workspaces}
          activeWorkspaceId={activeWorkspaceId}
          onSelectWorkspace={onSelectWorkspace}
          workspaceForm={workspaceForm}
          onWorkspaceFormChange={onWorkspaceFormChange}
          onWorkspaceSubmit={onWorkspaceSubmit}
          workspaceLoading={workspaceLoading}
          workspaceError={workspaceError}
          canManageMembers={canManageMembers}
          workspaceMembers={workspaceMembers}
          memberForm={memberForm}
          onMemberFormChange={onMemberFormChange}
          onMemberSubmit={onMemberSubmit}
          memberLoading={memberLoading}
          memberError={memberError}
          onChangeMemberRole={onChangeMemberRole}
          onRemoveMember={onRemoveMember}
        />

        <IncidentPanel
          activeWorkspace={activeWorkspace}
          canEditIncidents={canEditIncidents}
          canDeleteIncidents={canDeleteIncidents}
          canViewAudit={canViewAudit}
          incidentFilter={incidentFilter}
          onIncidentFilterChange={onIncidentFilterChange}
          showDeleted={showDeleted}
          onShowDeletedChange={onShowDeletedChange}
          onCreateIncident={onCreateIncident}
          incidentError={incidentError}
          incidentLoading={incidentLoading}
          incidentRows={incidentRows}
          selectedIncidentId={selectedIncidentId}
          onSelectIncident={onSelectIncident}
          incidentCursor={incidentCursor}
          onLoadMoreIncidents={onLoadMoreIncidents}
          selectedIncident={selectedIncident}
          onEditIncident={onEditIncident}
          onDeleteIncident={onDeleteIncident}
          onRestoreIncident={onRestoreIncident}
          auditRows={auditRows}
        />
      </main>
    </div>
  );
}
