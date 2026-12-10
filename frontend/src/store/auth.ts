"use client";

import { create } from "zustand";
import { api, ApiError, type User } from "@/lib/api";

type Status = "unknown" | "authenticated" | "anonymous";

interface AuthState {
  user: User | null;
  status: Status;
  load: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  loginWithGoogle: (credential: string) => Promise<void>;
  logout: () => Promise<void>;
}

// The session lives in an httpOnly cookie set by the API; the store only mirrors who is logged in.
export const useAuth = create<AuthState>((set, get) => ({
  user: null,
  status: "unknown",
  load: async () => {
    if (get().status !== "unknown") return;
    try {
      set({ user: await api<User>("/api/auth/me"), status: "authenticated" });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) set({ user: null, status: "anonymous" });
      else set({ user: null, status: "anonymous" });
    }
  },
  login: async (email, password) => {
    const { user } = await api<{ user: User }>("/api/auth/login", { method: "POST", json: { email, password } });
    set({ user, status: "authenticated" });
  },
  register: async (name, email, password) => {
    const { user } = await api<{ user: User }>("/api/auth/register", { method: "POST", json: { name, email, password } });
    set({ user, status: "authenticated" });
  },
  loginWithGoogle: async (credential) => {
    const { user } = await api<{ user: User }>("/api/auth/google", { method: "POST", json: { credential } });
    set({ user, status: "authenticated" });
  },
  logout: async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    set({ user: null, status: "anonymous" });
  },
}));
