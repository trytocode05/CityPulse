import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  checkDuplicates,
  createIncident,
  detectIncidentImage,
  isOfflineOrNetworkError,
  voteIncident,
  type AiDetectionResponse,
  type AuthSession,
  type CreateIncidentInput,
  type Incident,
  type Severity,
} from "../api/client";
import { DetectionImagePreview } from "../components/DetectionImagePreview";
import {
  clearDraft,
  enqueuePendingReport,
  listPendingReports,
  loadDraft,
  removePendingReport,
  saveDraft,
  syncPendingReports,
  type PendingReport,
} from "../storage/offlineQueue";
import {
  CATEGORY_LABELS,
  INCIDENT_CATEGORIES,
  INCIDENT_SEVERITIES,
  SEVERITY_LABELS,
  formatCategoryLabel,
  formatDateVi,
  formatDistanceVi,
  formatStatusLabel,
  normalizeCategory,
  type IncidentCategory,
} from "../utils/localization";

type SelectedImage = {
  uri: string;
  name: string;
  type: string;
  width?: number | null;
  height?: number | null;
};

type ReportDraft = {
  title: string;
  description: string;
  category: IncidentCategory;
  severity: Severity;
  district: string;
  address: string;
  latitude: string;
  longitude: string;
  image: SelectedImage | null;
};

const EMPTY_DRAFT: ReportDraft = {
  title: "",
  description: "",
  category: "pothole",
  severity: "MEDIUM",
  district: "",
  address: "",
  latitude: "",
  longitude: "",
  image: null,
};

function buildDetectionSummary(detection: AiDetectionResponse): string {
  const categoryLabel = CATEGORY_LABELS[normalizeCategory(detection.category)];
  const confidence = Math.round(detection.confidence * 100);
  return `AI gợi ý nhóm "${categoryLabel}", mức độ ${SEVERITY_LABELS[detection.severity].toLowerCase()}, độ tin cậy ${confidence}%.`;
}

async function compressPickedImage(asset: ImagePicker.ImagePickerAsset): Promise<SelectedImage> {
  const baseName = (asset.fileName ?? `su-co-${Date.now()}.jpg`).replace(/\.[^.]+$/, ".jpg");
  try {
    const actions =
      asset.width && asset.width > 1280 ? [{ resize: { width: 1280 } }] : [];
    const result = await manipulateAsync(asset.uri, actions, {
      compress: 0.72,
      format: SaveFormat.JPEG,
    });
    return {
      uri: result.uri,
      name: baseName,
      type: "image/jpeg",
      width: result.width,
      height: result.height,
    };
  } catch {
    return {
      uri: asset.uri,
      name: asset.fileName ?? `su-co-${Date.now()}.jpg`,
      type: asset.mimeType ?? "image/jpeg",
      width: asset.width ?? null,
      height: asset.height ?? null,
    };
  }
}

