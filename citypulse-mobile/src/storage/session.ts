import * as SecureStore from "expo-secure-store";
import type { AuthSession } from "../api/client";

const SESSION_KEY = "citypulse_mobile_session";
const REPORT_DRAFT_KEY = "citypulse_mobile_report_draft";

export async function readStoredSession(): Promise<AuthSession | null> {
  const raw = await SecureStore.getItemAsync(SESSION_KEY);
  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as AuthSession;
  } catch {
    await SecureStore.deleteItemAsync(SESSION_KEY);
    return null;
  }
}

export function writeStoredSession(session: AuthSession): Promise<void> {
  return SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session));
}

export function clearStoredSession(): Promise<void> {
  return SecureStore.deleteItemAsync(SESSION_KEY);
}

export async function readReportDraft<T>(): Promise<T | null> {
  const raw = await SecureStore.getItemAsync(REPORT_DRAFT_KEY);
  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as T;
  } catch {
    await SecureStore.deleteItemAsync(REPORT_DRAFT_KEY);
    return null;
  }
}

export function writeReportDraft<T>(draft: T): Promise<void> {
  return SecureStore.setItemAsync(REPORT_DRAFT_KEY, JSON.stringify(draft));
}

export function clearReportDraft(): Promise<void> {
  return SecureStore.deleteItemAsync(REPORT_DRAFT_KEY);
}
