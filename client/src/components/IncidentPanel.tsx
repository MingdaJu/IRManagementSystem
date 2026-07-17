import type { IncidentPanelProps } from "../types";
import { fieldLabel, formatDate } from "../utils";

function describeAuditMetadata(metadata: Record<string, unknown> | null | undefined): string {
  // Ignore empty or invalid metadata.
  if (!metadata || typeof metadata !== "object") {
    return "";
  }

  // Narrow the generic object shape into the audit formats.
  const typedMetadata = metadata as {
    changedFields?: Record<string, { from?: unknown; to?: unknown }>;
    title?: string;
    priorStatus?: string;
  };

  // For update events, show each changed field as "from -> to".
  if (typedMetadata.changedFields) {
    return Object.entries(typedMetadata.changedFields)
      .map(([field, change]) => {
        const fromValue = change?.from ?? "None";
        const toValue = change?.to ?? "None";
        return `${fieldLabel(field)}: ${fromValue} -> ${toValue}`;
      })
      .join("; ");
  }

  // For delete/restore events, use the dedicated title + status summary format.
  if (typedMetadata.title && typedMetadata.priorStatus) {
    return `Title: ${typedMetadata.title}; Prior status: ${fieldLabel(typedMetadata.priorStatus)}`;
  }

  // Fall back to a generic key/value summary for any other metadata shape.
  return Object.entries(typedMetadata)
    .map(([key, value]) => {
      if (value && typeof value === "object") {
        return `${fieldLabel(key)}: ${JSON.stringify(value)}`;
      }
      return `${fieldLabel(key)}: ${value}`;
    })
    .join("; ");
}

function formatAuditAction(action: string): string {
  const labels: Record<string, string> = {
    "incident.created": "Incident created",
    "incident.updated": "Incident updated",
    "incident.deleted": "Incident deleted",
    "incident.restored": "Incident restored",
    "member.added": "Member added",
    "member.role_changed": "Member role changed",
    "member.removed": "Member removed"
  };
  return labels[action] || fieldLabel(action);
}

function formatAuditActor(actorEmail?: string, actorId?: string): string {
  if (actorEmail) return actorEmail;
  if (actorId) return shortReference("User", actorId);
  return "Unknown actor";
}

function shortReference(prefix: string, value: string): string {
  return `${prefix} #${value.slice(0, 8).toUpperCase()}`;
}

function describeAuditTarget(entry: {
  action: string;
  entityType: string;
  metadata: Record<string, unknown> | null;
  entityId: string;
}): string {
  const metadata = entry.metadata || {};
  if (entry.entityType === "member") {
    const userLabel = typeof metadata.userName === "string" ? metadata.userName : typeof metadata.userEmail === "string" ? metadata.userEmail : shortReference("User", entry.entityId);
    if (entry.action === "member.added") {
      return `${userLabel} was added as ${fieldLabel(String(metadata.role || "member"))}`;
    }
    if (entry.action === "member.role_changed") {
      return `${userLabel} changed from ${fieldLabel(String(metadata.from || "unknown"))} to ${fieldLabel(String(metadata.to || "unknown"))}`;
    }
    if (entry.action === "member.removed") {
      return `${userLabel} was removed`;
    }
  }

  if (entry.entityType === "incident") {
    const title = typeof metadata.title === "string" ? metadata.title : shortReference("Incident", entry.entityId);
    if (entry.action === "incident.created") {
      const status = typeof metadata.status === "string" ? fieldLabel(metadata.status) : "Unknown";
      const severity = typeof metadata.severity === "string" ? fieldLabel(metadata.severity) : "Unknown";
      return `${title} was created as ${status} / ${severity}`;
    }
    if (entry.action === "incident.updated" && metadata.changedFields) {
      return `${title} was updated`;
    }
    if (entry.action === "incident.deleted") {
      return `${title} was deleted`;
    }
    if (entry.action === "incident.restored") {
      return `${title} was restored`;
    }
  }

  return describeAuditMetadata(entry.metadata);
}

