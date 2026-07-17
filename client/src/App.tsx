import React from "react";
import AuthScreen from "./components/AuthScreen";
import Dashboard from "./components/Dashboard";
import IncidentEditor from "./components/IncidentEditor";
import { useAppController } from "./hooks/useAppController";
import { emptyDraft } from "./utils";
import type { IncidentDraftPatch } from "./types";

export default function App() {
  const {
    session,
    me,
    authTab,
    setAuthTab,
    authForm,
    setAuthForm,
    authError,
    authLoading,
    notice,
    logout,
    workspaces,
    activeWorkspaceId,
    setActiveWorkspaceId,
    workspaceForm,
    setWorkspaceForm,
    submitWorkspace,
    workspaceLoading,
    workspaceError,
    canManageMembers,
    workspaceMembers,
    memberForm,
    setMemberForm,
    submitMember,
    memberLoading,
    memberError,
    changeMemberRole,
    removeMember,
    activeWorkspace,
    canEditIncidents,
    canDeleteIncidents,
    canViewAudit,
    incidentFilter,
    setIncidentFilter,
    showDeleted,
    setShowDeleted,
    openCreateEditor,
    incidentError,
    incidentLoading,
    incidentRows,
    selectedIncidentId,
    setSelectedIncidentId,
    incidentCursor,
    loadMoreIncidents,
    selectedIncident,
    openEditEditor,
    deleteIncident,
    restoreIncident,
    auditRows,
    editor,
    setEditor,
    submitAuth,
    submitIncident,
    statusOptions,
    severityOptions
  } = useAppController();

  if (!session || !me) {
    return (
      <AuthScreen
        authTab={authTab}
        authForm={authForm}
        authError={authError}
        authLoading={authLoading}
        onTabChange={setAuthTab}
        onFormChange={setAuthForm}
        onSubmit={submitAuth}
      />
    );
  }

  return (
    <>
      <Dashboard
        shell={{ me, notice, onLogout: logout }}
        sidebar={{
          workspaces,
          activeWorkspaceId,
          onSelectWorkspace: setActiveWorkspaceId,
          workspaceForm,
          onWorkspaceFormChange: setWorkspaceForm,
          onWorkspaceSubmit: submitWorkspace,
          workspaceLoading,
          workspaceError,
          canManageMembers,
          workspaceMembers,
          memberForm,
          onMemberFormChange: setMemberForm,
          onMemberSubmit: submitMember,
          memberLoading,
          memberError,
          onChangeMemberRole: changeMemberRole,
          onRemoveMember: removeMember
        }}
        incident={{
          activeWorkspace,
          canEditIncidents,
          canDeleteIncidents,
          canViewAudit,
          incidentFilter,
          onIncidentFilterChange: setIncidentFilter,
          showDeleted,
          onShowDeletedChange: setShowDeleted,
          onCreateIncident: openCreateEditor,
          incidentError,
          incidentLoading,
          incidentRows,
          selectedIncidentId,
          onSelectIncident: setSelectedIncidentId,
          incidentCursor,
          onLoadMoreIncidents: loadMoreIncidents,
          selectedIncident,
          onEditIncident: openEditEditor,
          onDeleteIncident: deleteIncident,
          onRestoreIncident: restoreIncident,
          auditRows
        }}
      />

      {editor.open ? (
        <IncidentEditor
          editor={editor}
          canEditIncidents={canEditIncidents}
          onClose={() =>
            setEditor({
              open: false,
              mode: "create",
              saving: false,
              error: "",
              conflict: null,
              draft: emptyDraft()
            })
          }
          onChange={(patch: IncidentDraftPatch) =>
            setEditor((current) => ({
              ...current,
              draft: { ...current.draft, ...patch }
            }))
          }
          onSubmit={submitIncident}
          statusOptions={statusOptions}
          severityOptions={severityOptions}
        />
      ) : null}
    </>
  );
}

