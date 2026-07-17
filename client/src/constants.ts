import type { IncidentSeverity, IncidentStatus, Role, SelectOption } from "./types";

export const statusOptions: SelectOption<IncidentStatus>[] = [
  { value: "open", label: "Open" },
  { value: "investigating", label: "Investigating" },
  { value: "resolved", label: "Resolved" }
];

export const severityOptions: SelectOption<IncidentSeverity>[] = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" }
];

export const roleLabels: Record<Role, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
  viewer: "Viewer"
};

export const roleOrder: Record<Role, number> = {
  viewer: 0,
  member: 1,
  admin: 2,
  owner: 3
};

