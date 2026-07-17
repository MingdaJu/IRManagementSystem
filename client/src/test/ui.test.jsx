import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import Dashboard from "../components/Dashboard";
import AuthScreen from "../components/AuthScreen";
import IncidentPanel from "../components/IncidentPanel";
import WorkspaceSidebar from "../components/WorkspaceSidebar";
import { useAppController } from "../hooks/useAppController";

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  clearToken: vi.fn(),
  getToken: vi.fn(),
  setToken: vi.fn(),
  useWorkspaceController: vi.fn(),
  useIncidentEditorController: vi.fn()
}));

vi.mock("../api", () => ({
  apiFetch: mocks.apiFetch,
  clearToken: mocks.clearToken,
  getToken: mocks.getToken,
  setToken: mocks.setToken
}));

vi.mock("../hooks/useWorkspaceController", () => ({
  useWorkspaceController: mocks.useWorkspaceController
}));

vi.mock("../hooks/useIncidentEditorController", () => ({
  useIncidentEditorController: mocks.useIncidentEditorController
}));

const emptyWorkspace = {
  workspaces: [],
  workspaceError: "",
  workspaceForm: { name: "" },
  setWorkspaceForm: vi.fn(),
  workspaceLoading: false,
  activeWorkspaceId: "",
  setActiveWorkspaceId: vi.fn(),
  workspaceMembers: [],
  auditRows: [],
  incidentRows: [],
  setIncidentRows: vi.fn(),
  incidentCursor: null,
  incidentFilter: "all",
  setIncidentFilter: vi.fn(),
  showDeleted: false,
  setShowDeleted: vi.fn(),
  incidentLoading: false,
  incidentError: "",
  selectedIncidentId: "",
  setSelectedIncidentId: vi.fn(),
  memberForm: { email: "", role: "member" },
  setMemberForm: vi.fn(),
  memberLoading: false,
  memberError: "",
  activeWorkspace: null,
  canManageMembers: false,
  canEditIncidents: true,
  canDeleteIncidents: true,
  canViewAudit: true,
  selectedIncident: null,
  loadWorkspaces: vi.fn().mockResolvedValue(undefined),
  refreshCurrentWorkspace: vi.fn().mockResolvedValue(undefined),
  submitWorkspace: vi.fn(),
  submitMember: vi.fn(),
  changeMemberRole: vi.fn().mockResolvedValue(undefined),
  removeMember: vi.fn().mockResolvedValue(undefined),
  deleteIncident: vi.fn().mockResolvedValue(undefined),
  restoreIncident: vi.fn().mockResolvedValue(undefined),
  loadMoreIncidents: vi.fn().mockResolvedValue(undefined),
  resetWorkspaceState: vi.fn()
};

