"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { StudentShell } from "@/components/student-shell";
import {
  createIncident,
  detectIncidentImage,
  readAuthToken,
  reverseGeocode,
  searchAddressSuggestions,
  type AddressSuggestion,
  type AiDetectionResponse,
  type CreateIncidentInput,
  type Severity,
} from "@/lib/api";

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

const categoryLabels: Record<(typeof categories)[number], string> = {
  pothole: "Ổ gà, mặt đường hỏng",
  flood: "Ngập nước",
  garbage: "Rác thải",
  broken_infra: "Hạ tầng hư hỏng",
  traffic: "Giao thông bất thường",
  pollution: "Ô nhiễm",
  other: "Khác",
};

const severityLabels: Record<Severity, string> = {
  LOW: "Thấp",
  MEDIUM: "Trung bình",
  HIGH: "Cao",
  CRITICAL: "Khẩn cấp",
};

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

  // Allow short house-number / alley patterns like "91" or "508/91".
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
    if (distanceKm <= 2) {
      rank += 110;
    } else if (distanceKm <= 5) {
      rank += 80;
    } else if (distanceKm <= 15) {
      rank += 48;
    } else if (distanceKm <= 40) {
      rank += 24;
    } else if (distanceKm <= 80) {
      rank += 10;
    } else {
      rank -= Math.min(30, Math.floor(distanceKm / 20));
    }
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
  if (distanceKm === null) {
    return null;
  }

  if (distanceKm < 1) {
    return `Cách bạn ${Math.round(distanceKm * 1000)} m`;
  }

  return `Cách bạn ${distanceKm.toFixed(distanceKm < 10 ? 1 : 0)} km`;
}

function buildVietnameseAiSummary(detection: AiDetectionResponse): string {
  return `AI gợi ý sự cố "${categoryLabels[detection.category as keyof typeof categoryLabels] ?? detection.category}", mức độ ${severityLabels[detection.severity]}, độ tin cậy ${Math.round(detection.confidence * 100)}%.`;
}

