import type { Severity } from "@/lib/api";

export const REPORT_DRAFT_KEY = "citypulse_report_draft_v1";
export const OFFLINE_QUEUE_KEY = "citypulse_offline_reports_queue_v1";

export type ReportDraft = {
  title: string;
  description: string;
  category: string;
  severity: Severity;
  district: string;
  address: string;
  latitude: number;
  longitude: number;
  resolvedAddress: string | null;
  savedAt: string;
};

export type OfflineQueuedReport = {
  localId: string;
  title: string;
  description: string;
  category: string;
  severity: Severity;
  district: string;
  address: string;
  latitude: number;
  longitude: number;
  imageDataUrl: string | null;
  imageName: string | null;
  aiCategory: string | null;
  aiSeverity: Severity | null;
  aiConfidence: number | null;
  aiDetectionsJson: string | null;
  imageWidth: number | null;
  imageHeight: number | null;
  queuedAt: string;
};

export function readReportDraft(): ReportDraft | null {
  if (typeof window === "undefined") {
    return null;
  }
  const raw = window.localStorage.getItem(REPORT_DRAFT_KEY);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as ReportDraft;
  } catch {
    return null;
  }
}

export function writeReportDraft(draft: ReportDraft): void {
  if (typeof window === "undefined") {
    return;
  }
  window.localStorage.setItem(REPORT_DRAFT_KEY, JSON.stringify(draft));
}

export function clearReportDraft(): void {
  if (typeof window === "undefined") {
    return;
  }
  window.localStorage.removeItem(REPORT_DRAFT_KEY);
}

export function readOfflineQueue(): OfflineQueuedReport[] {
  if (typeof window === "undefined") {
    return [];
  }
  const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as OfflineQueuedReport[]) : [];
  } catch {
    return [];
  }
}

export function writeOfflineQueue(items: OfflineQueuedReport[]): void {
  if (typeof window === "undefined") {
    return;
  }
  window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items));
}

export function enqueueOfflineReport(item: OfflineQueuedReport): OfflineQueuedReport[] {
  const next = [item, ...readOfflineQueue()];
  writeOfflineQueue(next);
  return next;
}

export function removeOfflineReport(localId: string): OfflineQueuedReport[] {
  const next = readOfflineQueue().filter((entry) => entry.localId !== localId);
  writeOfflineQueue(next);
  return next;
}