export default function IncidentPanel({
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
}: IncidentPanelProps) {
  return (
    <section className="card main-panel">
      <div className="panel-header">
        <div>
          <p className="section-label">Incidents</p>
          <h2>{activeWorkspace?.name || "Select a workspace"}</h2>
          <p className="muted-copy">
            Role: {fieldLabel(activeWorkspace?.role || "unknown")} ·{" "}
            {canEditIncidents ? "Can edit incidents" : "Read-only"}
          </p>
        </div>

        <div className="row-actions">
          <select className="text-input compact" value={incidentFilter} onChange={(event) => onIncidentFilterChange(event.target.value)}>
            <option value="">All statuses</option>
            <option value="open">Open</option>
            <option value="investigating">Investigating</option>
            <option value="resolved">Resolved</option>
          </select>
          <label className="toggle">
            <input type="checkbox" checked={showDeleted} onChange={(event) => onShowDeletedChange(event.target.checked)} />
            <span>Show deleted</span>
          </label>
          <button className="primary-button" onClick={onCreateIncident} disabled={!canEditIncidents}>
            New incident
          </button>
        </div>
      </div>

      {incidentError ? <p className="error-text">{incidentError}</p> : null}

      <div className="incident-grid">
        <div className="incident-list card-inset">
          {incidentLoading && incidentRows.length === 0 ? (
            <div className="empty-card">Loading incidents...</div>
          ) : incidentRows.length === 0 ? (
            <div className="empty-card">No incidents match the current filter.</div>
          ) : (
            incidentRows.map((incident) => (
              <button
                key={incident.id}
                className={`incident-card ${incident.id === selectedIncidentId ? "active" : ""}`}
                onClick={() => onSelectIncident(incident.id)}
              >
                <div className="incident-card-top">
                  <strong>{incident.title}</strong>
                  {incident.deletedAt ? <span className="badge danger">Deleted</span> : null}
                </div>
                <p>{incident.description || "No description provided."}</p>
                <div className="tags">
                  <span className={`badge status-${incident.status}`}>{fieldLabel(incident.status)}</span>
                  <span className={`badge severity-${incident.severity}`}>{fieldLabel(incident.severity)}</span>
                  <span className="badge ghost">v{incident.version}</span>
                </div>
                <small>{formatDate(incident.updatedAt)}</small>
              </button>
            ))
          )}

          <div className="list-footer">
            <button className="ghost-button" disabled={!incidentCursor || incidentLoading} onClick={onLoadMoreIncidents}>
              {incidentLoading ? "Loading..." : incidentCursor ? "Load more" : "No more results"}
            </button>
          </div>
        </div>

        <div className="detail-column">
          <article className="card detail-card">
            {selectedIncident ? (
              <>
                <div className="panel-header compact">
                  <div>
                    <p className="section-label">Selected incident</p>
                    <h3>{selectedIncident.title}</h3>
                  </div>
                  <div className="row-actions">
                    {canEditIncidents ? (
                      <button
                        className="ghost-button compact"
                        onClick={() => onEditIncident(selectedIncident)}
                        disabled={Boolean(selectedIncident.deletedAt)}
                      >
                        Edit
                      </button>
                    ) : null}
                    {canDeleteIncidents && !selectedIncident.deletedAt ? (
                      <button className="ghost-button compact" onClick={() => onDeleteIncident(selectedIncident)}>
                        Delete
                      </button>
                    ) : null}
                    {canDeleteIncidents && selectedIncident.deletedAt ? (
                      <button className="ghost-button compact" onClick={() => onRestoreIncident(selectedIncident)}>
                        Restore
                      </button>
                    ) : null}
                  </div>
                </div>

                <p className="body-copy">{selectedIncident.description || "No description provided."}</p>
                <div className="detail-grid">
                  <div>
                    <span>Status</span>
                    <strong>{fieldLabel(selectedIncident.status)}</strong>
                  </div>
                  <div>
                    <span>Severity</span>
                    <strong>{fieldLabel(selectedIncident.severity)}</strong>
                  </div>
                  <div>
                    <span>Version</span>
                    <strong>{selectedIncident.version}</strong>
                  </div>
                </div>
                <div className="timeline">
                  <div>
                    <span>Created</span>
                    <strong>{formatDate(selectedIncident.createdAt)}</strong>
                  </div>
                  <div>
                    <span>Updated</span>
                    <strong>{formatDate(selectedIncident.updatedAt)}</strong>
                  </div>
                  <div>
                    <span>Created by</span>
                    <strong>
                      {selectedIncident.creatorEmail || shortReference("User", selectedIncident.createdBy)}
                    </strong>
                  </div>
                </div>
              </>
            ) : (
              <div className="empty-card">Select an incident to inspect its details.</div>
            )}
          </article>

          {canViewAudit ? (
            <article className="card audit-card">
              <div className="panel-header compact">
                <div>
                  <p className="section-label">Audit log</p>
                  <h3>Newest first</h3>
                </div>
                <span className="badge ghost">{auditRows.length} entries</span>
              </div>

              <div className="audit-list">
                {auditRows.length === 0 ? (
                  <div className="empty-card">No audit events yet.</div>
                ) : (
                  auditRows.map((entry) => (
                    <article key={entry.id} className="audit-row">
                      <div className="audit-row-head">
                        <strong>{formatAuditAction(entry.action)}</strong>
                        <span>{formatDate(entry.createdAt)}</span>
                      </div>
                      <p className="audit-actor">
                        By {formatAuditActor(entry.actorEmail, entry.actorId)}
                      </p>
                      <p className="audit-summary">
                        {describeAuditTarget(entry)}
                      </p>
                      {entry.metadata && entry.action === "incident.updated" ? (
                        <p className="audit-summary">{describeAuditMetadata(entry.metadata)}</p>
                      ) : null}
                    </article>
                  ))
                )}
              </div>
            </article>
          ) : null}
        </div>
      </div>
    </section>
  );
}
