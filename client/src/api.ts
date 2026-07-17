import type { ApiErrorPayload } from "./types";

// Default to the local backend unless Vite provides a different API base.
const API_BASE: string = import.meta.env.VITE_API_BASE || "http://localhost:4000/api";

// Read the current access token from localStorage.
export const getToken = (): string | null => localStorage.getItem("incident_token");

// Persist a token after login/register.
export const setToken = (token: string | null): void => {
  if (token) {
    localStorage.setItem("incident_token", token);
  }
};

// Remove the saved token on logout or auth failure.
export const clearToken = (): void => {
  localStorage.removeItem("incident_token");
};

type ApiFetchError = Error & {
  status?: number;
  data?: ApiErrorPayload;
};

// Wrapper around fetch that adds auth headers, JSON defaults, and typed errors.
export async function apiFetch<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  // Start from any caller-provided headers and add app defaults.
  const headers = new Headers(options.headers || {});
  headers.set("Accept", "application/json");

  // Send JSON content-type for normal request bodies, but leave FormData alone.
  if (options.body !== undefined && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  // Attach the bearer token when the user is signed in.
  const token = getToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  // Send the request to the configured API base.
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers
  });

  // No-content responses should return null so callers can handle them easily.
  if (response.status === 204) {
    return null as T;
  }

  // Parse the response body when one exists.
  const text = await response.text();
  const data = text ? JSON.parse(text) : {};

  // Convert non-2xx responses into rich errors with status and payload attached.
  if (!response.ok) {
    const error = new Error(data?.message || "Request failed") as ApiFetchError;
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data as T;
}
