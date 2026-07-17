import { useEffect, useState, type SyntheticEvent, type SetStateAction } from "react";
import { apiFetch, clearToken, getToken, setToken } from "../api";
import { severityOptions, statusOptions } from "../constants";
import type {
  ApiErrorPayload,
  AuthForm,
  AuthTab,
  Session,
  RequestError,
  User
} from "../types";
import { useIncidentEditorController } from "./useIncidentEditorController";
import { useWorkspaceController } from "./useWorkspaceController";

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong";
}

export function useAppController() {
  const [authTabState, updateAuthTab] = useState<AuthTab>("login");
  const [authForm, setAuthForm] = useState<AuthForm>({ email: "", password: "" });
  const [authError, setAuthError] = useState<string>("");
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [session, setSession] = useState<Session | null>(() => {
    const token = getToken();
    return token ? { token } : null;
  });
  const [me, setMe] = useState<User | null>(null);
  const [notice, setNotice] = useState<string>("");

  // Switching tabs also clears the current auth form so the UI stays predictable.
  const setAuthTab = (nextTab: SetStateAction<AuthTab>): void => {
    const resolvedTab = typeof nextTab === "function" ? nextTab(authTabState) : nextTab;
    updateAuthTab(resolvedTab);
    setAuthError("");
    setAuthForm({ email: "", password: "" });
  };

  function handleLogout(): void {
    // Clear both local auth state and workspace state after sign-out.
    clearToken();
    setSession(null);
    setMe(null);
    setAuthTab("login");
    setAuthLoading(false);
    setNotice("");
    workspace.resetWorkspaceState();
    editor.closeEditor();
  }

  async function requestJson<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
    try {
      return await apiFetch<T>(path, options);
    } catch (error) {
      const requestError = error as RequestError;
      // 401 redirect: clear token and reset the app back to the signed-out state.
      if (requestError.status === 401) {
        handleLogout();
      }
      throw error;
    }
  }

  const workspace = useWorkspaceController({ requestJson, setNotice });
  const editor = useIncidentEditorController({
    requestJson,
    activeWorkspaceId: workspace.activeWorkspaceId,
    selectedIncidentId: workspace.selectedIncidentId,
    refreshCurrentWorkspace: workspace.refreshCurrentWorkspace,
    setIncidentRows: workspace.setIncidentRows,
    setSelectedIncidentId: workspace.setSelectedIncidentId,
    setNotice
  });

  async function loadSession(): Promise<void> {
    if (!getToken()) return;
    const data = await requestJson<{ user: User }>("/auth/me");
    setMe(data.user);
    await workspace.loadWorkspaces();
  }

  useEffect(() => {
    if (session?.token) {
      loadSession().catch((error: unknown) => {
        const requestError = error as RequestError;
        if (requestError.status !== 401) {
          setNotice(getErrorMessage(error));
        }
      });
    }
  }, []);

  async function submitAuth(event: SyntheticEvent): Promise<void> {
    event.preventDefault();
    setAuthLoading(true);
    setAuthError("");

    try {
      // Login and register share the same request flow, only the endpoint and payload differ.
      const path = authTabState === "login" ? "/auth/login" : "/auth/register";
      const payload = { email: authForm.email, password: authForm.password };
      const data = await apiFetch<{ token: string; user: User }>(path, {
        method: "POST",
        body: JSON.stringify(payload)
      });
      setToken(data.token);
      setSession({ token: data.token });
      setMe(data.user);
      setNotice("");
      await workspace.loadWorkspaces();
    } catch (error) {
      setAuthError(getErrorMessage(error));
    } finally {
      setAuthLoading(false);
    }
  }

  async function logout(): Promise<void> {
    try {
      await requestJson("/auth/logout", { method: "POST" });
    } catch (error) {
      // Ignore logout failures and continue clearing client state.
    }
    handleLogout();
  }

  return {
    authTab: authTabState,
    setAuthTab,
    authForm,
    setAuthForm,
    authError,
    authLoading,
    session,
    me,
    workspaces: workspace.workspaces,
    workspaceError: workspace.workspaceError,
    workspaceForm: workspace.workspaceForm,
    setWorkspaceForm: workspace.setWorkspaceForm,
    workspaceLoading: workspace.workspaceLoading,
    activeWorkspaceId: workspace.activeWorkspaceId,
    setActiveWorkspaceId: workspace.setActiveWorkspaceId,
    workspaceMembers: workspace.workspaceMembers,
    auditRows: workspace.auditRows,
    incidentRows: workspace.incidentRows,
    incidentCursor: workspace.incidentCursor,
    incidentFilter: workspace.incidentFilter,
    setIncidentFilter: workspace.setIncidentFilter,
    showDeleted: workspace.showDeleted,
    setShowDeleted: workspace.setShowDeleted,
    incidentLoading: workspace.incidentLoading,
    incidentError: workspace.incidentError,
    selectedIncidentId: workspace.selectedIncidentId,
    setSelectedIncidentId: workspace.setSelectedIncidentId,
    notice,
    editor: editor.editor,
    setEditor: editor.setEditor,
    memberForm: workspace.memberForm,
    setMemberForm: workspace.setMemberForm,
    memberLoading: workspace.memberLoading,
    memberError: workspace.memberError,
    activeWorkspace: workspace.activeWorkspace,
    canManageMembers: workspace.canManageMembers,
    canEditIncidents: workspace.canEditIncidents,
    canDeleteIncidents: workspace.canDeleteIncidents,
    canViewAudit: workspace.canViewAudit,
    selectedIncident: workspace.selectedIncident,
    loadMoreIncidents: workspace.loadMoreIncidents,
    openCreateEditor: editor.openCreateEditor,
    openEditEditor: editor.openEditEditor,
    submitAuth,
    submitWorkspace: workspace.submitWorkspace,
    submitIncident: editor.submitIncident,
    submitMember: workspace.submitMember,
    changeMemberRole: workspace.changeMemberRole,
    deleteIncident: workspace.deleteIncident,
    restoreIncident: workspace.restoreIncident,
    removeMember: workspace.removeMember,
    logout,
    statusOptions,
    severityOptions
  };
}