export default function ReportPage() {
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

  const selectedCategoryLabel = useMemo(
    () => categoryLabels[state.category as keyof typeof categoryLabels] ?? state.category,
    [state.category],
  );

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
            if (!active) {
              return;
            }

            setLocationBias({
              latitude: Number(position.coords.latitude.toFixed(7)),
              longitude: Number(position.coords.longitude.toFixed(7)),
            });
          },
          () => {},
          {
            enableHighAccuracy: true,
            maximumAge: 300_000,
            timeout: 8_000,
          },
        );
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const query = state.address.trim();
    if (!canSearchAddressQuery(query)) {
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
            if (right.rank !== left.rank) {
              return right.rank - left.rank;
            }

            if (left.distanceKm !== null && right.distanceKm !== null) {
              return left.distanceKm - right.distanceKm;
            }

            return left.displayName.localeCompare(right.displayName);
          });

        const seen = new Set<string>();
        setAddressSuggestions(
          rankedSuggestions.filter((item) => {
            const key = `${normalizeSearchText(item.displayName)}:${item.latitude.toFixed(4)}:${item.longitude.toFixed(4)}`;
            if (seen.has(key)) {
              return false;
            }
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
    }, 550);

    return () => window.clearTimeout(timeoutId);
  }, [locationBias, state.address, state.district]);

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

  function getImageSizeError(file: File | null): string | null {
    if (!file) {
      return null;
    }

    if (file.size > MAX_REPORT_IMAGE_BYTES) {
      return "Ảnh vượt quá giới hạn 16 MB. Vui lòng chọn ảnh nhỏ hơn.";
    }

    return null;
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
          setState((current) => ({
            ...current,
            latitude,
            longitude,
            locating: false,
            locationError: "Đã lấy được tọa độ, nhưng chưa trả được địa chỉ. Bạn có thể nhập tay rồi chọn gợi ý.",
          }));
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
      {
        enableHighAccuracy: true,
        maximumAge: 60_000,
        timeout: 12_000,
      },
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

    const imageSizeError = getImageSizeError(state.imageFile);
    if (imageSizeError) {
      setState((current) => ({
        ...current,
        aiError: imageSizeError,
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

    if (resolvedAddress !== state.address.trim()) {
      setState((current) => ({
        ...current,
        error: "Địa chỉ hiện chưa được định vị chính xác. Hãy chọn một gợi ý địa chỉ hoặc bấm 'Dùng vị trí hiện tại' trước khi gửi.",
        success: null,
      }));
      return;
    }

    const imageSizeError = getImageSizeError(state.imageFile);
    if (imageSizeError) {
      setState((current) => ({
        ...current,
        error: imageSizeError,
        success: null,
      }));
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
        },
        token,
      );
      setState((current) => ({
        ...current,
        title: "",
        description: "",
        district: "",
        address: "",
        imageFile: null,
        aiDetection: null,
        aiError: null,
        error: null,
        success: `Đã gửi thành công báo cáo: ${incident.title}.`,
        loading: false,
      }));
      setResolvedAddress(null);
    } catch (error) {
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
      title="Báo cáo sự cố"
      subtitle="Chụp ảnh, để AI gợi ý phân loại, xác nhận vị trí và gửi báo cáo đến hệ thống xử lý đô thị."
    >
      {state.error ? (
        <section className="rounded-2xl border border-[rgba(255,113,98,0.35)] bg-[rgba(255,113,98,0.12)] px-4 py-3 text-sm text-foreground">
          {state.error}
        </section>
      ) : null}
      {state.success ? (
        <section className="rounded-2xl border border-[rgba(16,185,129,0.35)] bg-[rgba(16,185,129,0.12)] px-4 py-3 text-sm text-foreground">
          {state.success}
        </section>
      ) : null}

      <section className="grid gap-5 lg:grid-cols-12">
        <article className="panel rounded-3xl p-6 lg:col-span-7">
          <h2 className="headline text-2xl font-bold">AI hỗ trợ nhận diện sự cố</h2>
          <div className="mt-4 rounded-2xl border border-dashed border-outline-variant/55 bg-surface-high p-6">
            <p className="headline text-xl text-foreground">Tải ảnh hiện trường</p>
            <p className="mt-2 text-sm text-text-secondary">
              Hệ thống YOLO sẽ gợi ý loại sự cố và mức độ ưu tiên trước khi bạn gửi báo cáo.
            </p>
            <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_auto]">
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="w-full rounded-xl border border-outline-variant/40 bg-surface-card px-3 py-2 text-sm"
                onChange={(event) =>
                  setState((current) => {
                    const nextFile = event.target.files?.[0] ?? null;
                    const imageSizeError = getImageSizeError(nextFile);

                    return {
                      ...current,
                      imageFile: imageSizeError ? null : nextFile,
                      aiDetection: null,
                      aiError: imageSizeError,
                      error: imageSizeError ?? current.error,
                    };
                  })
                }
              />
              <button
                type="button"
                onClick={() => {
                  void handleDetectImage();
                }}
                disabled={state.aiLoading}
                className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-black transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {state.aiLoading ? "Đang phân tích..." : "Phân tích AI"}
              </button>
            </div>
            {state.imageFile ? (
              <p className="mt-3 text-sm text-text-secondary">Ảnh đã chọn: {state.imageFile.name}</p>
            ) : null}
            {state.aiError ? (
              <p className="mt-3 text-sm text-tertiary">{state.aiError}</p>
            ) : null}
            {state.aiDetection ? (
              <div className="mt-4 rounded-2xl border border-primary/30 bg-[rgba(133,173,255,0.12)] p-4">
                <p className="text-sm font-semibold text-primary">
                  {buildVietnameseAiSummary(state.aiDetection)}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <span className="rounded-full bg-surface-low px-3 py-1 text-xs uppercase tracking-[0.14em]">
                    {categoryLabels[state.aiDetection.category as keyof typeof categoryLabels] ?? state.aiDetection.category}
                  </span>
                  <span className="rounded-full bg-surface-low px-3 py-1 text-xs uppercase tracking-[0.14em]">
                    {severityLabels[state.aiDetection.severity]}
                  </span>
                  <span className="rounded-full bg-surface-low px-3 py-1 text-xs uppercase tracking-[0.14em]">
                    Độ tin cậy {Math.round(state.aiDetection.confidence * 100)}%
                  </span>
                </div>
              </div>
            ) : null}
            <div className="mt-4 inline-flex rounded-full bg-[rgba(133,173,255,0.18)] px-3 py-1 text-xs font-bold uppercase tracking-[0.16em] text-primary">
              Nhóm sự cố đang chọn: {selectedCategoryLabel}
            </div>
          </div>

          <div className="mt-6">
            <p className="text-xs uppercase tracking-[0.16em] text-text-secondary">Loại sự cố</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {categories.map((item) => (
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
                    state.category === item
                      ? "rounded-xl border border-primary/70 bg-[rgba(133,173,255,0.16)] px-3 py-2 text-left text-sm font-semibold text-primary"
                      : "rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2 text-left text-sm transition hover:border-primary/70"
                  }
                >
                  {categoryLabels[item]}
                </button>
              ))}
            </div>
          </div>
        </article>

        <article className="panel rounded-3xl p-6 lg:col-span-5">
          <h2 className="headline text-2xl font-bold">Thông tin báo cáo</h2>
          <form className="mt-4 space-y-4" onSubmit={handleSubmit}>
            <div>
              <label className="text-sm text-text-secondary">Tiêu đề</label>
              <input
                className="mt-2 w-full rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2"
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
              <label className="text-sm text-text-secondary">Mô tả chi tiết</label>
              <textarea
                rows={4}
                className="mt-2 w-full rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2"
                placeholder="Mô tả tình trạng, mức ảnh hưởng, thời điểm xảy ra..."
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
              <label className="text-sm text-text-secondary">Mức độ ưu tiên</label>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {severities.map((level) => (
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
                      state.severity === level
                        ? "rounded-xl border border-primary/70 bg-[rgba(133,173,255,0.16)] px-3 py-2 text-sm font-semibold text-primary"
                        : "rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2 text-sm"
                    }
                  >
                    {severityLabels[level]}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="text-sm text-text-secondary">Khu vực</label>
              <input
                className="mt-2 w-full rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2"
                placeholder="Phường, quận, thành phố"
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
              <label className="text-sm text-text-secondary">Địa chỉ cụ thể</label>
              <div className="relative mt-2">
                <input
                  className="w-full rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2"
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
                  <div className="absolute left-0 right-0 top-[calc(100%+0.5rem)] z-20 overflow-hidden rounded-2xl border border-outline-variant/40 bg-[#111318] shadow-2xl">
                    {addressSearchLoading ? (
                      <div className="px-3 py-3 text-sm text-text-secondary">
                        Đang tìm gợi ý địa chỉ...
                      </div>
                    ) : null}
                    {!addressSearchLoading && addressSearchError ? (
                      <div className="px-3 py-3 text-sm text-tertiary">{addressSearchError}</div>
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
                        className="block w-full border-b border-outline-variant/20 px-3 py-3 text-left transition hover:bg-white/5 last:border-b-0"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <p className="text-sm text-foreground">{suggestion.displayName}</p>
                          {suggestion.distanceKm !== null ? (
                            <span className="shrink-0 rounded-full bg-[rgba(133,173,255,0.14)] px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary">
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
              <p className="mt-2 text-xs text-text-secondary">
                Hãy nhập tên đường, phường, quận hoặc mốc để nhận gợi ý. Hệ thống sẽ tự ghép thêm khu vực bạn nhập và ngữ cảnh Việt Nam để tìm chính xác hơn.
              </p>
              <p className="mt-1 text-xs text-text-secondary">
                Với địa chỉ ngắn như số nhà hoặc ngách, hãy chọn lại một gợi ý sau khi nhập để hệ thống lấy đúng tọa độ đánh dấu trên bản đồ.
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
                  className="w-full rounded-xl border border-primary/40 bg-[rgba(133,173,255,0.12)] px-4 py-3 text-sm font-semibold text-primary transition hover:border-primary/70 disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {state.locating ? "Đang lấy vị trí hiện tại..." : "Dùng vị trí hiện tại"}
                </button>
                {state.locationError ? (
                  <p className="mt-2 text-sm text-tertiary">{state.locationError}</p>
                ) : null}
              </div>
              <div>
                <label className="text-sm text-text-secondary">Vĩ độ</label>
                <input
                  type="number"
                  step="0.0000001"
                  className="mt-2 w-full rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2"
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
                <label className="text-sm text-text-secondary">Kinh độ</label>
                <input
                  type="number"
                  step="0.0000001"
                  className="mt-2 w-full rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2"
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
              className="w-full rounded-xl bg-linear-to-r from-primary to-primary-dim px-4 py-3 font-semibold text-[#00183f]"
            >
              {state.loading ? "Đang gửi báo cáo..." : "Gửi báo cáo"}
            </button>
          </form>
        </article>
      </section>
    </StudentShell>
  );
}

