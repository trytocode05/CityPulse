"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AiBoundingBoxImage } from "@/components/ai-bounding-box-image";
import { AuthGuard } from "@/components/auth-guard";
import { StudentShell } from "@/components/student-shell";
import {
  checkDuplicates,
  createIncident,
  detectIncidentImage,
  readAuthToken,
  reverseGeocode,
  searchAddressSuggestions,
  voteForIncident,
  type AddressSuggestion,
  type AiDetectionResponse,
  type CreateIncidentInput,
  type Incident,
  type Severity,
} from "@/lib/api";
import { compressImageFile, dataUrlToFile, fileToDataUrl } from "@/lib/image-compress";
import {
  clearReportDraft,
  enqueueOfflineReport,
  readOfflineQueue,
  readReportDraft,
  removeOfflineReport,
  writeReportDraft,
  type OfflineQueuedReport,
} from "@/lib/offline-reports";
import { categoryLabels, formatCategoryLabel, severityLabels } from "@/lib/site-data";

const MAX_REPORT_IMAGE_BYTES = 16 * 1024 * 1024;

const categories = [
  "pothole",
  "flood",
  "garbage",
  "broken_infra",
  "traffic",
  "pollution",
  "other",
] as const;

const severities: Severity[] = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];

type AddressSearchSuggestion = AddressSuggestion & {
  distanceKm: number | null;
  rank: number;
};

type ReportState = CreateIncidentInput & {
  error: string | null;
  success: string | null;
  loading: boolean;
  locating: boolean;
  locationError: string | null;
  imageFile: File | null;
  imagePreviewUrl: string | null;
  imageSizeNote: string | null;
  imageWidth: number | null;
  imageHeight: number | null;
  aiDetection: AiDetectionResponse | null;
  aiError: string | null;
  aiLoading: boolean;
};

function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function tokenizeSearchQuery(value: string): string[] {
  return normalizeSearchText(value)
    .split(/[\s,./-]+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 0);
}

function canSearchAddressQuery(value: string): boolean {
  const query = value.trim();
  if (query.length >= 3) {
    return true;
  }
  return /^\d[\d/.-]*$/.test(query) && query.length >= 2;
}

function getDistanceKm(
  origin: { latitude: number; longitude: number },
  destination: { latitude: number; longitude: number },
): number {
  const earthRadiusKm = 6371;
  const latitudeDistance = ((destination.latitude - origin.latitude) * Math.PI) / 180;
  const longitudeDistance = ((destination.longitude - origin.longitude) * Math.PI) / 180;
  const originLatitude = (origin.latitude * Math.PI) / 180;
  const destinationLatitude = (destination.latitude * Math.PI) / 180;
  const halfChord =
    Math.sin(latitudeDistance / 2) ** 2 +
    Math.cos(originLatitude) *
      Math.cos(destinationLatitude) *
      Math.sin(longitudeDistance / 2) ** 2;

  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(halfChord), Math.sqrt(1 - halfChord));
}

function rankAddressSuggestion(
  query: string,
  item: AddressSuggestion,
  userLocationBias: { latitude: number; longitude: number } | null,
): AddressSearchSuggestion {
  const displayName = item.displayName ?? query;
  const district = item.district;
  const normalizedDisplay = normalizeSearchText(displayName);
  const normalizedDistrict = normalizeSearchText(district);
  const normalizedQuery = normalizeSearchText(query);
  const tokens = tokenizeSearchQuery(query);
  let rank = 0;

  if (normalizedDisplay.startsWith(normalizedQuery)) {
    rank += 140;
  } else if (normalizedDisplay.includes(normalizedQuery)) {
    rank += 80;
  }

  if (normalizedDistrict.startsWith(normalizedQuery)) {
    rank += 35;
  }

  const matchedTokens = tokens.filter(
    (token) => normalizedDisplay.includes(token) || normalizedDistrict.includes(token),
  );
  rank += matchedTokens.length * 22;

  if (tokens.length > 0 && matchedTokens.length === tokens.length) {
    rank += 55;
  }

  const latitude = Number(item.latitude);
  const longitude = Number(item.longitude);
  const distanceKm =
    userLocationBias === null
      ? null
      : getDistanceKm(userLocationBias, {
          latitude,
          longitude,
        });

  if (distanceKm !== null) {
    if (distanceKm <= 2) rank += 110;
    else if (distanceKm <= 5) rank += 80;
    else if (distanceKm <= 15) rank += 48;
    else if (distanceKm <= 40) rank += 24;
    else if (distanceKm <= 80) rank += 10;
    else rank -= Math.min(30, Math.floor(distanceKm / 20));
  }

  return {
    placeId: String(item.placeId),
    displayName,
    district,
    latitude,
    longitude,
    distanceKm,
    rank,
    matchedQuery: item.matchedQuery,
  };
}

