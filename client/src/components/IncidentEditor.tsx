import type { IncidentEditorProps, IncidentSeverity, IncidentStatus } from "../types";

export default function IncidentEditor({
  editor,
  canEditIncidents,
  onClose,
  onChange,
  onSubmit,
  statusOptions,
  severityOptions
}: IncidentEditorProps) {
  return (
    <div className="modal-backdrop">
      <section className="modal card">
        <div className="panel-header compact">
          <div>
            <p className="section-label">{editor.mode === "create" ? "Create incident" : "Edit incident"}</p>
            <h3>{editor.mode === "create" ? "New workspace incident" : "Update incident"}</h3>
          </div>
          <button type="button" className="ghost-button compact" onClick={onClose}>
            Close
          </button>
        </div>

        {editor.error ? <p className="error-text">{editor.error}</p> : null}
        {editor.conflict ? (
          <p className="notice">
            Conflict detected. Server version {editor.conflict.currentVersion} is now loaded into
            the form.
          </p>
        ) : null}

        <form className="stack" onSubmit={onSubmit}>
          <input
            className="text-input"
            value={editor.draft.title}
            onChange={(event) => onChange({ title: event.target.value })}
            placeholder="Incident title"
            disabled={!canEditIncidents}
          />
          <textarea
            className="text-input textarea"
            value={editor.draft.description}
            onChange={(event) => onChange({ description: event.target.value })}
            placeholder="What happened?"
            disabled={!canEditIncidents}
          />
          <div className="form-grid">
            <label>
              <span>Status</span>
              <select
                className="text-input"
                value={editor.draft.status}
                onChange={(event) => onChange({ status: event.target.value as IncidentStatus })}
                disabled={!canEditIncidents}
              >
                {statusOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Severity</span>
              <select
                className="text-input"
                value={editor.draft.severity}
                onChange={(event) => onChange({ severity: event.target.value as IncidentSeverity })}
                disabled={!canEditIncidents}
              >
                {severityOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="row-actions">
            <button type="button" className="ghost-button" onClick={onClose}>
              Cancel
            </button>
            <button className="primary-button" disabled={editor.saving || !canEditIncidents}>
              {editor.saving ? "Saving..." : "Save incident"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