function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function ReportScreen({
  session,
  onSubmitted,
  onPendingCountChange,
}: {
  session: AuthSession;
  onSubmitted?: () => void;
  onPendingCountChange?: (count: number) => void;
}) {
  const [title, setTitle] = useState(EMPTY_DRAFT.title);
  const [description, setDescription] = useState(EMPTY_DRAFT.description);
  const [category, setCategory] = useState<IncidentCategory>(EMPTY_DRAFT.category);
  const [severity, setSeverity] = useState<Severity>(EMPTY_DRAFT.severity);
  const [district, setDistrict] = useState(EMPTY_DRAFT.district);
  const [address, setAddress] = useState(EMPTY_DRAFT.address);
  const [latitude, setLatitude] = useState(EMPTY_DRAFT.latitude);
  const [longitude, setLongitude] = useState(EMPTY_DRAFT.longitude);
  const [image, setImage] = useState<SelectedImage | null>(EMPTY_DRAFT.image);
  const [aiDetection, setAiDetection] = useState<AiDetectionResponse | null>(null);
  const [loadingDetect, setLoadingDetect] = useState(false);
  const [loadingSubmit, setLoadingSubmit] = useState(false);
  const [loadingLocation, setLoadingLocation] = useState(false);
  const [checkingDuplicates, setCheckingDuplicates] = useState(false);
  const [duplicates, setDuplicates] = useState<Incident[]>([]);
  const [confirmingDuplicateId, setConfirmingDuplicateId] = useState<string | null>(null);
  const [duplicateAcknowledged, setDuplicateAcknowledged] = useState(false);
  const [pendingReports, setPendingReports] = useState<PendingReport[]>([]);
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const restoredDraftRef = useRef(false);

  async function refreshPendingQueue(): Promise<void> {
    const items = await listPendingReports();
    setPendingReports(items);
    onPendingCountChange?.(items.length);
  }

  useEffect(() => {
    void refreshPendingQueue();
    loadDraft<ReportDraft>().then((draft) => {
      if (!draft) {
        restoredDraftRef.current = true;
        return;
      }

      setTitle(draft.title ?? "");
      setDescription(draft.description ?? "");
      setCategory(normalizeCategory(draft.category));
      setSeverity(draft.severity ?? "MEDIUM");
      setDistrict(draft.district ?? "");
      setAddress(draft.address ?? "");
      setLatitude(draft.latitude ?? "");
      setLongitude(draft.longitude ?? "");
      setImage(draft.image ?? null);
      setMessage("Đã khôi phục bản nháp chưa gửi trên thiết bị.");
      restoredDraftRef.current = true;
    });
  }, []);

  useEffect(() => {
    if (!restoredDraftRef.current) {
      return;
    }

    const draft: ReportDraft = {
      title,
      description,
      category,
      severity,
      district,
      address,
      latitude,
      longitude,
      image,
    };

    const hasContent =
      Object.values({
        title,
        description,
        district,
        address,
        latitude,
        longitude,
      }).some((value) => value.trim().length > 0) || image !== null;

    if (!hasContent) {
      void clearDraft();
      return;
    }

    void saveDraft(draft);
  }, [address, category, description, district, image, latitude, longitude, severity, title]);

  async function runDuplicateLookup(
    latValue: number,
    lngValue: number,
    nextCategory: string,
  ): Promise<Incident[]> {
    if (!Number.isFinite(latValue) || !Number.isFinite(lngValue)) {
      return [];
    }
    try {
      setCheckingDuplicates(true);
      const found = await checkDuplicates(latValue, lngValue, nextCategory, 150);
      setDuplicates(found);
      return found;
    } catch {
      return [];
    } finally {
      setCheckingDuplicates(false);
    }
  }

  async function analyzeImage(
    nextImage: SelectedImage,
    source: "auto" | "manual",
  ): Promise<void> {
    try {
      setLoadingDetect(true);
      setError(null);
      setMessage(source === "auto" ? "Đã chọn ảnh. AI đang phân tích hiện trường..." : null);

      const detection = await detectIncidentImage(nextImage, session.token);
      const nextCategory = normalizeCategory(detection.category);
      const summary = buildDetectionSummary(detection);

      setAiDetection(detection);
      setCategory(nextCategory);
      setSeverity(detection.severity);
      setDescription((current) => current.trim() || summary);
      setTitle((current) => current.trim() || `Phản ánh: ${CATEGORY_LABELS[nextCategory]}`);
      setMessage("AI đã phân tích xong và gợi ý loại sự cố cùng mức độ ưu tiên.");

      const latNum = Number(latitude);
      const lngNum = Number(longitude);
      if (latitude.trim() && longitude.trim() && Number.isFinite(latNum) && Number.isFinite(lngNum)) {
        void runDuplicateLookup(latNum, lngNum, nextCategory);
      }
    } catch (nextError) {
      setError(
        nextError instanceof Error
          ? nextError.message
          : "Không thể phân tích ảnh bằng AI lúc này.",
      );
      if (source === "auto") {
        setMessage("Đã lưu ảnh vào bản nháp. Bạn vẫn có thể điền thông tin thủ công.");
      }
    } finally {
      setLoadingDetect(false);
    }
  }

  async function takePhoto(): Promise<void> {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setError("Cần cấp quyền máy ảnh để chụp ảnh hiện trường.");
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images"],
      quality: 0.7,
    });
    if (result.canceled || !result.assets[0]) {
      return;
    }

    const nextImage = await compressPickedImage(result.assets[0]);
    setImage(nextImage);
    setAiDetection(null);
    setError(null);
    setMessage(null);
    await analyzeImage(nextImage, "auto");
  }

  async function pickFromLibrary(): Promise<void> {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError("Cần cấp quyền thư viện ảnh để đính kèm hình ảnh.");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.7,
    });
    if (result.canceled || !result.assets[0]) {
      return;
    }

    const nextImage = await compressPickedImage(result.assets[0]);
    setImage(nextImage);
    setAiDetection(null);
    setError(null);
    setMessage(null);
    await analyzeImage(nextImage, "auto");
  }

  async function useCurrentLocation(): Promise<void> {
    try {
      setLoadingLocation(true);
      setError(null);
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setError("Cần cấp quyền vị trí để gắn tọa độ chính xác cho phản ánh.");
        return;
      }

      const coords = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Highest,
      });
      const nextLat = coords.coords.latitude.toFixed(7);
      const nextLng = coords.coords.longitude.toFixed(7);
      setLatitude(nextLat);
      setLongitude(nextLng);
      setDuplicateAcknowledged(false);

      try {
        const reverse = await Location.reverseGeocodeAsync({
          latitude: coords.coords.latitude,
          longitude: coords.coords.longitude,
        });
        const top = reverse[0];
        if (top) {
          const districtValue = top.district || top.subregion || top.city || top.region || district;
          const addressValue = [top.name, top.street, top.district, top.city]
            .filter(Boolean)
            .join(", ");
          setDistrict((current) => current || districtValue || "");
          setAddress((current) => current || addressValue || "");
        }
      } catch {
        // Bỏ qua nếu thiết bị không thể reverse geocode khi ngoại tuyến.
      }

      setMessage("Đã gắn tọa độ hiện tại vào bản nháp phản ánh.");
      void runDuplicateLookup(coords.coords.latitude, coords.coords.longitude, category);
    } catch (nextError) {
      setError(
        nextError instanceof Error ? nextError.message : "Không thể lấy vị trí hiện tại.",
      );
    } finally {
      setLoadingLocation(false);
    }
  }

  async function runDetection(): Promise<void> {
    if (!image) {
      setError("Vui lòng chụp hoặc chọn ảnh trước khi chạy phân tích AI.");
      return;
    }

    await analyzeImage(image, "manual");
  }

  async function clearDraftForm(): Promise<void> {
    setTitle(EMPTY_DRAFT.title);
    setDescription(EMPTY_DRAFT.description);
    setCategory(EMPTY_DRAFT.category);
    setSeverity(EMPTY_DRAFT.severity);
    setDistrict(EMPTY_DRAFT.district);
    setAddress(EMPTY_DRAFT.address);
    setLatitude(EMPTY_DRAFT.latitude);
    setLongitude(EMPTY_DRAFT.longitude);
    setImage(EMPTY_DRAFT.image);
    setAiDetection(null);
    setDuplicates([]);
    setDuplicateAcknowledged(false);
    setError(null);
    setMessage("Đã xóa bản nháp trên thiết bị.");
    await clearDraft();
  }

  async function handleConfirmExistingDuplicate(dup: Incident): Promise<void> {
    try {
      setConfirmingDuplicateId(dup.id);
      setError(null);
      const result = await voteIncident(dup.id, session.token);
      await clearDraft();
      setAiDetection(null);
      setImage(null);
      setTitle("");
      setDescription("");
      setDuplicates([]);
      setDuplicateAcknowledged(false);
      setMessage(
        `Đã xác nhận sự cố có sẵn "${dup.title}" (tổng ${result.votes} lượt ủng hộ). Cảm ơn bạn đã chung tay giảm báo cáo trùng lặp!`,
      );
      onSubmitted?.();
    } catch (nextError) {
      setError(
        nextError instanceof Error
          ? nextError.message
          : "Không thể xác nhận sự cố có sẵn lúc này.",
      );
    } finally {
      setConfirmingDuplicateId(null);
    }
  }

  async function handleSyncPendingNow(): Promise<void> {
    try {
      setSyncingQueue(true);
      setError(null);
      const result = await syncPendingReports(session.token);
      await refreshPendingQueue();
      if (result.authExpired) {
        setError(result.message);
      } else {
        setMessage(result.message);
      }
      if (result.syncedCount > 0) {
        onSubmitted?.();
      }
    } finally {
      setSyncingQueue(false);
    }
  }

  async function handleRemovePending(id: string): Promise<void> {
    await removePendingReport(id);
    await refreshPendingQueue();
  }

  async function submitReport(): Promise<void> {
    if (!title.trim() || !description.trim() || !district.trim() || !address.trim()) {
      setError("Vui lòng nhập đầy đủ tiêu đề, mô tả, quận/huyện và địa chỉ trước khi gửi.");
      return;
    }

    const latNum = Number(latitude);
    const lngNum = Number(longitude);
    if (!latitude.trim() || !longitude.trim() || !Number.isFinite(latNum) || !Number.isFinite(lngNum)) {
      setError("Vui lòng lấy vị trí hiện tại hoặc nhập tọa độ hợp lệ.");
      return;
    }

    if (!duplicateAcknowledged) {
      const foundDuplicates =
        duplicates.length > 0 ? duplicates : await runDuplicateLookup(latNum, lngNum, category);
      if (foundDuplicates.length > 0) {
        setError(
          `Phát hiện ${foundDuplicates.length} sự cố tương tự gần đây (trong bán kính 150 m). Bạn có thể bấm "Xác nhận sự cố có sẵn" bên dưới hoặc bấm "Vẫn gửi báo cáo mới".`,
        );
        return;
      }
    }

    const payload: CreateIncidentInput = {
      title: title.trim(),
      description: description.trim(),
      category,
      severity,
      district: district.trim(),
      address: address.trim(),
      latitude: latNum,
      longitude: lngNum,
      image,
      aiCategory: aiDetection?.category ?? null,
      aiSeverity: aiDetection?.severity ?? null,
      aiConfidence: aiDetection?.confidence ?? null,
      aiDetectionsJson: aiDetection?.detections ? JSON.stringify(aiDetection.detections) : null,
      imageWidth: aiDetection?.imageWidth ?? image?.width ?? null,
      imageHeight: aiDetection?.imageHeight ?? image?.height ?? null,
    };

    try {
      setLoadingSubmit(true);
      setError(null);
      setMessage(null);
      const incident = await createIncident(payload, session.token);
      await clearDraft();
      setAiDetection(null);
      setImage(null);
      setTitle("");
      setDescription("");
      setDistrict("");
      setAddress("");
      setLatitude("");
      setLongitude("");
      setDuplicates([]);
      setDuplicateAcknowledged(false);
      setMessage(`Gửi phản ánh thành công: "${incident.title}".`);
      onSubmitted?.();
    } catch (nextError) {
      if (isOfflineOrNetworkError(nextError)) {
        await enqueuePendingReport(
          payload,
          nextError instanceof Error ? nextError.message : "Mất kết nối mạng",
        );
        await clearDraft();
        await refreshPendingQueue();
        setAiDetection(null);
        setImage(null);
        setTitle("");
        setDescription("");
        setDuplicates([]);
        setDuplicateAcknowledged(false);
        setError(null);
        setMessage(
          "Không thể kết nối máy chủ. Báo cáo đã được lưu an toàn vào hàng đợi ngoại tuyến và sẽ gửi lại khi bạn bấm \"Đồng bộ ngay\" hoặc có mạng ổn định.",
        );
      } else {
        setError(
          nextError instanceof Error
            ? nextError.message
            : "Không thể gửi phản ánh lúc này.",
        );
      }
    } finally {
      setLoadingSubmit(false);
    }
  }

  const parsedLat = Number(latitude);
  const parsedLng = Number(longitude);

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {pendingReports.length > 0 ? (
        <View style={styles.offlineCard}>
          <View style={styles.offlineHeader}>
            <View style={styles.offlineTitleWrap}>
              <Text style={styles.offlineTitle}>
                Hàng đợi ngoại tuyến ({pendingReports.length} báo cáo)
              </Text>
              <Text style={styles.offlineSubtext}>
                Các phản ánh chưa gửi được sẽ được lưu cục bộ trên máy.
              </Text>
            </View>
            <Pressable
              style={[styles.syncNowButton, syncingQueue ? styles.buttonDisabled : null]}
              onPress={() => void handleSyncPendingNow()}
              disabled={syncingQueue}
            >
              {syncingQueue ? (
                <ActivityIndicator color="#ffffff" size="small" />
              ) : (
                <Text style={styles.syncNowText}>Đồng bộ ngay</Text>
              )}
            </Pressable>
          </View>

          {pendingReports.map((item) => (
            <View key={item.id} style={styles.pendingItem}>
              <View style={styles.pendingItemText}>
                <Text style={styles.pendingTitle}>{item.payload.title}</Text>
                <Text style={styles.helperText}>
                  {formatCategoryLabel(item.payload.category)} • {formatDateVi(item.createdAt)}
                </Text>
                {item.lastError ? <Text style={styles.pendingError}>{item.lastError}</Text> : null}
              </View>
              <Pressable onPress={() => void handleRemovePending(item.id)}>
                <Text style={styles.removePendingText}>Xóa</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Ảnh hiện trường</Text>
        <Text style={styles.sectionCopy}>
          Chụp hoặc chọn ảnh từ thư viện. Hệ thống tự nén ảnh tối ưu băng thông và dùng AI gợi ý
          nhóm sự cố cùng vùng khoanh nhận diện.
        </Text>

        <View style={styles.buttonRow}>
          <ActionButton label="Chụp ảnh" onPress={() => void takePhoto()} />
          <ActionButton label="Chọn từ thư viện" onPress={() => void pickFromLibrary()} />
        </View>

        {image ? (
          <DetectionImagePreview
            uri={image.uri}
            detections={aiDetection?.detections ?? []}
            imageWidth={aiDetection?.imageWidth ?? image.width}
            imageHeight={aiDetection?.imageHeight ?? image.height}
            height={220}
          />
        ) : null}
        {image ? (
          <Text style={styles.helperText}>
            Tệp ảnh: {image.name}
            {image.width && image.height ? ` (${image.width}×${image.height})` : ""}
          </Text>
        ) : null}

        {image ? (
          <ActionButton
            label={loadingDetect ? "Đang phân tích AI..." : "Phân tích lại bằng AI"}
            onPress={() => void runDetection()}
            disabled={loadingDetect}
            primary
          />
        ) : null}

        {aiDetection ? (
          <View style={styles.detectBox}>
            <Text style={styles.detectTitle}>{buildDetectionSummary(aiDetection)}</Text>
            <Text style={styles.helperText}>
              {CATEGORY_LABELS[normalizeCategory(aiDetection.category)]} •{" "}
              {SEVERITY_LABELS[aiDetection.severity]} • Độ tin cậy{" "}
              {Math.round(aiDetection.confidence * 100)}%
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Thông tin chi tiết phản ánh</Text>

        <TextInput
          style={styles.input}
          value={title}
          onChangeText={setTitle}
          placeholder="Tiêu đề sự cố (ví dụ: Ổ gà lớn trước số nhà 45...)"
          placeholderTextColor="#98a2b3"
        />
        <TextInput
          style={[styles.input, styles.textArea]}
          value={description}
          onChangeText={setDescription}
          placeholder="Mô tả chi tiết tình trạng hiện trường và mức độ ảnh hưởng..."
          placeholderTextColor="#98a2b3"
          multiline
        />

        <Text style={styles.label}>Loại sự cố</Text>
        <View style={styles.chipWrap}>
          {INCIDENT_CATEGORIES.map((item) => (
            <Chip
              key={item}
              label={CATEGORY_LABELS[item]}
              active={category === item}
              onPress={() => {
                setCategory(item);
                setDuplicateAcknowledged(false);
              }}
            />
          ))}
        </View>

        <Text style={styles.label}>Mức độ ưu tiên</Text>
        <View style={styles.chipWrap}>
          {INCIDENT_SEVERITIES.map((item) => (
            <Chip
              key={item}
              label={SEVERITY_LABELS[item]}
              active={severity === item}
              onPress={() => setSeverity(item)}
            />
          ))}
        </View>

        <TextInput
          style={styles.input}
          value={district}
          onChangeText={setDistrict}
          placeholder="Quận / Huyện / Phường"
          placeholderTextColor="#98a2b3"
        />
        <TextInput
          style={styles.input}
          value={address}
          onChangeText={setAddress}
          placeholder="Số nhà, tên đường hoặc điểm mốc gần nhất"
          placeholderTextColor="#98a2b3"
        />

        <View style={styles.buttonRow}>
          <ActionButton
            label={loadingLocation ? "Đang định vị..." : "Lấy vị trí hiện tại"}
            onPress={() => void useCurrentLocation()}
            disabled={loadingLocation}
          />
          <ActionButton
            label={checkingDuplicates ? "Đang kiểm tra..." : "Kiểm tra trùng lặp"}
            onPress={() => void runDuplicateLookup(parsedLat, parsedLng, category)}
            disabled={
              checkingDuplicates ||
              !latitude.trim() ||
              !longitude.trim() ||
              !Number.isFinite(parsedLat) ||
              !Number.isFinite(parsedLng)
            }
          />
        </View>

        <View style={styles.coordRow}>
          <TextInput
            style={[styles.input, styles.coordInput]}
            value={latitude}
            onChangeText={(value) => {
              setLatitude(value);
              setDuplicateAcknowledged(false);
            }}
            placeholder="Vĩ độ (Latitude)"
            placeholderTextColor="#98a2b3"
            keyboardType="numeric"
          />
          <TextInput
            style={[styles.input, styles.coordInput]}
            value={longitude}
            onChangeText={(value) => {
              setLongitude(value);
              setDuplicateAcknowledged(false);
            }}
            placeholder="Kinh độ (Longitude)"
            placeholderTextColor="#98a2b3"
            keyboardType="numeric"
          />
        </View>

        {duplicates.length > 0 ? (
          <View style={styles.duplicateBox}>
            <Text style={styles.duplicateTitle}>
              Cảnh báo trùng lặp: Có {duplicates.length} sự cố đang mở gần vị trí này
            </Text>
            <Text style={styles.duplicateSubtitle}>
              Thay vì tạo báo cáo mới, bạn có thể xác nhận sự cố đã có để tăng độ ưu tiên:
            </Text>
            {duplicates.slice(0, 3).map((dup) => {
              const distText =
                Number.isFinite(parsedLat) && Number.isFinite(parsedLng)
                  ? formatDistanceVi(
                      haversineDistanceKm(parsedLat, parsedLng, dup.latitude, dup.longitude),
                    )
                  : "";
              return (
                <View key={dup.id} style={styles.duplicateItem}>
                  <Text style={styles.duplicateItemTitle}>{dup.title}</Text>
                  <Text style={styles.helperText}>
                    {formatCategoryLabel(dup.category)} • {formatStatusLabel(dup.status)} •{" "}
                    {dup.votes} lượt ủng hộ{distText ? ` • ${distText}` : ""}
                  </Text>
                  <Pressable
                    style={[
                      styles.confirmDupButton,
                      confirmingDuplicateId === dup.id ? styles.buttonDisabled : null,
                    ]}
                    onPress={() => void handleConfirmExistingDuplicate(dup)}
                    disabled={confirmingDuplicateId !== null}
                  >
                    <Text style={styles.confirmDupText}>
                      {confirmingDuplicateId === dup.id
                        ? "Đang xác nhận..."
                        : "Xác nhận sự cố có sẵn (+1)"}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
            <Pressable
              style={styles.ignoreDupButton}
              onPress={() => {
                setDuplicateAcknowledged(true);
                setError(null);
              }}
            >
              <Text style={styles.ignoreDupText}>
                {duplicateAcknowledged
                  ? "Đã xác nhận đây là sự cố khác — bấm Gửi báo cáo để tiếp tục"
                  : "Đây là sự cố khác — Vẫn gửi báo cáo mới"}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {error ? <Banner tone="error" message={error} /> : null}
        {message ? <Banner tone="success" message={message} /> : null}

        <View style={styles.buttonRow}>
          <ActionButton label="Xóa bản nháp" onPress={() => void clearDraftForm()} />
          <Pressable
            style={[styles.submitButton, loadingSubmit ? styles.buttonDisabled : null]}
            onPress={() => void submitReport()}
            disabled={loadingSubmit}
          >
            {loadingSubmit ? (
              <ActivityIndicator color="#fcfcfd" />
            ) : (
              <Text style={styles.submitButtonText}>Gửi phản ánh</Text>
            )}
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

function ActionButton({
  label,
  onPress,
  disabled,
  primary,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  primary?: boolean;
}) {
  return (
    <Pressable
      style={[
        styles.actionButton,
        primary ? styles.actionButtonPrimary : null,
        disabled ? styles.buttonDisabled : null,
      ]}
      onPress={onPress}
      disabled={disabled}
    >
      <Text style={[styles.actionButtonText, primary ? styles.actionButtonTextPrimary : null]}>
        {label}
      </Text>
    </Pressable>
  );
}

function Chip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable style={[styles.chip, active ? styles.chipActive : null]} onPress={onPress}>
      <Text style={[styles.chipText, active ? styles.chipTextActive : null]}>{label}</Text>
    </Pressable>
  );
}

function Banner({ tone, message }: { tone: "error" | "success"; message: string }) {
  return (
    <View style={[styles.banner, tone === "error" ? styles.bannerError : styles.bannerSuccess]}>
      <Text style={styles.bannerText}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: 20,
    gap: 16,
  },
  offlineCard: {
    backgroundColor: "#fffbeb",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#fde68a",
    padding: 14,
    gap: 10,
  },
  offlineHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  offlineTitleWrap: {
    flex: 1,
    gap: 2,
  },
  offlineTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: "#92400e",
  },
  offlineSubtext: {
    fontSize: 12,
    color: "#78350f",
  },
  syncNowButton: {
    backgroundColor: "#d97706",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  syncNowText: {
    color: "#ffffff",
    fontWeight: "800",
    fontSize: 13,
  },
  pendingItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    backgroundColor: "#ffffff",
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: "#fef3c7",
  },
  pendingItemText: {
    flex: 1,
    gap: 2,
  },
  pendingTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#1e293b",
  },
  pendingError: {
    fontSize: 12,
    color: "#b45309",
  },
  removePendingText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#dc2626",
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#e4e7ec",
    padding: 16,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 19,
    lineHeight: 25,
    fontWeight: "800",
    color: "#101828",
  },
  sectionCopy: {
    fontSize: 14,
    lineHeight: 20,
    color: "#475467",
  },
  buttonRow: {
    flexDirection: "row",
    gap: 10,
  },
  actionButton: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#d0d5dd",
  },
  actionButtonPrimary: {
    backgroundColor: "#0f766e",
    borderColor: "#0f766e",
  },
  actionButtonText: {
    color: "#344054",
    fontWeight: "800",
    textAlign: "center",
    fontSize: 14,
  },
  actionButtonTextPrimary: {
    color: "#fcfcfd",
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  helperText: {
    fontSize: 13,
    color: "#667085",
  },
  detectBox: {
    borderRadius: 16,
    backgroundColor: "#ecfdf3",
    borderWidth: 1,
    borderColor: "#abefc6",
    padding: 12,
    gap: 4,
  },
  detectTitle: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: "700",
    color: "#05603a",
  },
  input: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#d0d5dd",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
    color: "#101828",
  },
  textArea: {
    minHeight: 105,
    textAlignVertical: "top",
  },
  label: {
    fontSize: 13,
    fontWeight: "700",
    color: "#344054",
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d0d5dd",
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "#ffffff",
  },
  chipActive: {
    backgroundColor: "#fff7ed",
    borderColor: "#f59e0b",
  },
  chipText: {
    color: "#475467",
    fontWeight: "700",
    fontSize: 13,
  },
  chipTextActive: {
    color: "#b45309",
  },
  coordRow: {
    flexDirection: "row",
    gap: 10,
  },
  coordInput: {
    flex: 1,
  },
  duplicateBox: {
    borderRadius: 16,
    backgroundColor: "#fff7ed",
    borderWidth: 1,
    borderColor: "#fed7aa",
    padding: 12,
    gap: 10,
  },
  duplicateTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: "#9a3412",
  },
  duplicateSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    color: "#7c2d12",
  },
  duplicateItem: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    padding: 10,
    gap: 6,
    borderWidth: 1,
    borderColor: "#ffedd5",
  },
  duplicateItemTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: "#0f172a",
  },
  confirmDupButton: {
    backgroundColor: "#0f766e",
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: "center",
  },
  confirmDupText: {
    color: "#ffffff",
    fontWeight: "800",
    fontSize: 13,
  },
  ignoreDupButton: {
    paddingVertical: 6,
    alignItems: "center",
  },
  ignoreDupText: {
    color: "#9a3412",
    fontWeight: "700",
    fontSize: 13,
    textDecorationLine: "underline",
  },
  banner: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
  },
  bannerError: {
    backgroundColor: "#fef3f2",
    borderColor: "#fecdca",
  },
  bannerSuccess: {
    backgroundColor: "#ecfdf3",
    borderColor: "#abefc6",
  },
  bannerText: {
    color: "#344054",
    lineHeight: 20,
    fontSize: 14,
  },
  submitButton: {
    flex: 1,
    borderRadius: 16,
    backgroundColor: "#1d4ed8",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 15,
  },
  submitButtonText: {
    color: "#eff6ff",
    fontSize: 16,
    fontWeight: "800",
  },
});
