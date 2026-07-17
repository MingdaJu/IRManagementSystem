import { roleLabels } from "../constants";
import type { Role, WorkspaceSidebarProps } from "../types";
import { safeRole } from "../utils";

function shortReference(prefix: string, value: string): string {
  return `${prefix} #${value.slice(0, 8).toUpperCase()}`;
}

export default function WorkspaceSidebar({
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
}: WorkspaceSidebarProps) {
  return (
    <aside className="card sidebar-panel">
      <section>
        <p className="section-label">Workspaces</p>
        <form className="stack" onSubmit={onWorkspaceSubmit}>
          <input
            className="text-input"
            value={workspaceForm.name}
            onChange={(event) => onWorkspaceFormChange({ name: event.target.value })}
            placeholder="Create a workspace"
          />
          <button className="primary-button" disabled={workspaceLoading}>
            {workspaceLoading ? "Creating..." : "Create workspace"}
          </button>
        </form>

        {workspaceError ? <p className="error-text">{workspaceError}</p> : null}

        <div className="workspace-list">
          {workspaces.length === 0 ? (
            <div className="empty-card">Create your first workspace to begin.</div>
          ) : (
            workspaces.map((workspace) => (
              <button
                key={workspace.id}
                className={`workspace-item ${workspace.id === activeWorkspaceId ? "active" : ""}`}
                onClick={() => onSelectWorkspace(workspace.id)}
              >
                <span>
                  <strong>{workspace.name}</strong>
                  <small>{safeRole(workspace.role)}</small>
                </span>
              </button>
            ))
          )}
        </div>
      </section>

      {canManageMembers ? (
        <section>
          <p className="section-label">Members</p>
          <form className="stack" onSubmit={onMemberSubmit}>
            <input
              className="text-input"
              value={memberForm.email}
              onChange={(event) => onMemberFormChange((current) => ({ ...current, email: event.target.value }))}
              placeholder="Invite by email"
            />
            <select
              className="text-input"
              value={memberForm.role}
              onChange={(event) => onMemberFormChange((current) => ({ ...current, role: event.target.value as Role }))}
            >
              {Object.keys(roleLabels).map((role) => (
                <option key={role} value={role}>
                  {safeRole(role)}
                </option>
              ))}
            </select>
            <button className="primary-button" disabled={memberLoading}>
              {memberLoading ? "Adding..." : "Add member"}
            </button>
          </form>

          {memberError ? <p className="error-text">{memberError}</p> : null}

          <div className="member-list">
            {workspaceMembers.map((member) => (
              <article key={member.id} className="mini-card">
                <div className="mini-card-head">
                  <strong>{member.user?.email || member.user?.name || shortReference("User", member.userId)}</strong>
                  <span>{safeRole(member.role)}</span>
                </div>
                <div className="member-actions">
                  <select
                    className="text-input compact member-role-select"
                    value={member.role}
                    onChange={(event) => onChangeMemberRole(member.userId, event.target.value as Role)}
                  >
                    {Object.keys(roleLabels).map((role) => (
                      <option key={role} value={role}>
                        {safeRole(role)}
                      </option>
                    ))}
                  </select>
                  <button className="ghost-button compact member-remove" onClick={() => onRemoveMember(member.userId)}>
                    Remove
                  </button>
                </div>
              </article>
            ))}
            {workspaceMembers.length === 0 ? <div className="empty-card">No members loaded.</div> : null}
          </div>
        </section>
      ) : null}
    </aside>
  );
}