function formatDistance(distanceKm: number | null): string | null {
  if (distanceKm === null) return null;
  if (distanceKm < 1) return `Cách bạn ${Math.round(distanceKm * 1000)} m`;
  return `Cách bạn ${distanceKm.toFixed(distanceKm < 10 ? 1 : 0)} km`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function buildVietnameseAiSummary(detection: AiDetectionResponse): string {
  return `AI gợi ý sự cố "${formatCategoryLabel(detection.category)}", mức độ ${severityLabels[detection.severity]}, độ tin cậy ${Math.round(detection.confidence * 100)}%.`;
}

function ReportPageContent() {
  const [state, setState] = useState<ReportState>({
    title: "",
    description: "",
    category: "pothole",
    severity: "MEDIUM",
    district: "",
    address: "",
    latitude: 0,
    longitude: 0,
    error: null,
    success: null,
    loading: false,
    locating: false,
    locationError: null,
    imageFile: null,
    imagePreviewUrl: null,
    imageSizeNote: null,
    imageWidth: null,
    imageHeight: null,
    aiDetection: null,
    aiError: null,
    aiLoading: false,
  });
  const [addressSuggestions, setAddressSuggestions] = useState<AddressSearchSuggestion[]>([]);
  const [addressSearchLoading, setAddressSearchLoading] = useState(false);
  const [addressSearchError, setAddressSearchError] = useState<string | null>(null);
  const [addressSearchOpen, setAddressSearchOpen] = useState(false);
  const [locationBias, setLocationBias] = useState<{ latitude: number; longitude: number } | null>(null);
  const addressSearchRequestRef = useRef(0);
  const [resolvedAddress, setResolvedAddress] = useState<string | null>(null);

  const [duplicates, setDuplicates] = useState<Incident[]>([]);
  const [duplicateLoading, setDuplicateLoading] = useState(false);
  const [confirmingDuplicateId, setConfirmingDuplicateId] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(true);
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueuedReport[]>([]);
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const [createdIncidentId, setCreatedIncidentId] = useState<string | null>(null);

  const selectedCategoryLabel = useMemo(
    () => formatCategoryLabel(state.category),
    [state.category],
  );

  useEffect(() => {
    setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    setOfflineQueue(readOfflineQueue());

    const draft = readReportDraft();
    if (draft && (draft.title || draft.description || draft.address || draft.district)) {
      setState((current) => ({
        ...current,
        title: draft.title,
        description: draft.description,
        category: draft.category || "pothole",
        severity: draft.severity || "MEDIUM",
        district: draft.district,
        address: draft.address,
        latitude: draft.latitude || 0,
        longitude: draft.longitude || 0,
      }));
      setResolvedAddress(draft.resolvedAddress);
      setDraftRestored(true);
    }

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  useEffect(() => {
    const hasContent =
      state.title.trim() || state.description.trim() || state.address.trim() || state.district.trim();
    if (!hasContent) {
      return;
    }

    const timer = window.setTimeout(() => {
      writeReportDraft({
        title: state.title,
        description: state.description,
        category: state.category,
        severity: state.severity,
        district: state.district,
        address: state.address,
        latitude: state.latitude,
        longitude: state.longitude,
        resolvedAddress,
        savedAt: new Date().toISOString(),
      });
    }, 450);

    return () => window.clearTimeout(timer);
  }, [
    resolvedAddress,
    state.address,
    state.category,
    state.description,
    state.district,
    state.latitude,
    state.longitude,
    state.severity,
    state.title,
  ]);

  useEffect(() => {
    return () => {
      if (state.imagePreviewUrl) {
        URL.revokeObjectURL(state.imagePreviewUrl);
      }
    };
  }, [state.imagePreviewUrl]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("permissions" in navigator) || !navigator.geolocation) {
      return;
    }

    let active = true;
    void navigator.permissions
      .query({ name: "geolocation" })
      .then((permissionStatus) => {
        if (!active || permissionStatus.state !== "granted") {
          return;
        }

        navigator.geolocation.getCurrentPosition(
          (position) => {
            if (!active) return;
            setLocationBias({
              latitude: Number(position.coords.latitude.toFixed(7)),
              longitude: Number(position.coords.longitude.toFixed(7)),
            });
          },
          () => {},
          { enableHighAccuracy: true, maximumAge: 300_000, timeout: 8_000 },
        );
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isOnline || state.latitude === 0 || state.longitude === 0) {
      setDuplicates([]);
      return;
    }

    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        setDuplicateLoading(true);
        const matches = await checkDuplicates({
          latitude: state.latitude,
          longitude: state.longitude,
          category: state.category,
          radiusMeters: 150,
        });
        if (active) {
          setDuplicates(matches);
        }
      } catch {
        if (active) {
          setDuplicates([]);
        }
      } finally {
        if (active) {
          setDuplicateLoading(false);
        }
      }
    }, 350);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [isOnline, state.category, state.latitude, state.longitude]);

  useEffect(() => {
    const query = state.address.trim();
    if (!canSearchAddressQuery(query) || !isOnline) {
      setAddressSuggestions([]);
      setAddressSearchLoading(false);
      setAddressSearchError(null);
      return;
    }

    const requestId = addressSearchRequestRef.current + 1;
    addressSearchRequestRef.current = requestId;
    const timeoutId = window.setTimeout(async () => {
      try {
        setAddressSearchLoading(true);
        setAddressSearchError(null);
        const payload = await searchAddressSuggestions({
          query,
          district: state.district,
          latitude: locationBias?.latitude ?? null,
          longitude: locationBias?.longitude ?? null,
          limit: 8,
        });
        if (addressSearchRequestRef.current !== requestId) {
          return;
        }

        const rankedSuggestions = payload
          .map((item) => rankAddressSuggestion(query, item, locationBias))
          .sort((left, right) => {
            if (right.rank !== left.rank) return right.rank - left.rank;
            if (left.distanceKm !== null && right.distanceKm !== null) {
              return left.distanceKm - right.distanceKm;
            }
            return left.displayName.localeCompare(right.displayName);
          });

        const seen = new Set<string>();
        setAddressSuggestions(
          rankedSuggestions.filter((item) => {
            const key = `${normalizeSearchText(item.displayName)}:${item.latitude.toFixed(4)}:${item.longitude.toFixed(4)}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          }),
        );
      } catch (error) {
        if (addressSearchRequestRef.current !== requestId) {
          return;
        }
        setAddressSuggestions([]);
        setAddressSearchError(
          error instanceof Error ? error.message : "Không tải được gợi ý địa chỉ lúc này.",
        );
      } finally {
        if (addressSearchRequestRef.current === requestId) {
          setAddressSearchLoading(false);
        }
      }
    }, 500);

    return () => window.clearTimeout(timeoutId);
  }, [isOnline, locationBias, state.address, state.district]);

  function handleSelectAddressSuggestion(suggestion: AddressSearchSuggestion): void {
    setState((current) => ({
      ...current,
      address: suggestion.displayName,
      district: suggestion.district || current.district,
      latitude: Number(suggestion.latitude.toFixed(7)),
      longitude: Number(suggestion.longitude.toFixed(7)),
      locationError: null,
    }));
    setResolvedAddress(suggestion.displayName.trim());
    setAddressSuggestions([]);
    setAddressSearchOpen(false);
    setAddressSearchError(null);
  }

  async function handleImageSelected(rawFile: File | null): Promise<void> {
    if (!rawFile) {
      setState((current) => ({
        ...current,
        imageFile: null,
        imagePreviewUrl: null,
        imageSizeNote: null,
        imageWidth: null,
        imageHeight: null,
        aiDetection: null,
        aiError: null,
      }));
      return;
    }

    if (rawFile.size > MAX_REPORT_IMAGE_BYTES) {
      setState((current) => ({
        ...current,
        imageFile: null,
        imagePreviewUrl: null,
        imageSizeNote: null,
        aiDetection: null,
        aiError: "Ảnh vượt quá giới hạn 16 MB. Vui lòng chọn ảnh nhỏ hơn.",
        error: "Ảnh vượt quá giới hạn 16 MB. Vui lòng chọn ảnh nhỏ hơn.",
      }));
      return;
    }

    const compressed = await compressImageFile(rawFile, { maxDimension: 1600, maxBytes: 1_500_000 });
    const previewUrl = URL.createObjectURL(compressed.file);
    const note = compressed.wasCompressed
      ? `Đã tối ưu ảnh: ${formatBytes(rawFile.size)} -> ${formatBytes(compressed.file.size)}`
      : `Dung lượng ảnh: ${formatBytes(compressed.file.size)}`;

    setState((current) => ({
      ...current,
      imageFile: compressed.file,
      imagePreviewUrl: previewUrl,
      imageSizeNote: note,
      imageWidth: compressed.width,
      imageHeight: compressed.height,
      aiDetection: null,
      aiError: null,
      error: null,
    }));
  }

  async function handleUseCurrentLocation(): Promise<void> {
    if (!navigator.geolocation) {
      setState((current) => ({
        ...current,
        locationError: "Trình duyệt này không hỗ trợ lấy vị trí.",
      }));
      return;
    }

    setState((current) => ({
      ...current,
      locating: true,
      locationError: null,
    }));

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const latitude = Number(position.coords.latitude.toFixed(7));
        const longitude = Number(position.coords.longitude.toFixed(7));

        try {
          const payload = await reverseGeocode(latitude, longitude);
          const district = payload.district;

          setState((current) => ({
            ...current,
            latitude,
            longitude,
            district: current.district.trim() ? current.district : district,
            address: current.address.trim() ? current.address : payload.displayName ?? "",
            locating: false,
            locationError: null,
          }));
          setResolvedAddress((payload.displayName ?? "").trim() || null);
          setLocationBias({ latitude, longitude });
        } catch {
          const fallbackAddress = `Tọa độ (${latitude}, ${longitude})`;
          setState((current) => ({
            ...current,
            latitude,
            longitude,
            address: current.address.trim() ? current.address : fallbackAddress,
            locating: false,
            locationError:
              "Đã lấy được tọa độ GPS. Khi có mạng bạn có thể chọn gợi ý địa chỉ chi tiết hơn.",
          }));
          setResolvedAddress((current) => current ?? fallbackAddress);
        }
      },
      (error) => {
        setState((current) => ({
          ...current,
          locating: false,
          locationError:
            error.code === error.PERMISSION_DENIED
              ? "Bạn đã từ chối quyền vị trí. Hãy bật lại để tự điền địa chỉ."
              : "Không thể lấy vị trí lúc này.",
        }));
      },
      { enableHighAccuracy: true, maximumAge: 60_000, timeout: 12_000 },
    );
  }

  async function handleDetectImage(): Promise<void> {
    const token = readAuthToken();
    if (!token) {
      setState((current) => ({
        ...current,
        aiError: "Vui lòng đăng nhập trước khi dùng AI phân tích ảnh.",
      }));
      return;
    }

    if (!state.imageFile) {
      setState((current) => ({
        ...current,
        aiError: "Hãy chọn ảnh trước khi phân tích bằng AI.",
      }));
      return;
    }

    try {
      setState((current) => ({
        ...current,
        aiLoading: true,
        aiError: null,
        aiDetection: null,
      }));
      const detection = await detectIncidentImage(state.imageFile, token);
      setState((current) => ({
        ...current,
        category: detection.category,
        severity: detection.severity,
        imageWidth: detection.imageWidth ?? current.imageWidth,
        imageHeight: detection.imageHeight ?? current.imageHeight,
        aiDetection: detection,
        aiError: null,
        aiLoading: false,
        description: current.description.trim() ? current.description : buildVietnameseAiSummary(detection),
      }));
    } catch (error) {
      setState((current) => ({
        ...current,
        aiLoading: false,
        aiDetection: null,
        aiError: error instanceof Error ? error.message : "Không thể phân tích ảnh lúc này.",
      }));
    }
  }

  async function handleConfirmExisting(duplicate: Incident): Promise<void> {
    const token = readAuthToken();
    if (!token) {
      setState((current) => ({
        ...current,
        error: "Vui lòng đăng nhập để xác nhận sự cố có sẵn.",
      }));
      return;
    }

    try {
      setConfirmingDuplicateId(duplicate.id);
      const result = await voteForIncident(duplicate.id, token);
      setDuplicates((current) =>
        current.map((item) =>
          item.id === duplicate.id ? { ...item, votes: result.votes, status: result.status } : item,
        ),
      );
      setState((current) => ({
        ...current,
        success: `Đã xác nhận sự cố có sẵn "${duplicate.title}" (+1 lượt quan tâm).`,
        error: null,
      }));
    } catch (voteError) {
      setState((current) => ({
        ...current,
        error: voteError instanceof Error ? voteError.message : "Không thể xác nhận sự cố có sẵn.",
      }));
    } finally {
      setConfirmingDuplicateId(null);
    }
  }

  const queueCurrentReportOffline = useCallback(async () => {
    const imageDataUrl = state.imageFile ? await fileToDataUrl(state.imageFile).catch(() => null) : null;
    const nextQueue = enqueueOfflineReport({
      localId: `offline-${Date.now()}`,
      title: state.title.trim(),
      description: state.description.trim(),
      category: state.category,
      severity: state.severity,
      district: state.district.trim(),
      address: state.address.trim(),
      latitude: state.latitude,
      longitude: state.longitude,
      imageDataUrl,
      imageName: state.imageFile?.name ?? null,
      aiCategory: state.aiDetection?.category ?? null,
      aiSeverity: state.aiDetection?.severity ?? null,
      aiConfidence: state.aiDetection?.confidence ?? null,
      aiDetectionsJson: state.aiDetection?.detections?.length
        ? JSON.stringify(state.aiDetection.detections)
        : null,
      imageWidth: state.imageWidth,
      imageHeight: state.imageHeight,
      queuedAt: new Date().toISOString(),
    });
    setOfflineQueue(nextQueue);
    clearReportDraft();
    setState((current) => ({
      ...current,
      title: "",
      description: "",
      district: "",
      address: "",
      imageFile: null,
      imagePreviewUrl: null,
      imageSizeNote: null,
      aiDetection: null,
      aiError: null,
      error: null,
      loading: false,
      success: "Đang ngoại tuyến — báo cáo đã được lưu vào hàng đợi trên thiết bị để đồng bộ khi có mạng.",
    }));
    setResolvedAddress(null);
  }, [state]);

  async function handleSyncQueue(): Promise<void> {
    const token = readAuthToken();
    if (!token) {
      setState((current) => ({
        ...current,
        error: "Vui lòng đăng nhập để đồng bộ hàng đợi ngoại tuyến.",
      }));
      return;
    }
    if (offlineQueue.length === 0) {
      return;
    }

    setSyncingQueue(true);
    let syncedCount = 0;
    for (const item of offlineQueue) {
      try {
        const files: File[] = [];
        if (item.imageDataUrl) {
          files.push(await dataUrlToFile(item.imageDataUrl, item.imageName || "offline-report.jpg"));
        }
        await createIncident(
          {
            title: item.title,
            description: item.description,
            category: item.category,
            severity: item.severity,
            district: item.district,
            address: item.address,
            latitude: item.latitude,
            longitude: item.longitude,
            images: files,
            aiCategory: item.aiCategory,
            aiSeverity: item.aiSeverity,
            aiConfidence: item.aiConfidence,
            aiDetectionsJson: item.aiDetectionsJson,
            imageWidth: item.imageWidth,
            imageHeight: item.imageHeight,
          },
          token,
        );
        const remaining = removeOfflineReport(item.localId);
        setOfflineQueue(remaining);
        syncedCount += 1;
      } catch {
        // Giữ lại mục chưa đồng bộ được để thử lại sau
      }
    }
    setSyncingQueue(false);

    if (syncedCount > 0) {
      setState((current) => ({
        ...current,
        success: `Đã đồng bộ thành công ${syncedCount} báo cáo từ hàng đợi ngoại tuyến.`,
        error: null,
      }));
    } else {
      setState((current) => ({
        ...current,
        error: "Không thể đồng bộ hàng đợi lúc này. Vui lòng kiểm tra kết nối mạng.",
      }));
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const token = readAuthToken();
    if (!token) {
      setState((current) => ({
        ...current,
        error: "Vui lòng đăng nhập trước khi gửi báo cáo.",
        success: null,
      }));
      return;
    }

    if (!state.title.trim() || !state.description.trim() || !state.district.trim() || !state.address.trim()) {
      setState((current) => ({
        ...current,
        error: "Vui lòng nhập đầy đủ tiêu đề, mô tả, khu vực và địa chỉ.",
        success: null,
      }));
      return;
    }

    if (isOnline && resolvedAddress !== state.address.trim()) {
      setState((current) => ({
        ...current,
        error:
          "Địa chỉ hiện chưa được định vị chính xác. Hãy chọn một gợi ý địa chỉ hoặc bấm 'Dùng vị trí hiện tại' trước khi gửi.",
        success: null,
      }));
      return;
    }

    if (!isOnline) {
      await queueCurrentReportOffline();
      return;
    }

    try {
      setState((current) => ({
        ...current,
        error: null,
        success: null,
        loading: true,
      }));
      const incident = await createIncident(
        {
          title: state.title.trim(),
          description: state.description.trim(),
          category: state.category,
          severity: state.severity,
          district: state.district.trim(),
          address: state.address.trim(),
          latitude: state.latitude,
          longitude: state.longitude,
          images: state.imageFile ? [state.imageFile] : [],
          aiCategory: state.aiDetection?.category ?? null,
          aiSeverity: state.aiDetection?.severity ?? null,
          aiConfidence: state.aiDetection?.confidence ?? null,
          aiDetectionsJson: state.aiDetection?.detections?.length
            ? JSON.stringify(state.aiDetection.detections)
            : null,
          imageWidth: state.imageWidth,
          imageHeight: state.imageHeight,
        },
        token,
      );
      clearReportDraft();
      setDraftRestored(false);
      setDuplicates([]);
      setCreatedIncidentId(incident.id);
      setState((current) => ({
        ...current,
        title: "",
        description: "",
        district: "",
        address: "",
        latitude: 0,
        longitude: 0,
        imageFile: null,
        imagePreviewUrl: null,
        imageSizeNote: null,
        imageWidth: null,
        imageHeight: null,
        aiDetection: null,
        aiError: null,
        error: null,
        success: `Đã gửi thành công báo cáo: ${incident.title}.`,
        loading: false,
      }));
      setResolvedAddress(null);
    } catch (error) {
      if (error instanceof TypeError) {
        await queueCurrentReportOffline();
        return;
      }
      setState((current) => ({
        ...current,
        loading: false,
        error: error instanceof Error ? error.message : "Không thể gửi báo cáo lúc này.",
        success: null,
      }));
    }
  }

  return (
    <StudentShell
      activeHref="/report"
      title="Báo cáo sự cố hiện trường"
      subtitle="Chụp ảnh thực tế, để AI gợi ý phân loại, kiểm tra trùng lặp quanh bạn và gửi thông tin chính xác tới trung tâm điều phối."
      actions={
        <Link
          href="/my-reports"
          className="rounded-xl border border-white/[0.1] bg-[#151e2c] px-4 py-2 text-sm font-semibold text-slate-200 transition hover:border-primary/50 hover:text-white"
        >
          Xem báo cáo của tôi
        </Link>
      }
    >
      <div className="space-y-5">
        {!isOnline ? (
          <section className="rounded-2xl border border-amber-400/35 bg-amber-400/12 px-4 py-3 text-sm text-amber-100">
            Bạn đang ngoại tuyến. Bản nháp vẫn được lưu tự động và báo cáo gửi đi sẽ nằm trong hàng đợi để đồng bộ khi có mạng.
          </section>
        ) : null}

        {offlineQueue.length > 0 ? (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/35 bg-primary/12 px-4 py-3 text-sm text-slate-100">
            <span>
              Có <strong>{offlineQueue.length}</strong> báo cáo đang chờ đồng bộ trong hàng đợi ngoại tuyến.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSyncQueue()}
                disabled={syncingQueue || !isOnline}
                className="rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-[#06090f] disabled:opacity-60"
              >
                {syncingQueue ? "Đang đồng bộ..." : "Đồng bộ ngay"}
              </button>
              <Link
                href="/my-reports"
                className="rounded-xl border border-white/[0.12] bg-[#151e2c] px-3 py-1.5 text-xs font-semibold text-white"
              >
                Xem hàng đợi
              </Link>
            </div>
          </section>
        ) : null}

        {draftRestored ? (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.09] bg-[#0d131d] px-4 py-3 text-xs text-text-secondary">
            <span>Đã tự động khôi phục bản nháp báo cáo trước đó của bạn.</span>
            <button
              type="button"
              onClick={() => {
                clearReportDraft();
                setDraftRestored(false);
                setState((current) => ({
                  ...current,
                  title: "",
                  description: "",
                  district: "",
                  address: "",
                  latitude: 0,
                  longitude: 0,
                }));
                setResolvedAddress(null);
              }}
              className="font-bold text-primary hover:underline"
            >
              Xóa bản nháp
            </button>
          </section>
        ) : null}

        {state.error ? (
          <section
            role="alert"
            className="rounded-2xl border border-rose-500/35 bg-rose-500/12 px-4 py-3 text-sm text-rose-200"
          >
            {state.error}
          </section>
        ) : null}

        {state.success ? (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/35 bg-emerald-500/12 px-4 py-3 text-sm text-emerald-100">
            <span>{state.success}</span>
            {createdIncidentId ? (
              <div className="flex flex-wrap gap-2">
                <Link
                  href={`/incidents/${createdIncidentId}`}
                  className="rounded-xl bg-emerald-400 px-3 py-1.5 text-xs font-bold text-[#061811]"
                >
                  Xem chi tiết sự cố
                </Link>
                <Link
                  href={`/?incident=${createdIncidentId}`}
                  className="rounded-xl border border-white/15 bg-[#151e2c] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Mở trên bản đồ
                </Link>
              </div>
            ) : null}
          </section>
        ) : null}

        <section className="grid gap-6 lg:grid-cols-12">
          <article className="rounded-3xl border border-white/[0.09] bg-[#0d131d] p-5 shadow-xl sm:p-6 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">
                  Bước 1 · Hình ảnh &amp; Phân loại
                </p>
                <h2 className="mt-1 text-xl font-bold text-white sm:text-2xl">
                  AI hỗ trợ nhận diện sự cố
                </h2>
              </div>
              <span className="rounded-full border border-primary/25 bg-primary/12 px-3 py-1 text-xs font-bold text-primary">
                {selectedCategoryLabel}
              </span>
            </div>

            <div className="mt-5 rounded-2xl border border-dashed border-white/[0.16] bg-[#151e2c]/70 p-5">
              <p className="text-base font-bold text-white">Tải ảnh hiện trường</p>
              <p className="mt-1.5 text-sm leading-6 text-text-secondary">
                Ảnh được nén tối ưu trên trình duyệt trước khi gửi cho mô hình YOLO nhận diện loại sự cố và khung đối tượng.
              </p>

              <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  aria-label="Chọn ảnh hiện trường"
                  className="w-full rounded-xl border border-white/[0.1] bg-[#0a0f18] px-3 py-2.5 text-sm text-slate-200 file:mr-3 file:rounded-lg file:border-0 file:bg-primary/15 file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-primary"
                  onChange={(event) => {
                    void handleImageSelected(event.target.files?.[0] ?? null);
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    void handleDetectImage();
                  }}
                  disabled={state.aiLoading || !state.imageFile}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-[#06090f] transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {state.aiLoading ? (
                    <>
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-400 border-t-[#06090f]" />
                      <span>Đang phân tích...</span>
                    </>
                  ) : (
                    "Phân tích AI"
                  )}
                </button>
              </div>

              {state.imageFile ? (
                <p className="mt-3 text-xs text-text-secondary">
                  Ảnh đã chọn: <span className="font-semibold text-white">{state.imageFile.name}</span> ·{" "}
                  {state.imageSizeNote}
                  {state.imageWidth && state.imageHeight
                    ? ` · ${state.imageWidth}x${state.imageHeight}px`
                    : ""}
                </p>
              ) : null}

              {state.aiError ? <p className="mt-3 text-sm text-rose-300">{state.aiError}</p> : null}

              {state.imagePreviewUrl ? (
                <div className="mt-4">
                  <AiBoundingBoxImage
                    src={state.imagePreviewUrl}
                    alt="Xem trước ảnh hiện trường"
                    detections={state.aiDetection?.detections}
                    imageWidth={state.imageWidth}
                    imageHeight={state.imageHeight}
                    modelVersion={state.aiDetection?.modelVersion}
                    latencyMs={state.aiDetection?.inferenceMs}
                    badgeLabel="Ảnh hiện trường"
                  />
                </div>
              ) : null}

              {state.aiDetection ? (
                <div className="mt-4 rounded-2xl border border-primary/30 bg-primary/10 p-4">
                  <p className="text-sm font-semibold text-primary">
                    {buildVietnameseAiSummary(state.aiDetection)}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <span className="rounded-full border border-white/[0.08] bg-[#0d131d] px-3 py-1 text-xs font-semibold text-white">
                      {formatCategoryLabel(state.aiDetection.category)}
                    </span>
                    <span className="rounded-full border border-white/[0.08] bg-[#0d131d] px-3 py-1 text-xs font-semibold text-white">
                      Mức độ: {severityLabels[state.aiDetection.severity]}
                    </span>
                    <span className="rounded-full border border-white/[0.08] bg-[#0d131d] px-3 py-1 text-xs font-semibold text-primary">
                      Độ tin cậy {Math.round(state.aiDetection.confidence * 100)}%
                    </span>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="mt-6">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-text-secondary">
                Chọn nhóm sự cố
              </p>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                {categories.map((item) => {
                  const active = state.category === item;
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() =>
                        setState((current) => ({
                          ...current,
                          category: item,
                        }))
                      }
                      className={
                        active
                          ? "rounded-xl border border-primary/60 bg-primary/15 px-3.5 py-2.5 text-left text-sm font-bold text-primary"
                          : "rounded-xl border border-white/[0.08] bg-[#151e2c] px-3.5 py-2.5 text-left text-sm font-medium text-slate-200 transition hover:border-primary/45 hover:text-white"
                      }
                    >
                      {categoryLabels[item]}
                    </button>
                  );
                })}
              </div>
            </div>
          </article>

          <article className="rounded-3xl border border-white/[0.09] bg-[#0d131d] p-5 shadow-xl sm:p-6 lg:col-span-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">
                Bước 2 · Vị trí &amp; Chi tiết
              </p>
              <h2 className="mt-1 text-xl font-bold text-white sm:text-2xl">Thông tin báo cáo</h2>
            </div>

            {duplicateLoading ? (
              <p className="mt-3 text-xs text-text-secondary">
                Đang kiểm tra sự cố trùng lặp trong bán kính 150 m...
              </p>
            ) : null}

            {duplicates.length > 0 ? (
              <div className="mt-4 rounded-2xl border border-amber-400/35 bg-amber-400/10 p-4">
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-amber-300">
                  Phát hiện {duplicates.length} sự cố tương tự gần vị trí này
                </p>
                <p className="mt-1 text-xs leading-5 text-text-secondary">
                  Bạn có thể xác nhận sự cố đã tồn tại để tăng độ ưu tiên xử lý thay vì tạo báo cáo trùng.
                </p>
                <div className="mt-3 space-y-2.5">
                  {duplicates.slice(0, 3).map((dup) => (
                    <div
                      key={dup.id}
                      className="rounded-xl border border-white/[0.08] bg-[#151e2c] p-3"
                    >
                      <p className="text-sm font-semibold text-white">{dup.title}</p>
                      <p className="mt-1 text-xs text-text-secondary">
                        {formatCategoryLabel(dup.category)} · {dup.address} · {dup.votes} lượt xác nhận
                      </p>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void handleConfirmExisting(dup)}
                          disabled={confirmingDuplicateId === dup.id}
                          className="rounded-lg bg-amber-300 px-3 py-1.5 text-xs font-bold text-[#1f1600] transition hover:brightness-110 disabled:opacity-60"
                        >
                          {confirmingDuplicateId === dup.id
                            ? "Đang xác nhận..."
                            : "Xác nhận sự cố có sẵn"}
                        </button>
                        <Link
                          href={`/incidents/${dup.id}`}
                          className="rounded-lg border border-white/[0.12] bg-[#0d131d] px-3 py-1.5 text-xs font-semibold text-white hover:border-primary/50"
                        >
                          Xem chi tiết
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
              <div>
                <label htmlFor="report-title" className="block text-sm font-semibold text-slate-200">
                  Tiêu đề sự cố
                </label>
                <input
                  id="report-title"
                  className="mt-2 h-11 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3.5 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-primary/70"
                  placeholder="Ví dụ: Ổ gà sâu trước cổng trường học"
                  value={state.title}
                  onChange={(event) =>
                    setState((current) => ({
                      ...current,
                      title: event.target.value,
                    }))
                  }
                />
              </div>

              <div>
                <label htmlFor="report-description" className="block text-sm font-semibold text-slate-200">
                  Mô tả chi tiết
                </label>
                <textarea
                  id="report-description"
                  rows={4}
                  className="mt-2 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3.5 py-2.5 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-primary/70"
                  placeholder="Mô tả tình trạng, mức độ ảnh hưởng giao thông hoặc người dân..."
                  value={state.description}
                  onChange={(event) =>
                    setState((current) => ({
                      ...current,
                      description: event.target.value,
                    }))
                  }
                />
              </div>

              <div>
                <span className="block text-sm font-semibold text-slate-200">Mức độ ưu tiên</span>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {severities.map((level) => {
                    const active = state.severity === level;
                    return (
                      <button
                        key={level}
                        type="button"
                        onClick={() =>
                          setState((current) => ({
                            ...current,
                            severity: level,
                          }))
                        }
                        className={
                          active
                            ? "rounded-xl border border-primary/60 bg-primary/15 px-3 py-2 text-sm font-bold text-primary"
                            : "rounded-xl border border-white/[0.08] bg-[#151e2c] px-3 py-2 text-sm font-medium text-slate-200 hover:border-primary/40"
                        }
                      >
                        {severityLabels[level]}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="report-district" className="block text-sm font-semibold text-slate-200">
                  Khu vực (Quận / Huyện / Phường)
                </label>
                <input
                  id="report-district"
                  className="mt-2 h-11 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3.5 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-primary/70"
                  placeholder="Ví dụ: Hoàn Kiếm, Hà Nội"
                  value={state.district}
                  onChange={(event) =>
                    setState((current) => ({
                      ...current,
                      district: event.target.value,
                    }))
                  }
                />
              </div>

              <div>
                <label htmlFor="report-address" className="block text-sm font-semibold text-slate-200">
                  Địa chỉ cụ thể
                </label>
                <div className="relative mt-2">
                  <input
                    id="report-address"
                    className="h-11 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3.5 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-primary/70"
                    placeholder="Nhập tên đường, địa điểm, mốc gần đó..."
                    value={state.address}
                    onFocus={() => setAddressSearchOpen(true)}
                    onBlur={() => {
                      window.setTimeout(() => setAddressSearchOpen(false), 120);
                    }}
                    onChange={(event) => {
                      const nextAddress = event.target.value;
                      setState((current) => ({
                        ...current,
                        address: nextAddress,
                        latitude: 0,
                        longitude: 0,
                      }));
                      setResolvedAddress(null);
                      setAddressSearchOpen(true);
                    }}
                  />
                  {addressSearchOpen &&
                  (addressSearchLoading || addressSuggestions.length > 0 || addressSearchError) ? (
                    <div className="absolute left-0 right-0 top-[calc(100%+0.5rem)] z-20 overflow-hidden rounded-2xl border border-white/[0.1] bg-[#0a0f18] shadow-2xl">
                      {addressSearchLoading ? (
                        <div className="px-3.5 py-3 text-sm text-text-secondary">
                          Đang tìm gợi ý địa chỉ...
                        </div>
                      ) : null}
                      {!addressSearchLoading && addressSearchError ? (
                        <div className="px-3.5 py-3 text-sm text-rose-300">{addressSearchError}</div>
                      ) : null}
                      {!addressSearchLoading &&
                      !addressSearchError &&
                      addressSuggestions.map((suggestion) => (
                        <button
                          key={suggestion.placeId}
                          type="button"
                          onMouseDown={(event) => {
                            event.preventDefault();
                            handleSelectAddressSuggestion(suggestion);
                          }}
                          className="block w-full border-b border-white/[0.06] px-3.5 py-3 text-left transition hover:bg-[#151e2c] last:border-b-0"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <p className="text-sm text-white">{suggestion.displayName}</p>
                            {suggestion.distanceKm !== null ? (
                              <span className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-primary">
                                Gần bạn
                              </span>
                            ) : null}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-secondary">
                            <span>{suggestion.district || "Gợi ý địa chỉ"}</span>
                            {formatDistance(suggestion.distanceKm) ? (
                              <span>{formatDistance(suggestion.distanceKm)}</span>
                            ) : null}
                          </div>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
                <p className="mt-2 text-xs leading-5 text-text-secondary">
                  Chọn một gợi ý địa chỉ từ danh sách hoặc bấm &ldquo;Dùng vị trí hiện tại&rdquo; để khóa tọa độ chính xác.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <button
                    type="button"
                    onClick={() => {
                      void handleUseCurrentLocation();
                    }}
                    disabled={state.locating}
                    className="w-full rounded-xl border border-primary/40 bg-primary/12 px-4 py-2.5 text-sm font-bold text-primary transition hover:border-primary/70 hover:bg-primary/20 disabled:cursor-not-allowed disabled:opacity-70"
                  >
                    {state.locating ? "Đang lấy vị trí GPS..." : "Dùng vị trí hiện tại"}
                  </button>
                  {state.locationError ? (
                    <p className="mt-2 text-xs text-rose-300">{state.locationError}</p>
                  ) : null}
                </div>
                <div>
                  <label htmlFor="report-lat" className="block text-xs font-semibold text-text-secondary">
                    Vĩ độ
                  </label>
                  <input
                    id="report-lat"
                    type="number"
                    step="0.0000001"
                    className="mt-1.5 h-10 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 text-sm text-white outline-none focus:border-primary/60"
                    value={state.latitude}
                    onChange={(event) =>
                      setState((current) => ({
                        ...current,
                        latitude: Number(event.target.value),
                      }))
                    }
                  />
                </div>
                <div>
                  <label htmlFor="report-lng" className="block text-xs font-semibold text-text-secondary">
                    Kinh độ
                  </label>
                  <input
                    id="report-lng"
                    type="number"
                    step="0.0000001"
                    className="mt-1.5 h-10 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 text-sm text-white outline-none focus:border-primary/60"
                    value={state.longitude}
                    onChange={(event) =>
                      setState((current) => ({
                        ...current,
                        longitude: Number(event.target.value),
                      }))
                    }
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={state.loading}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-[#06090f] shadow-[0_12px_28px_rgba(133,173,255,0.2)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-65"
              >
                {state.loading ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#06090f]/30 border-t-[#06090f]" />
                    <span>Đang gửi báo cáo...</span>
                  </>
                ) : isOnline ? (
                  "Gửi báo cáo sự cố"
                ) : (
                  "Lưu vào hàng đợi ngoại tuyến"
                )}
              </button>
            </form>
          </article>
        </section>
      </div>
    </StudentShell>
  );
}

export default function ReportPage() {
  return (
    <AuthGuard loadingLabel="Đang kiểm tra quyền gửi báo cáo sự cố...">
      <ReportPageContent />
    </AuthGuard>
  );
}
