import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { emptyDraft, fieldLabel, formatDate, newIdempotencyKey, safeRole } from "../utils";
import { useIncidentEditorController } from "../hooks/useIncidentEditorController";
import { useWorkspaceController } from "../hooks/useWorkspaceController";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("shared helpers", () => {
  it("covers the shared utility helpers", () => {
    vi.spyOn(globalThis.crypto, "randomUUID").mockReturnValue("uuid-1");

    expect(newIdempotencyKey()).toBe("uuid-1");
    expect(emptyDraft()).toEqual({
      idempotencyKey: "uuid-1",
      title: "",
      description: "",
      status: "open",
      severity: "medium",
      version: 1
    });
    expect(formatDate(null)).toBe("-");
    expect(formatDate("2026-07-10T12:00:00.000Z")).toContain("2026");
    expect(fieldLabel("createdAt")).toBe("CreatedAt");
    expect(safeRole("admin")).toBe("Admin");
    expect(safeRole("custom")).toBe("custom");
    expect(safeRole(undefined)).toBe("Unknown");
  });
});

describe("workspace controller", () => {
  const workspace = {
    id: "ws-1",
    name: "Alpha",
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
    version: 1,
    createdBy: "user-1",
    createdAt: "2026-07-10T10:00:00.000Z",
    updatedAt: "2026-07-10T10:10:00.000Z",
    deletedAt: null
  };

  it("loads workspace data and derives access flags", async () => {
    const requestJson = vi.fn(async (path) => {
      if (path === "/workspaces") {
        return { workspaces: [workspace] };
      }

      if (path === `/workspaces/${workspace.id}/incidents?status=&includeDeleted=0&limit=20`) {
        return { incidents: [incident], nextCursor: "cursor-2" };
      }

      if (path === `/workspaces/${workspace.id}/members`) {
        return { members: [member] };
      }

      if (path === `/workspaces/${workspace.id}/audit`) {
        return { audit: [] };
      }

      throw new Error(`Unexpected path: ${path}`);
    });

    const setNotice = vi.fn();
    const { result } = renderHook(() => useWorkspaceController({ requestJson, setNotice }));

    await act(async () => {
      await result.current.loadWorkspaces();
    });

    await waitFor(() => {
      expect(result.current.workspaces).toHaveLength(1);
      expect(result.current.activeWorkspaceId).toBe(workspace.id);
      expect(result.current.selectedIncidentId).toBe(incident.id);
    });

    expect(result.current.canManageMembers).toBe(true);
    expect(result.current.canEditIncidents).toBe(true);
    expect(result.current.canDeleteIncidents).toBe(true);
    expect(result.current.canViewAudit).toBe(true);
    expect(result.current.workspaceMembers).toHaveLength(1);
    expect(result.current.incidentRows).toHaveLength(1);
    expect(result.current.incidentCursor).toBe("cursor-2");
  });

  it("covers submit, pagination, and destructive workspace actions", async () => {
    const createdWorkspace = {
      id: "ws-created",
      name: "Created",
      role: "owner",
      createdBy: "user-1",
      createdAt: "2026-07-10T10:30:00.000Z",
      updatedAt: "2026-07-10T10:30:00.000Z"
    };
    let workspaceList = [workspace];
    const requestJson = vi.fn(async (path, options) => {
      if (options?.method === "POST" && path === "/workspaces") {
        workspaceList = [createdWorkspace, ...workspaceList];
        return { workspace: createdWorkspace };
      }

      if (path === "/workspaces") {
        return { workspaces: workspaceList };
      }

      if (path === `/workspaces/${workspace.id}/incidents?status=&includeDeleted=0&limit=20`) {
        return { incidents: [incident], nextCursor: "cursor-2" };
      }

      if (path === `/workspaces/${workspace.id}/incidents?status=&includeDeleted=0&limit=20&cursor=cursor-2`) {
        return { incidents: [], nextCursor: null };
      }

      if (path === `/workspaces/${workspace.id}/members`) {
        return { members: [member] };
      }

      if (path === `/workspaces/${workspace.id}/audit`) {
        return { audit: [] };
      }

      if (path === `/workspaces/${createdWorkspace.id}/incidents?status=&includeDeleted=0&limit=20`) {
        return { incidents: [], nextCursor: null };
      }

      if (path === `/workspaces/${createdWorkspace.id}/members`) {
        return { members: [] };
      }

      if (path === `/workspaces/${createdWorkspace.id}/audit`) {
        return { audit: [] };
      }
      return {};
    });

    const setNotice = vi.fn();
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    const { result } = renderHook(() => useWorkspaceController({ requestJson, setNotice }));

    await act(async () => {
      await result.current.loadWorkspaces();
    });

    await act(async () => {
      await result.current.submitWorkspace({ preventDefault: vi.fn() });
    });

    expect(result.current.activeWorkspaceId).toBe(createdWorkspace.id);
    await act(async () => {
      await result.current.submitMember({ preventDefault: vi.fn() });
    });

    await act(async () => {
      await result.current.changeMemberRole(member.userId, "admin");
      await result.current.removeMember(member.userId);
      await result.current.deleteIncident(incident);
      await result.current.restoreIncident({ ...incident, deletedAt: "2026-07-10T11:00:00.000Z" });
      await result.current.loadMoreIncidents();
    });

    expect(confirmSpy).toHaveBeenCalled();
    expect(result.current.workspaceForm.name).toBe("");
    expect(result.current.memberForm.email).toBe("");
    expect(result.current.memberForm.role).toBe("member");

    act(() => {
      result.current.resetWorkspaceState();
    });

    expect(result.current.workspaces).toHaveLength(0);
    expect(result.current.selectedIncidentId).toBe("");
  });
});

