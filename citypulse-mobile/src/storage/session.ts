import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import type { AuthSession } from "../api/client";

const SESSION_KEY = "citypulse_mobile_session";

function canUseLocalStorage(): boolean {
  return (
    Platform.OS === "web" &&
    typeof window !== "undefined" &&
    typeof window.localStorage !== "undefined"
  );
}

async function readKey(key: string): Promise<string | null> {
  if (canUseLocalStorage()) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

async function writeKey(key: string, value: string): Promise<void> {
  if (canUseLocalStorage()) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore storage quota errors on web.
    }
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function deleteKey(key: string): Promise<void> {
  if (canUseLocalStorage()) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore web storage errors.
    }
    return;
  }
  try {
    await SecureStore.deleteItemAsync(key);
  } catch {
    // Ignore secure store delete errors.
  }
}

export async function readStoredSession(): Promise<AuthSession | null> {
  const raw = await readKey(SESSION_KEY);
  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as AuthSession;
  } catch {
    await deleteKey(SESSION_KEY);
    return null;
  }
}

export async function writeStoredSession(session: AuthSession): Promise<void> {
  await writeKey(SESSION_KEY, JSON.stringify(session));
}

export async function clearStoredSession(): Promise<void> {
  await deleteKey(SESSION_KEY);
}