const emptyEditor = {
  editor: {
    open: false,
    mode: "create",
    saving: false,
    error: "",
    conflict: null,
    draft: {
      idempotencyKey: "test-key",
      title: "",
      description: "",
      status: "open",
      severity: "medium",
      version: 1
    }
  },
  setEditor: vi.fn(),
  openCreateEditor: vi.fn(),
  openEditEditor: vi.fn(),
  closeEditor: vi.fn(),
  submitIncident: vi.fn().mockResolvedValue(undefined)
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

beforeEach(() => {
  mocks.getToken.mockReturnValue(null);
  mocks.apiFetch.mockResolvedValue({});
  mocks.useWorkspaceController.mockReturnValue(emptyWorkspace);
  mocks.useIncidentEditorController.mockReturnValue(emptyEditor);
});

describe("app shell behavior", () => {
  it("clears auth state after logout", async () => {
    const { result } = renderHook(() => useAppController());

    act(() => {
      result.current.setAuthTab("register");
      result.current.setAuthForm({
        email: "alice@example.com",
        password: "secret"
      });
    });

    expect(result.current.authTab).toBe("register");
    expect(result.current.authForm.email).toBe("alice@example.com");

    await act(async () => {
      await result.current.logout();
    });

    expect(mocks.apiFetch).toHaveBeenCalledWith("/auth/logout", { method: "POST" });
    expect(mocks.clearToken).toHaveBeenCalledTimes(1);
    expect(emptyWorkspace.resetWorkspaceState).toHaveBeenCalledTimes(1);
    expect(emptyEditor.closeEditor).toHaveBeenCalledTimes(1);
    expect(result.current.authTab).toBe("login");
    expect(result.current.authForm).toEqual({
      email: "",
      password: ""
    });
    expect(result.current.session).toBeNull();
    expect(result.current.me).toBeNull();
  });

  it("shows the register form and switches tabs", () => {
    const onTabChange = vi.fn();
    const onFormChange = vi.fn();
    const onSubmit = vi.fn();

    render(
      <AuthScreen
        authTab="register"
        authForm={{ email: "jane@example.com", password: "secret" }}
        authError=""
        authLoading={false}
        onTabChange={onTabChange}
        onFormChange={onFormChange}
        onSubmit={onSubmit}
      />
    );
    expect(screen.getByRole("button", { name: "Create account" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Login" }));
    expect(onTabChange).toHaveBeenCalledWith("login");
  });

  it("renders the login state with loading and error feedback", () => {
    render(
      <AuthScreen
        authTab="login"
        authForm={{ email: "user@example.com", password: "secret" }}
        authError="Invalid credentials"
        authLoading={true}
        onTabChange={vi.fn()}
        onFormChange={vi.fn()}
        onSubmit={vi.fn()}
      />
    );
    expect(screen.getByRole("button", { name: "Working..." })).toBeTruthy();
    expect(screen.getByText("Invalid credentials")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Register" })).toBeTruthy();
  });

  it("renders the dashboard and editor after the session loads", async () => {
    const workspace = {
      id: "ws-1",
      name: "Northwind",
      role: "admin",
      createdBy: "user-1",
      createdAt: "2026-07-10T10:00:00.000Z",
      updatedAt: "2026-07-10T10:00:00.000Z"
    };

    const incident = {
      id: "incident-1",
      workspaceId: workspace.id,
      title: "API timeout",
      description: "Gateway spikes",
      status: "open",
      severity: "high",
      version: 2,
      createdBy: "user-1",
      creatorEmail: "alice@example.com",
      createdAt: "2026-07-10T10:00:00.000Z",
      updatedAt: "2026-07-10T10:10:00.000Z",
      deletedAt: null
    };

    const member = {
      id: "member-1",
      workspaceId: workspace.id,
      userId: "user-2",
      role: "member",
      createdAt: "2026-07-10T10:00:00.000Z",
      updatedAt: "2026-07-10T10:00:00.000Z",
      user: {
        id: "user-2",
        name: "Bob",
        email: "bob@example.com"
      }
    };

    const setEditor = vi.fn();
    const loadWorkspaces = vi.fn().mockResolvedValue(undefined);

    mocks.getToken.mockReturnValue("token-1");
    mocks.apiFetch.mockImplementation(async (path) => {
      if (path === "/auth/me") {
        return {
          user: {
            id: "user-1",
            name: "Alice",
            email: "alice@example.com"
          }
        };
      }

      return {};
    });
    mocks.useWorkspaceController.mockReturnValue({
      ...emptyWorkspace,
      workspaces: [workspace],
      activeWorkspaceId: workspace.id,
      activeWorkspace: workspace,
      canManageMembers: true,
      canEditIncidents: true,
      canDeleteIncidents: true,
      canViewAudit: true,
      workspaceMembers: [member],
      incidentRows: [incident],
      incidentCursor: null,
      incidentFilter: "",
      showDeleted: false,
      selectedIncidentId: incident.id,
      selectedIncident: incident,
      auditRows: [],
      loadWorkspaces
    });
    mocks.useIncidentEditorController.mockReturnValue({
      ...emptyEditor,
      editor: {
        ...emptyEditor.editor,
        open: true,
        mode: "edit",
        draft: {
          idempotencyKey: "test-key",
          title: incident.title,
          description: incident.description,
          status: incident.status,
          severity: incident.severity,
          version: incident.version
        }
      },
      setEditor
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Workspace Incident Control Center" })).toBeTruthy();
    });

    expect(screen.getByRole("heading", { name: "Northwind", level: 2 })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Update incident", level: 3 })).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText("Incident title"), {
      target: { value: "Updated title" }
    });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(setEditor).toHaveBeenCalled();
    expect(loadWorkspaces).toHaveBeenCalled();
  });
});

describe("dashboard ui", () => {
  const shell = {
    me: {
      id: "user-1",
      name: "Alice",
      email: "alice@example.com"
    },
    notice: "Signed in successfully.",
    onLogout: vi.fn()
  };

  const workspace = {
    id: "ws-1",
    name: "Northwind",
    role: "admin",
    createdBy: "user-1",
    createdAt: "2026-07-10T10:00:00.000Z",
    updatedAt: "2026-07-10T10:00:00.000Z"
  };

  const member = {
    id: "member-1",
    workspaceId: workspace.id,
    userId: "user-2",
    role: "member",
    createdAt: "2026-07-10T10:00:00.000Z",
    updatedAt: "2026-07-10T10:00:00.000Z",
    user: {
      id: "user-2",
      name: "Bob",
      email: "bob@example.com"
    }
  };

  const incident = {
    id: "incident-1",
    workspaceId: workspace.id,
    title: "API timeout",
    description: "Gateway spikes",
    status: "open",
    severity: "high",
    version: 2,
    createdBy: "user-1",
    createdAt: "2026-07-10T10:00:00.000Z",
    updatedAt: "2026-07-10T10:10:00.000Z",
    deletedAt: null
  };

  const sidebar = {
    workspaces: [workspace],
    activeWorkspaceId: workspace.id,
    onSelectWorkspace: vi.fn(),
    workspaceForm: { name: "" },
    onWorkspaceFormChange: vi.fn(),
    onWorkspaceSubmit: vi.fn(),
    workspaceLoading: false,
    workspaceError: "",
    canManageMembers: true,
    workspaceMembers: [member],
    memberForm: { email: "", role: "member" },
    onMemberFormChange: vi.fn(),
    onMemberSubmit: vi.fn(),
    memberLoading: false,
    memberError: "",
    onChangeMemberRole: vi.fn(),
    onRemoveMember: vi.fn()
  };

    const incidentPanel = {
    activeWorkspace: workspace,
    canEditIncidents: true,
    canDeleteIncidents: true,
    canViewAudit: true,
    incidentFilter: "",
    onIncidentFilterChange: vi.fn(),
    showDeleted: false,
    onShowDeletedChange: vi.fn(),
    onCreateIncident: vi.fn(),
    incidentError: "",
    incidentLoading: false,
    incidentRows: [incident],
    selectedIncidentId: incident.id,
    onSelectIncident: vi.fn(),
    incidentCursor: null,
    onLoadMoreIncidents: vi.fn(),
    selectedIncident: incident,
    onEditIncident: vi.fn(),
    onDeleteIncident: vi.fn(),
    onRestoreIncident: vi.fn(),
    auditRows: [
      {
        id: "audit-1",
        workspaceId: workspace.id,
        actorId: "user-1",
        actorEmail: "alice@example.com",
        action: "incident.created",
        entityType: "incident",
        entityId: incident.id,
        metadata: { title: incident.title, status: incident.status, severity: incident.severity },
        createdAt: "2026-07-10T10:00:00.000Z"
      }
    ]
  };

  it("renders the main workspace dashboard", () => {
    render(<Dashboard shell={shell} sidebar={sidebar} incident={incidentPanel} />);

    expect(screen.getByRole("heading", { name: "Workspace Incident Control Center" })).toBeTruthy();
    expect(screen.getByText("Signed in as")).toBeTruthy();
    expect(screen.getByText("alice@example.com")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Northwind", level: 2 })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "API timeout", level: 3 })).toBeTruthy();
    expect(screen.getByText("alice@example.com")).toBeTruthy();
    expect(screen.getByText("Audit log")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete" })).toBeTruthy();
  });

  it("shows empty states when nothing is selected", () => {
    render(
      <Dashboard
        shell={{ ...shell, notice: "" }}
        sidebar={{
          ...sidebar,
          workspaces: [],
          workspaceMembers: [],
          canManageMembers: false
        }}
        incident={{
          ...incidentPanel,
          activeWorkspace: null,
          incidentRows: [],
          selectedIncident: null,
          auditRows: [],
          canEditIncidents: false,
          canDeleteIncidents: false,
          canViewAudit: false
        }}
      />
    );

    expect(screen.getByText("Create your first workspace to begin.")).toBeTruthy();
    expect(screen.getByText("Select a workspace")).toBeTruthy();
    expect(screen.getByText("No incidents match the current filter.")).toBeTruthy();
    expect(screen.getByText("No more results")).toBeTruthy();
  });

  it("renders member controls and incident details", () => {
    render(
      <WorkspaceSidebar
        workspaces={[workspace]}
        activeWorkspaceId={workspace.id}
        onSelectWorkspace={vi.fn()}
        workspaceForm={{ name: "" }}
        onWorkspaceFormChange={vi.fn()}
        onWorkspaceSubmit={vi.fn()}
        workspaceLoading={true}
        workspaceError="Workspace error"
        canManageMembers={true}
        workspaceMembers={[member]}
        memberForm={{ email: "new@example.com", role: "admin" }}
        onMemberFormChange={vi.fn()}
        onMemberSubmit={vi.fn()}
        memberLoading={true}
        memberError="Member error"
        onChangeMemberRole={vi.fn()}
        onRemoveMember={vi.fn()}
      />
    );

    expect(screen.getByText("Workspace error")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Creating..." })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Adding..." })).toBeTruthy();
    expect(screen.getByText("Member error")).toBeTruthy();
    expect(screen.getByRole("button", { name: /NorthwindAdmin/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove" })).toBeTruthy();

    const memberCard = screen.getByText("bob@example.com").closest("article");
    expect(memberCard).toBeTruthy();
    expect(within(memberCard).getByRole("button", { name: "Remove" })).toBeTruthy();
  });

  it("shows the empty state when the user cannot manage members", () => {
    render(
      <WorkspaceSidebar
        workspaces={[]}
        activeWorkspaceId={workspace.id}
        onSelectWorkspace={vi.fn()}
        workspaceForm={{ name: "" }}
        onWorkspaceFormChange={vi.fn()}
        onWorkspaceSubmit={vi.fn()}
        workspaceLoading={false}
        workspaceError=""
        canManageMembers={false}
        workspaceMembers={[]}
        memberForm={{ email: "", role: "member" }}
        onMemberFormChange={vi.fn()}
        onMemberSubmit={vi.fn()}
        memberLoading={false}
        memberError=""
        onChangeMemberRole={vi.fn()}
        onRemoveMember={vi.fn()}
      />
    );

    expect(screen.getByText("Create your first workspace to begin.")).toBeTruthy();
    expect(screen.queryByText("Members")).toBeNull();
  });

  it("shows the empty member state and read-only incident view", () => {
    const { container } = render(
      <IncidentPanel
        activeWorkspace={null}
        canEditIncidents={false}
        canDeleteIncidents={false}
        canViewAudit={false}
        incidentFilter="open"
        onIncidentFilterChange={vi.fn()}
        showDeleted={true}
        onShowDeletedChange={vi.fn()}
        onCreateIncident={vi.fn()}
        incidentError="Something went wrong"
        incidentLoading={true}
        incidentRows={[]}
        selectedIncidentId=""
        onSelectIncident={vi.fn()}
        incidentCursor="cursor-1"
        onLoadMoreIncidents={vi.fn()}
        selectedIncident={null}
        onEditIncident={vi.fn()}
        onDeleteIncident={vi.fn()}
        onRestoreIncident={vi.fn()}
        auditRows={[]}
      />
    );

    expect(screen.getByText("Something went wrong")).toBeTruthy();
    expect(screen.getByText("Select a workspace")).toBeTruthy();
    expect(container.querySelector("p.muted-copy")?.textContent?.includes("Read-only")).toBe(true);
    expect(screen.getByText("Loading incidents...")).toBeTruthy();
    expect(screen.getByRole("button", { name: "New incident" }).disabled).toBe(true);
    expect(screen.queryByText("Audit log")).toBeNull();
  });

  it("shows restore actions for a deleted incident", () => {
    const deletedIncident = {
      ...incident,
      id: "incident-2",
      title: "Recovered item",
      deletedAt: "2026-07-10T11:00:00.000Z"
    };

    render(
      <IncidentPanel
        activeWorkspace={workspace}
        canEditIncidents={false}
        canDeleteIncidents={true}
        canViewAudit={true}
        incidentFilter=""
        onIncidentFilterChange={vi.fn()}
        showDeleted={false}
        onShowDeletedChange={vi.fn()}
        onCreateIncident={vi.fn()}
        incidentError=""
        incidentLoading={false}
        incidentRows={[deletedIncident]}
        selectedIncidentId={deletedIncident.id}
        onSelectIncident={vi.fn()}
        incidentCursor={null}
        onLoadMoreIncidents={vi.fn()}
        selectedIncident={deletedIncident}
        onEditIncident={vi.fn()}
        onDeleteIncident={vi.fn()}
        onRestoreIncident={vi.fn()}
        auditRows={[]}
      />
    );

    const incidentCard = screen.getByRole("button", { name: /Recovered item/ });
    expect(within(incidentCard).getByText("Deleted")).toBeTruthy();
    expect(screen.getByText("Restore")).toBeTruthy();
    expect(screen.getByText("No audit events yet.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
  });
});
