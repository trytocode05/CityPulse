import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system";
import { Platform } from "react-native";
import {
  ApiError,
  createIncident,
  isOfflineOrNetworkError,
  type CreateIncidentInput,
  type Incident,
} from "../api/client";

const REPORT_DRAFT_KEY = "citypulse_mobile_report_draft_v2";
const PENDING_REPORTS_KEY = "citypulse_mobile_pending_reports_v1";
const OFFLINE_PHOTOS_SUBDIR = "citypulse-offline-photos/";

export type PendingReport = {
  id: string;
  createdAt: string;
  attempts: number;
  lastError: string | null;
  payload: CreateIncidentInput;
};

export type SyncPendingResult = {
  syncedCount: number;
  failedCount: number;
  remainingCount: number;
  authExpired: boolean;
  syncedIncidents: Incident[];
  message: string;
};

function canUseWebLocalStorage(): boolean {
  return (
    Platform.OS === "web" &&
    typeof window !== "undefined" &&
    typeof window.localStorage !== "undefined"
  );
}

function getOfflinePhotosDir(): string | null {
  if (Platform.OS === "web" || !FileSystem.documentDirectory) {
    return null;
  }
  const base = FileSystem.documentDirectory.endsWith("/")
    ? FileSystem.documentDirectory
    : `${FileSystem.documentDirectory}/`;
  return `${base}${OFFLINE_PHOTOS_SUBDIR}`;
}

async function persistDurablePhoto(
  image: NonNullable<CreateIncidentInput["image"]>,
  reportId: string,
): Promise<NonNullable<CreateIncidentInput["image"]>> {
  const dir = getOfflinePhotosDir();
  if (!dir || !image.uri || image.uri.startsWith(dir)) {
    return image;
  }

  try {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    const sanitizedName = (image.name || "photo.jpg").replace(/[^a-zA-Z0-9._-]/g, "_");
    const destinationUri = `${dir}${reportId}-${sanitizedName}`;
    await FileSystem.copyAsync({
      from: image.uri,
      to: destinationUri,
    });
    return {
      ...image,
      uri: destinationUri,
    };
  } catch {
    // Fallback to original URI if filesystem copy is unavailable on this runtime.
    return image;
  }
}

async function cleanupDurablePhoto(uri: string | null | undefined): Promise<void> {
  const dir = getOfflinePhotosDir();
  if (!dir || !uri || !uri.startsWith(dir)) {
    return;
  }

  try {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  } catch {
    // Ignore cleanup failures.
  }
}

async function readStorage(key: string): Promise<string | null> {
  if (canUseWebLocalStorage()) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  try {
    return await AsyncStorage.getItem(key);
  } catch {
    return null;
  }
}

async function writeStorage(key: string, value: string): Promise<void> {
  if (canUseWebLocalStorage()) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore web storage errors.
    }
    return;
  }
  await AsyncStorage.setItem(key, value);
}

async function deleteStorage(key: string): Promise<void> {
  if (canUseWebLocalStorage()) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore web storage errors.
    }
    return;
  }
  try {
    await AsyncStorage.removeItem(key);
  } catch {
    // Ignore storage removal errors.
  }
}

export async function loadDraft<T>(): Promise<T | null> {
  const raw = await readStorage(REPORT_DRAFT_KEY);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    await deleteStorage(REPORT_DRAFT_KEY);
    return null;
  }
}

export async function saveDraft<T>(draft: T): Promise<void> {
  await writeStorage(REPORT_DRAFT_KEY, JSON.stringify(draft));
}

export async function clearDraft(): Promise<void> {
  await deleteStorage(REPORT_DRAFT_KEY);
}

export async function listPendingReports(): Promise<PendingReport[]> {
  const raw = await readStorage(PENDING_REPORTS_KEY);
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw) as PendingReport[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    await deleteStorage(PENDING_REPORTS_KEY);
    return [];
  }
}

async function writePendingReports(items: PendingReport[]): Promise<void> {
  if (items.length === 0) {
    await deleteStorage(PENDING_REPORTS_KEY);
    return;
  }
  await writeStorage(PENDING_REPORTS_KEY, JSON.stringify(items));
}

export async function enqueuePendingReport(
  payload: CreateIncidentInput,
  lastError?: string | null,
): Promise<PendingReport> {
  const existing = await listPendingReports();
  const id = `pending-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const durableImage = payload.image
    ? await persistDurablePhoto(payload.image, id)
    : payload.image;
  const nextItem: PendingReport = {
    id,
    createdAt: new Date().toISOString(),
    attempts: 0,
    lastError: lastError ?? "Đang chờ kết nối mạng để gửi lại.",
    payload: {
      ...payload,
      image: durableImage,
    },
  };
  await writePendingReports([nextItem, ...existing]);
  return nextItem;
}

export async function removePendingReport(id: string): Promise<void> {
  const existing = await listPendingReports();
  const removed = existing.find((item) => item.id === id);
  const filtered = existing.filter((item) => item.id !== id);
  await writePendingReports(filtered);
  await cleanupDurablePhoto(removed?.payload.image?.uri);
}

export async function syncPendingReports(token: string): Promise<SyncPendingResult> {
  const queue = await listPendingReports();
  if (queue.length === 0) {
    return {
      syncedCount: 0,
      failedCount: 0,
      remainingCount: 0,
      authExpired: false,
      syncedIncidents: [],
      message: "Không có báo cáo ngoại tuyến nào đang chờ đồng bộ.",
    };
  }

  const remaining: PendingReport[] = [];
  const syncedIncidents: Incident[] = [];
  let syncedCount = 0;
  let failedCount = 0;
  let authExpired = false;

  for (let i = 0; i < queue.length; i += 1) {
    const entry = queue[i];
    if (authExpired) {
      remaining.push(entry);
      continue;
    }

    try {
      const created = await createIncident(entry.payload, token);
      syncedIncidents.push(created);
      syncedCount += 1;
      await cleanupDurablePhoto(entry.payload.image?.uri);
    } catch (error: unknown) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        authExpired = true;
        remaining.push({
          ...entry,
          attempts: entry.attempts + 1,
          lastError: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để đồng bộ.",
        });
        continue;
      }

      failedCount += 1;
      const errorMessage = isOfflineOrNetworkError(error)
        ? "Mạng vẫn chưa ổn định. Sẽ thử lại khi có kết nối."
        : error instanceof Error
          ? error.message
          : "Không thể đồng bộ báo cáo này.";
      remaining.push({
        ...entry,
        attempts: entry.attempts + 1,
        lastError: errorMessage,
      });
    }
  }

  await writePendingReports(remaining);

  let message = "";
  if (authExpired) {
    message = `Đã tạm dừng đồng bộ vì phiên đăng nhập hết hạn. Còn ${remaining.length} báo cáo chưa gửi.`;
  } else if (syncedCount > 0 && remaining.length === 0) {
    message = `Đã đồng bộ thành công toàn bộ ${syncedCount} báo cáo ngoại tuyến.`;
  } else if (syncedCount > 0) {
    message = `Đã đồng bộ ${syncedCount} báo cáo, còn ${remaining.length} báo cáo chờ thử lại.`;
  } else {
    message = `Chưa thể đồng bộ ${remaining.length} báo cáo. Hệ thống sẽ thử lại khi mạng ổn định.`;
  }

  return {
    syncedCount,
    failedCount,
    remainingCount: remaining.length,
    authExpired,
    syncedIncidents,
    message,
  };
}
