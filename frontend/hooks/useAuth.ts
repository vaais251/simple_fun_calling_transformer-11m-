"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { User } from "@/lib/types";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:8000";

const TOKEN_STORAGE_KEY = "finagent_access_token";

interface AuthContextValue {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (email: string, password: string) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function clearStoredToken(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(TOKEN_STORAGE_KEY);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const fetchMe = useCallback(async (authToken: string): Promise<User | null> => {
    try {
      const resp = await fetch(`${API_BASE_URL}/api/auth/me`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!resp.ok) {
        clearStoredToken();
        setToken(null);
        setUser(null);
        return null;
      }
      const data: User = await resp.json();
      setUser(data);
      setToken(authToken);
      return data;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    const saved = getStoredToken();
    if (!saved) {
      setLoading(false);
      return;
    }
    fetchMe(saved).finally(() => setLoading(false));
  }, [fetchMe]);

  const login = useCallback(async (email: string, password: string): Promise<User> => {
    const body = new URLSearchParams();
    body.append("username", email.trim());
    body.append("password", password);

    const resp = await fetch(`${API_BASE_URL}/api/auth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data.detail || "Invalid email or password");
    }

    window.localStorage.setItem(TOKEN_STORAGE_KEY, data.access_token);
    setToken(data.access_token);
    setUser(data.user);
    return data.user as User;
  }, []);

  const register = useCallback(async (email: string, password: string): Promise<void> => {
    const resp = await fetch(`${API_BASE_URL}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim(), password }),
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const firstErr = Array.isArray(data.errors) && data.errors[0]?.message;
      throw new Error(firstErr || data.detail || "Registration failed");
    }
  }, []);

  const logout = useCallback(() => {
    clearStoredToken();
    setToken(null);
    setUser(null);
    router.push("/login");
  }, [router]);

  const refreshUser = useCallback(async () => {
    const saved = getStoredToken();
    if (!saved) return;
    await fetchMe(saved);
  }, [fetchMe]);

  return React.createElement(
    AuthContext.Provider,
    { value: { user, token, loading, login, register, logout, refreshUser } },
    children
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an AuthProvider");
  }
  return ctx;
}

export function useRequireAuth(requireAdmin = false) {
  const auth = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (auth.loading) return;
    if (!auth.user) {
      router.replace("/login");
    } else if (requireAdmin && auth.user.role !== "admin") {
      router.replace("/dashboard");
    }
  }, [auth.loading, auth.user, requireAdmin, router]);

  return auth;
}
