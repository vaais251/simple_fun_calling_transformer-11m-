"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { API_BASE_URL, clearStoredToken, getStoredToken } from "@/hooks/useAuth";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function useApi() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const request = useCallback(
    async <T,>(path: string, options: RequestInit = {}): Promise<T> => {
      setLoading(true);
      setError(null);
      try {
        const token = getStoredToken();
        const headers = new Headers(options.headers || {});
        if (token && !headers.has("Authorization")) {
          headers.set("Authorization", `Bearer ${token}`);
        }
        if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
          headers.set("Content-Type", "application/json");
        }

        const resp = await fetch(`${API_BASE_URL}${path}`, {
          ...options,
          headers,
        });

        if (resp.status === 401) {
          clearStoredToken();
          router.replace("/login");
          throw new ApiError("Session expired. Please sign in again.", 401);
        }

        const text = await resp.text();
        const data = text ? JSON.parse(text) : {};

        if (!resp.ok) {
          const msg =
            (Array.isArray(data?.errors) && data.errors[0]?.message) ||
            data?.detail ||
            `Request failed (${resp.status})`;
          throw new ApiError(msg, resp.status);
        }

        return data as T;
      } catch (err) {
        const message = err instanceof Error ? err.message : "Network request failed";
        setError(message);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [router]
  );

  return { request, loading, error, setError };
}
