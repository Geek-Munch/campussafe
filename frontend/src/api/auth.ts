import api from "./client";
import type { TokenPairResponse, UserProfile } from "../types/auth";

export async function loginWithCredentials(
  username: string,
  password: string
): Promise<UserProfile> {
  const tokenRes = await api.post<TokenPairResponse>("/auth/token/", {
    username,
    password,
  });

  localStorage.setItem("access_token", tokenRes.data.access);
  localStorage.setItem("refresh_token", tokenRes.data.refresh);

  const meRes = await api.get<UserProfile>("/accounts/me/");
  return meRes.data;
}

export async function fetchCurrentUser(): Promise<UserProfile | null> {
  const token = localStorage.getItem("access_token");
  if (!token) return null;

  try {
    const meRes = await api.get<UserProfile>("/accounts/me/");
    return meRes.data;
  } catch {
    localStorage.removeItem("access_token");
    localStorage.removeItem("refresh_token");
    return null;
  }
}

export function logoutUser(): void {
  localStorage.removeItem("access_token");
  localStorage.removeItem("refresh_token");
}