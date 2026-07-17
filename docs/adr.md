# ADR: Hide workspace existence from non-members with `404`

## Status

Accepted

## Context

This project is a multi-tenant incident tracker, so every workspace-scoped route has to protect tenant isolation without making the API confusing for legitimate users.

The tricky part is deciding what to return when a caller is authenticated but does not belong to the workspace. That response code becomes part of the security model, not just a UI detail.

## Decision

I chose to use **`404 Not Found`** for non-members on workspace-scoped routes.

I still use **`403 Forbidden`** when the caller is already a member, but their role is too low for the action they are trying to perform.

So the rule is:

- non-member -> `404`
- member, but role too low -> `403`

## Why

This gives me a clean split between two different situations. For outsiders, `404` hides whether a workspace or incident exists at all, which reduces IDOR-style probing and avoids leaking tenant structure. For legitimate members, `403` still gives a clear signal that the resource is known, but the requested action is not allowed.

This is not a mixed-status-code pattern in the sense warned about by the requirements. `404` and `403` answer two different questions consistently across the API: whether the caller can see the resource at all, and whether the caller can perform a specific action on a resource they can already see.

## Rejected alternatives

### `403` for all unauthorized requests

Rejected because it reveals that the workspace exists. Once an attacker gets `403`, they learn that the resource is real; they just do not have access. That is a small leak, but in a multi-tenant app it is still unnecessary information. Since the requirements explicitly call out existence hiding, I preferred the stricter option.

### `404` for every failure

Rejected because it makes real permission problems harder to explain to valid members. If a member can see the workspace but cannot delete an incident, always returning `404` makes the app feel broken or misleading. 

### Mixed behavior across routes

Rejected because the API would feel inconsistent and be easier to implement incorrectly. If some routes hide existence with `404` while others leak it with `403`, then the security story becomes hard to explain and easy to get wrong in future changes. I wanted one simple rule that applies everywhere a workspace boundary exists.

## Consequences

- Route handlers and data-layer queries must both enforce `workspaceId` scoping.
- The client must treat `404` as a possible authorization outcome for workspace-scoped data.
- Role checks inside an accessible workspace can still return `403`.