describe("incident editor controller", () => {
  const workspace = {
    id: "ws-2",
    name: "Beta",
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
    version: 1,
    createdBy: "user-1",
    createdAt: "2026-07-10T10:00:00.000Z",
    updatedAt: "2026-07-10T10:10:00.000Z",
    deletedAt: null
  };

  it("covers create, edit, submit, and conflict recovery", async () => {
    const setIncidentRows = vi.fn();
    const setSelectedIncidentId = vi.fn();
    const setNotice = vi.fn();
    const refreshCurrentWorkspace = vi.fn(async () => undefined);
    const requestJson = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce({
        status: 409,
        data: {
          currentVersion: 7,
          currentIncident: {
            ...incident,
            title: "Server copy",
            version: 7
          }
        }
      });

    const { result } = renderHook(() =>
      useIncidentEditorController({
        requestJson,
        activeWorkspaceId: workspace.id,
        selectedIncidentId: incident.id,
        refreshCurrentWorkspace,
        setIncidentRows,
        setSelectedIncidentId,
        setNotice
      })
    );

    act(() => {
      result.current.openCreateEditor();
    });

    expect(result.current.editor.open).toBe(true);
    expect(result.current.editor.mode).toBe("create");

    act(() => {
      result.current.openEditEditor(incident);
    });

    expect(result.current.editor.mode).toBe("edit");
    expect(result.current.editor.draft.title).toBe(incident.title);

    await act(async () => {
      await result.current.submitIncident({ preventDefault: vi.fn() });
    });

    expect(refreshCurrentWorkspace).toHaveBeenCalled();
    expect(setNotice).toHaveBeenCalledWith("Incident updated.");

    await act(async () => {
      await result.current.submitIncident({ preventDefault: vi.fn() });
    });

    expect(setIncidentRows).toHaveBeenCalled();
    expect(setSelectedIncidentId).toHaveBeenCalledWith(incident.id);
    expect(setNotice).toHaveBeenCalledWith("Resolved the conflict using the server response body.");
    expect(result.current.editor.error).toContain("Version conflict");

    act(() => {
      result.current.closeEditor();
    });

    expect(result.current.editor.open).toBe(false);
  });
});
