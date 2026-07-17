process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret";
process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "1h";
process.env.SQLITE_PATH = process.env.SQLITE_PATH || "./data/workspace-incident.test.sqlite";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createApp } = require("../src/app");
const { resetDatabase } = require("../src/lib/database");

let server;
let baseUrl;

test.before(async () => {
  const app = createApp();
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}/api`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test.beforeEach(() => {
  resetDatabase();
});

async function request(path, { method = "GET", token, body, headers = {} } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers
    },
    body: body ? JSON.stringify(body) : undefined
  });

  if (response.status === 204) {
    return { status: response.status, data: null };
  }

  const text = await response.text();
  const data = text ? JSON.parse(text) : {};
  return { status: response.status, data };
}

async function register(name, email, password = "Password123!") {
  const result = await request("/auth/register", {
    method: "POST",
    body: { name, email, password }
  });
  return result.data;
}

async function login(email, password = "Password123!") {
  const result = await request("/auth/login", {
    method: "POST",
    body: { email, password }
  });
  return result.data;
}

async function createWorkspace(token, name) {
  const result = await request("/workspaces", {
    method: "POST",
    token,
    body: { name }
  });
  return result.data.workspace;
}

async function addMember(token, workspaceId, body) {
  return request(`/workspaces/${workspaceId}/members`, {
    method: "POST",
    token,
    body
  });
}

async function patchIncident(token, workspaceId, incidentId, body) {
  return request(`/workspaces/${workspaceId}/incidents/${incidentId}`, {
    method: "PATCH",
    token,
    body
  });
}

async function createIncident(token, workspaceId, body, key = "key-1") {
  return request(`/workspaces/${workspaceId}/incidents`, {
    method: "POST",
    token,
    body,
    headers: { "Idempotency-Key": key }
  });
}

async function deleteIncident(token, workspaceId, incidentId) {
  return request(`/workspaces/${workspaceId}/incidents/${incidentId}`, {
    method: "DELETE",
    token
  });
}

async function changeMemberRole(token, workspaceId, userId, role) {
  return request(`/workspaces/${workspaceId}/members/${userId}`, {
    method: "PATCH",
    token,
    body: { role }
  });
}

async function restoreIncident(token, workspaceId, incidentId) {
  return request(`/workspaces/${workspaceId}/incidents/${incidentId}/restore`, {
    method: "POST",
    token
  });
}

// Access control: users outside the workspace should not be able to see incidents.
test("non-member cannot read workspace incidents", async () => {
  const owner = await register("Owner", "owner@example.com");
  const outsider = await register("Outsider", "outsider@example.com");
  const workspace = await createWorkspace(owner.token, "Alpha");

  const result = await request(`/workspaces/${workspace.id}/incidents`, {
    token: outsider.token
  });

  assert.equal(result.status, 404);
});

// Role gate: a viewer is inside the workspace but still cannot create incidents.
test("viewer cannot create incident", async () => {
  const owner = await register("Owner", "viewer-owner@example.com");
  const viewer = await register("Viewer", "viewer@example.com");
  const workspace = await createWorkspace(owner.token, "Beta");

  const invite = await addMember(owner.token, workspace.id, { email: viewer.user.email, role: "viewer" });
  assert.equal(invite.status, 201);

  const result = await createIncident(viewer.token, workspace.id, {
    title: "Disk full",
    description: "Storage alert"
  });

  assert.equal(result.status, 403);
});

// Idempotency: retrying the same create request with the same body should reuse one incident.
test("idempotency same key and same body returns a single incident", async () => {
  const owner = await register("Owner", "idem@example.com");
  const workspace = await createWorkspace(owner.token, "Gamma");

  const first = await createIncident(owner.token, workspace.id, {
    title: "API timeout",
    description: "Gateway spikes"
  }, "idem-1");
  const second = await createIncident(owner.token, workspace.id, {
    title: "API timeout",
    description: "Gateway spikes"
  }, "idem-1");

  assert.equal(first.status, 201);
  assert.equal(second.status, 200);
  assert.equal(first.data.incident.id, second.data.incident.id);

  const list = await request(`/workspaces/${workspace.id}/incidents`, { token: owner.token });
  assert.equal(list.data.incidents.length, 1);
});

// Idempotency conflict: the same key must not be reused with a different payload.
test("idempotency same key and different body returns 422", async () => {
  const owner = await register("Owner", "idem-conflict@example.com");
  const workspace = await createWorkspace(owner.token, "Delta");

  const first = await createIncident(owner.token, workspace.id, {
    title: "Payment outage"
  }, "idem-2");
  const second = await createIncident(owner.token, workspace.id, {
    title: "Payment outage changed"
  }, "idem-2");

  assert.equal(first.status, 201);
  assert.equal(second.status, 422);
});

// Optimistic locking: a stale version should be rejected with the latest server state.
test("stale version returns 409 with current incident payload", async () => {
  const owner = await register("Owner", "lock@example.com");
  const workspace = await createWorkspace(owner.token, "Epsilon");
  const created = await createIncident(owner.token, workspace.id, { title: "Cache outage" }, "idem-3");

  const updated = await patchIncident(owner.token, workspace.id, created.data.incident.id, {
    version: 1,
    description: "Investigating edge cache"
  });
  assert.equal(updated.status, 200);

  const stale = await patchIncident(owner.token, workspace.id, created.data.incident.id, {
    version: 1,
    description: "Old copy"
  });

  assert.equal(stale.status, 409);
  assert.equal(stale.data.currentVersion, 2);
  assert.equal(stale.data.currentIncident.description, "Investigating edge cache");
});

// Domain rule: resolved incidents cannot change severity anymore.
test("resolved incident rejects severity changes", async () => {
  const owner = await register("Owner", "resolved@example.com");
  const workspace = await createWorkspace(owner.token, "Zeta");
  const created = await createIncident(owner.token, workspace.id, {
    title: "Datacenter incident",
    status: "resolved",
    severity: "medium"
  }, "idem-4");

  const result = await patchIncident(owner.token, workspace.id, created.data.incident.id, {
    version: 1,
    severity: "high"
  });

  assert.equal(result.status, 422);
});

// Safety rule: the workspace must always keep at least one owner.
test("cannot remove the last owner", async () => {
  const owner = await register("Owner", "last-owner@example.com");
  const workspace = await createWorkspace(owner.token, "Eta");

  const result = await request(`/workspaces/${workspace.id}/members/${owner.user.id}`, {
    method: "DELETE",
    token: owner.token
  });

  assert.equal(result.status, 409);
});

// Role change: updating a member role should write a member.role_changed audit row.
test("changing a member role creates an audit entry", async () => {
  const owner = await register("Owner", "role-owner@example.com");
  const member = await register("Member", "role-member@example.com");
  const workspace = await createWorkspace(owner.token, "Eta-Role");

  const invite = await addMember(owner.token, workspace.id, { email: member.user.email, role: "member" });
  assert.equal(invite.status, 201);

  const updated = await changeMemberRole(owner.token, workspace.id, member.user.id, "admin");
  assert.equal(updated.status, 200);
  assert.equal(updated.data.member.role, "admin");

  const audit = await request(`/workspaces/${workspace.id}/audit`, { token: owner.token });
  const roleChange = audit.data.audit.find((entry) => entry.action === "member.role_changed");
  assert.ok(roleChange);
  assert.equal(roleChange.metadata.to, "admin");
});

// Uniqueness rule: active incidents must have unique titles inside a workspace.
test("duplicate active title returns 409", async () => {
  const owner = await register("Owner", "title@example.com");
  const workspace = await createWorkspace(owner.token, "Theta");

  const first = await createIncident(owner.token, workspace.id, { title: "Duplicate title" }, "idem-5");
  const second = await createIncident(owner.token, workspace.id, { title: "Duplicate title" }, "idem-6");

  assert.equal(first.status, 201);
  assert.equal(second.status, 409);
});

// Audit trail: new entries can be appended, but existing entries must never change.
test("audit log is append-only", async () => {
  const owner = await register("Owner", "audit@example.com");
  const workspace = await createWorkspace(owner.token, "Iota");
  const incident = await createIncident(owner.token, workspace.id, { title: "Audit trail" }, "idem-7");

  const firstAudit = await request(`/workspaces/${workspace.id}/audit`, { token: owner.token });
  const snapshot = firstAudit.data.audit.map((entry) => ({ id: entry.id, action: entry.action }));

  await patchIncident(owner.token, workspace.id, incident.data.incident.id, {
    version: 1,
    description: "Changed once"
  });

  const secondAudit = await request(`/workspaces/${workspace.id}/audit`, { token: owner.token });
  assert.ok(secondAudit.data.audit.length > firstAudit.data.audit.length);
  assert.deepEqual(
    secondAudit.data.audit.slice(-snapshot.length).map((entry) => ({ id: entry.id, action: entry.action })),
    snapshot
  );
});

// Tenant isolation: an incident from one workspace must not be readable from another.
test("cross-workspace incident access is blocked", async () => {
  const owner = await register("Owner", "cross@example.com");
  const workspaceA = await createWorkspace(owner.token, "Kappa");
  const workspaceB = await createWorkspace(owner.token, "Lambda");
  const incident = await createIncident(owner.token, workspaceA.id, { title: "Scoped item" }, "idem-8");

  const result = await request(`/workspaces/${workspaceB.id}/incidents/${incident.data.incident.id}`, {
    token: owner.token
  });

  assert.equal(result.status, 404);
});

// Restore conflict: restoring a deleted incident must fail if the title is already taken.
test("restore is blocked when an active incident already uses the title", async () => {
  const owner = await register("Owner", "restore-conflict@example.com");
  const workspace = await createWorkspace(owner.token, "Mu");
  const first = await createIncident(owner.token, workspace.id, { title: "Alpha" }, "idem-9");
  const second = await createIncident(owner.token, workspace.id, { title: "Beta" }, "idem-10");

  await deleteIncident(owner.token, workspace.id, second.data.incident.id);
  const relabel = await patchIncident(owner.token, workspace.id, first.data.incident.id, {
    version: 1,
    title: "Beta"
  });
  assert.equal(relabel.status, 200);

  const restore = await restoreIncident(owner.token, workspace.id, second.data.incident.id);
  assert.equal(restore.status, 409);
});

// Soft delete: deleted incidents should be hidden from the default incident feed.
test("soft-deleted incidents stay out of the default cursor feed", async () => {
  const owner = await register("Owner", "cursor@example.com");
  const workspace = await createWorkspace(owner.token, "Nu");
  const first = await createIncident(owner.token, workspace.id, { title: "Oldest" }, "idem-11");
  const middle = await createIncident(owner.token, workspace.id, { title: "Middle" }, "idem-12");
  const newest = await createIncident(owner.token, workspace.id, { title: "Newest" }, "idem-13");

  await deleteIncident(owner.token, workspace.id, middle.data.incident.id);

  const page1 = await request(`/workspaces/${workspace.id}/incidents?limit=1`, {
    token: owner.token
  });
  assert.equal(page1.status, 200);
  assert.equal(page1.data.incidents.length, 1);

  const page2 = await request(
    `/workspaces/${workspace.id}/incidents?limit=1&cursor=${page1.data.nextCursor}`,
    {
      token: owner.token
    }
  );

  assert.equal(page2.status, 200);
  assert.equal(page2.data.incidents.length, 1);
  assert.notEqual(page2.data.incidents[0].id, middle.data.incident.id);
  assert.equal(page2.data.incidents.find((item) => item.id === middle.data.incident.id), undefined);
});

// Idempotent delete: deleting the same soft-deleted incident again should not create a new audit row.
test("repeat delete returns 204 without duplicating audit rows", async () => {
  const owner = await register("Owner", "repeat-delete@example.com");
  const workspace = await createWorkspace(owner.token, "Nu-Repeat");
  const incident = await createIncident(owner.token, workspace.id, { title: "Delete me" }, "idem-17");

  const firstDelete = await deleteIncident(owner.token, workspace.id, incident.data.incident.id);
  assert.equal(firstDelete.status, 204);

  const auditBefore = await request(`/workspaces/${workspace.id}/audit`, { token: owner.token });
  const deleteEventsBefore = auditBefore.data.audit.filter((entry) => entry.action === "incident.deleted").length;

  const secondDelete = await deleteIncident(owner.token, workspace.id, incident.data.incident.id);
  assert.equal(secondDelete.status, 204);

  const auditAfter = await request(`/workspaces/${workspace.id}/audit`, { token: owner.token });
  const deleteEventsAfter = auditAfter.data.audit.filter((entry) => entry.action === "incident.deleted").length;

  assert.equal(deleteEventsAfter, deleteEventsBefore);
});

// Permission check: a normal member cannot restore soft-deleted incidents.
test("member cannot restore", async () => {
  const owner = await register("Owner", "restore-member-owner@example.com");
  const member = await register("Member", "restore-member@example.com");
  const workspace = await createWorkspace(owner.token, "Xi");

  await addMember(owner.token, workspace.id, { email: member.user.email, role: "member" });
  const incident = await createIncident(owner.token, workspace.id, { title: "Hidden restore" }, "idem-14");
  await deleteIncident(owner.token, workspace.id, incident.data.incident.id);

  const result = await restoreIncident(member.token, workspace.id, incident.data.incident.id);
  assert.equal(result.status, 403);
});

// Reuse rule: after soft delete, the same idempotency key can be used for a fresh incident.
test("same idempotency key can create a new incident after soft delete", async () => {
  const owner = await register("Owner", "reuse@example.com");
  const workspace = await createWorkspace(owner.token, "Omicron");

  const first = await createIncident(owner.token, workspace.id, { title: "Recreate me" }, "idem-15");
  await deleteIncident(owner.token, workspace.id, first.data.incident.id);
  const second = await createIncident(owner.token, workspace.id, { title: "Recreate me" }, "idem-15");

  assert.equal(second.status, 201);
  assert.notEqual(first.data.incident.id, second.data.incident.id);
});

// Pagination validation: invalid cursor tokens should be rejected.
test("malformed cursor returns 400", async () => {
  const owner = await register("Owner", "cursor-bad@example.com");
  const workspace = await createWorkspace(owner.token, "Pi");
  await createIncident(owner.token, workspace.id, { title: "One" }, "idem-16");

  const result = await request(`/workspaces/${workspace.id}/incidents?cursor=not-a-cursor`, {
    token: owner.token
  });

  assert.equal(result.status, 400);
});
