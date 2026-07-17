import { roleLabels } from "./constants";
import type { IncidentDraft, Role } from "./types";

export function newIdempotencyKey(): string {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function emptyDraft(): IncidentDraft {
  return {
    idempotencyKey: newIdempotencyKey(),
    title: "",
    description: "",
    status: "open",
    severity: "medium",
    version: 1
  };
}

export function formatDate(value: string | number | Date | null | undefined): string {
  if (!value) return "-";
  return new Date(value).toLocaleString();
}

export function fieldLabel(field: string): string {
  return field.charAt(0).toUpperCase() + field.slice(1);
}

export function safeRole(role: Role | string | null | undefined): string {
  if (role && role in roleLabels) {
    return roleLabels[role as Role];
  }
  return role || "Unknown";
}
