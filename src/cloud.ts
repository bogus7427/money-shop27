import type { AppData } from "./types";

interface ApiResponse {
  account: { username: string; displayName: string };
  data: AppData;
  revision: number;
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: "same-origin",
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });

  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new ApiError("서버 응답을 읽을 수 없습니다. 백엔드 실행 상태를 확인해 주세요.", response.status);
  }

  if (!response.ok) {
    const message = typeof result === "object" && result !== null && "error" in result && typeof result.error === "string"
      ? result.error
      : "요청을 처리하지 못했습니다.";
    throw new ApiError(message, response.status);
  }

  return result as T;
}

export function getCurrentSession(): Promise<ApiResponse> {
  return request<ApiResponse>("/api/auth/me");
}

export function loginAccount(username: string, password: string): Promise<ApiResponse> {
  return request<ApiResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
}

export function registerAccount(username: string, displayName: string, password: string): Promise<ApiResponse> {
  return request<ApiResponse>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({ username, displayName, password }),
  });
}

export function logoutAccount(): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>("/api/auth/logout", { method: "POST" });
}

export function saveAccountData(data: AppData, revision: number): Promise<{ revision: number }> {
  return request<{ revision: number }>("/api/data", {
    method: "PUT",
    body: JSON.stringify({ data, revision }),
  });
}

export function loadAccountData(): Promise<{ data: AppData; revision: number }> {
  return request<{ data: AppData; revision: number }>("/api/data");
}
