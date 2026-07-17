import { useState, type SyntheticEvent } from "react";
import { emptyDraft, newIdempotencyKey } from "../utils";
import type { Incident, IncidentEditorControllerOptions, IncidentEditorControllerResult, IncidentEditorState, RequestError } from "../types";

export function useIncidentEditorController({
  requestJson,
  activeWorkspaceId,
  selectedIncidentId,
  refreshCurrentWorkspace,
  setIncidentRows,
  setSelectedIncidentId,
  setNotice
}: IncidentEditorControllerOptions): IncidentEditorControllerResult {
  const [editor, setEditor] = useState<IncidentEditorState>({
    open: false,
    mode: "create",
    saving: false,
    error: "",
    conflict: null,
    draft: emptyDraft()
  });

  // Start with a clean draft when creating a new incident.
  function openCreateEditor(): void {
    setEditor({
      open: true,
      mode: "create",
      saving: false,
      error: "",
      conflict: null,
      draft: emptyDraft()
    });
  }

  // Populate the form with the selected incident when editing.
  function openEditEditor(incident: Incident): void {
    setEditor({
      open: true,
      mode: "edit",
      saving: false,
      error: "",
      conflict: null,
      draft: {
        idempotencyKey: incident.idempotencyKey || newIdempotencyKey(),
        title: incident.title || "",
        description: incident.description || "",
        status: incident.status || "open",
        severity: incident.severity || "medium",
        version: incident.version || 1
      }
    });
  }

  // Closing the modal resets all editor state.
  function closeEditor(): void {
    setEditor({
      open: false,
      mode: "create",
      saving: false,
      error: "",
      conflict: null,
      draft: emptyDraft()
    });
  }

  async function submitIncident(event: SyntheticEvent): Promise<void> {
    event.preventDefault();
    if (!activeWorkspaceId) return;

    // Mark the editor as saving and clear old errors/conflict state first.
    setEditor((current) => ({ ...current, saving: true, error: "", conflict: null }));

    try {
      // Build the request body once, then reuse it for create or update.
      const payload = {
        title: editor.draft.title,
        description: editor.draft.description,
        status: editor.draft.status,
        severity: editor.draft.severity
      };

      // Create and edit share the same form, but they call different endpoints.
      const path =
        editor.mode === "create"
          ? `/workspaces/${activeWorkspaceId}/incidents`
          : `/workspaces/${activeWorkspaceId}/incidents/${selectedIncidentId}`;
      const options =
        editor.mode === "create"
          ? {
              method: "POST",
              headers: { "Idempotency-Key": editor.draft.idempotencyKey },
              body: JSON.stringify(payload)
            }
          : {
              method: "PATCH",
              body: JSON.stringify({ ...payload, version: editor.draft.version })
            };

      // Send the request, then refresh the list so the UI stays in sync.
      await requestJson(path, options);
      closeEditor();
      await refreshCurrentWorkspace();
      setNotice(editor.mode === "create" ? "Incident created." : "Incident updated.");
    } catch (error) {
      const requestError = error as RequestError;
      const conflictData = requestError.data;
      // 409 UX: use the response body to refresh the form and show the latest server copy.
      if (requestError.status === 409 && conflictData?.currentIncident) {
        const refreshed = conflictData.currentIncident;
        setIncidentRows((current) => current.map((incident) => (incident.id === refreshed.id ? refreshed : incident)));
        setEditor((current) => ({
          ...current,
          saving: false,
          error: "Version conflict. The form has been refreshed with the server copy.",
          conflict: conflictData,
          draft: {
            idempotencyKey: current.draft.idempotencyKey,
            title: conflictData.currentIncident?.title || "",
            description: conflictData.currentIncident?.description || "",
            status: conflictData.currentIncident?.status || "open",
            severity: conflictData.currentIncident?.severity || "medium",
            version: conflictData.currentVersion || conflictData.currentIncident?.version || 1
          }
        }));
        setSelectedIncidentId(refreshed.id);
        setNotice("Resolved the conflict using the server response body.");
        return;
      }

      // Any other error just stays in the editor state for the user to see.
      setEditor((current) => ({ ...current, saving: false, error: requestError.message || "Something went wrong" }));
    }
  }

  return {
    editor,
    setEditor,
    openCreateEditor,
    openEditEditor,
    closeEditor,
    submitIncident
  };
}
