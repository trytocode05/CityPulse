import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  createIncident,
  detectIncidentImage,
  type AiDetectionResponse,
  type AuthSession,
  type Severity,
} from "../api/client";
import { clearReportDraft, readReportDraft, writeReportDraft } from "../storage/session";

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
  pothole: "Pothole / road damage",
  flood: "Flooding",
  garbage: "Garbage",
  broken_infra: "Broken infrastructure",
  traffic: "Traffic issue",
  pollution: "Pollution",
  other: "Other",
};

const severityLabels: Record<Severity, string> = {
  LOW: "Low",
  MEDIUM: "Medium",
  HIGH: "High",
  CRITICAL: "Critical",
};

type ReportDraft = {
  title: string;
  description: string;
  category: (typeof categories)[number];
  severity: Severity;
  district: string;
  address: string;
  latitude: string;
  longitude: string;
  image: { uri: string; name: string; type: string } | null;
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

function normalizeCategory(value: string): (typeof categories)[number] {
  return categories.includes(value as (typeof categories)[number])
    ? (value as (typeof categories)[number])
    : "other";
}

function buildDetectionSummary(detection: AiDetectionResponse): string {
  const categoryLabel = categoryLabels[normalizeCategory(detection.category)];
  const confidence = Math.round(detection.confidence * 100);
  return `AI suggests ${categoryLabel}, ${severityLabels[detection.severity]} priority, confidence ${confidence}%.`;
}

export function ReportScreen({
  session,
  onSubmitted,
}: {
  session: AuthSession;
  onSubmitted?: () => void;
}) {
  const [title, setTitle] = useState(EMPTY_DRAFT.title);
  const [description, setDescription] = useState(EMPTY_DRAFT.description);
  const [category, setCategory] = useState<(typeof categories)[number]>(EMPTY_DRAFT.category);
  const [severity, setSeverity] = useState<Severity>(EMPTY_DRAFT.severity);
  const [district, setDistrict] = useState(EMPTY_DRAFT.district);
  const [address, setAddress] = useState(EMPTY_DRAFT.address);
  const [latitude, setLatitude] = useState(EMPTY_DRAFT.latitude);
  const [longitude, setLongitude] = useState(EMPTY_DRAFT.longitude);
  const [image, setImage] = useState<{ uri: string; name: string; type: string } | null>(EMPTY_DRAFT.image);
  const [aiDetection, setAiDetection] = useState<AiDetectionResponse | null>(null);
  const [loadingDetect, setLoadingDetect] = useState(false);
  const [loadingSubmit, setLoadingSubmit] = useState(false);
  const [loadingLocation, setLoadingLocation] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const restoredDraftRef = useRef(false);

  useEffect(() => {
    readReportDraft<ReportDraft>().then((draft) => {
      if (!draft) {
        restoredDraftRef.current = true;
        return;
      }

      setTitle(draft.title);
      setDescription(draft.description);
      setCategory(draft.category);
      setSeverity(draft.severity);
      setDistrict(draft.district);
      setAddress(draft.address);
      setLatitude(draft.latitude);
      setLongitude(draft.longitude);
      setImage(draft.image);
      setMessage("Unsaved draft restored on this device.");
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

    const hasContent = Object.values({
      title,
      description,
      district,
      address,
      latitude,
      longitude,
    }).some((value) => value.trim().length > 0) || image !== null;

    if (!hasContent) {
      void clearReportDraft();
      return;
    }

    void writeReportDraft(draft);
  }, [address, category, description, district, image, latitude, longitude, severity, title]);

  async function analyzeImage(
    nextImage: { uri: string; name: string; type: string },
    source: "auto" | "manual",
  ): Promise<void> {
    try {
      setLoadingDetect(true);
      setError(null);
      setMessage(source === "auto" ? "Image captured. AI is analyzing it now..." : null);

      const detection = await detectIncidentImage(nextImage, session.token);
      const nextCategory = normalizeCategory(detection.category);
      const summary = buildDetectionSummary(detection);

      setAiDetection(detection);
      setCategory(nextCategory);
      setSeverity(detection.severity);
      setDescription((current) => current.trim() || summary);
      setTitle((current) => current.trim() || `Report: ${categoryLabels[nextCategory]}`);
      setMessage("AI analysis completed and suggested category and severity.");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Unable to analyze the image right now.");
      if (source === "auto") {
        setMessage("Image saved. You can still complete the report manually.");
      }
    } finally {
      setLoadingDetect(false);
    }
  }

  async function takePhoto(): Promise<void> {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setError("Camera permission is required to capture the scene.");
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.8,
    });
    if (result.canceled || !result.assets[0]) {
      return;
    }

    const asset = result.assets[0];
    const nextImage = {
      uri: asset.uri,
      name: asset.fileName ?? `incident-${Date.now()}.jpg`,
      type: asset.mimeType ?? "image/jpeg",
    };
    setImage(nextImage);
    setAiDetection(null);
    setError(null);
    setMessage(null);
    await analyzeImage(nextImage, "auto");
  }

  async function pickFromLibrary(): Promise<void> {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError("Photo library permission is required to attach an image.");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.8,
    });
    if (result.canceled || !result.assets[0]) {
      return;
    }

    const asset = result.assets[0];
    const nextImage = {
      uri: asset.uri,
      name: asset.fileName ?? `incident-${Date.now()}.jpg`,
      type: asset.mimeType ?? "image/jpeg",
    };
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
        setError("Location permission is required to pin the report.");
        return;
      }

      const coords = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Highest,
      });
      const nextLat = coords.coords.latitude.toFixed(7);
      const nextLng = coords.coords.longitude.toFixed(7);
      setLatitude(nextLat);
      setLongitude(nextLng);

      const reverse = await Location.reverseGeocodeAsync({
        latitude: coords.coords.latitude,
        longitude: coords.coords.longitude,
      });
      const top = reverse[0];
      if (top) {
        const districtValue = top.district || top.subregion || top.city || top.region || district;
        const addressValue = [top.name, top.street, top.city, top.region].filter(Boolean).join(", ");
        setDistrict((current) => current || districtValue || "");
        setAddress((current) => current || addressValue || "");
      }

      setMessage("Current location attached to the report draft.");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Unable to fetch the current location.");
    } finally {
      setLoadingLocation(false);
    }
  }

  async function runDetection(): Promise<void> {
    if (!image) {
      setError("Capture or choose an image before running AI detection.");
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
    setError(null);
    setMessage("Draft cleared on this device.");
    await clearReportDraft();
  }

  async function submitReport(): Promise<void> {
    if (!title.trim() || !description.trim() || !district.trim() || !address.trim()) {
      setError("Please complete title, description, district, and address before submitting.");
      return;
    }
    if (!latitude.trim() || !longitude.trim()) {
      setError("Please use your current location or enter valid coordinates.");
      return;
    }

    try {
      setLoadingSubmit(true);
      setError(null);
      setMessage(null);
      const incident = await createIncident(
        {
          title: title.trim(),
          description: description.trim(),
          category,
          severity,
          district: district.trim(),
          address: address.trim(),
          latitude: Number(latitude),
          longitude: Number(longitude),
          image,
          aiCategory: aiDetection?.category ?? null,
          aiSeverity: aiDetection?.severity ?? null,
          aiConfidence: aiDetection?.confidence ?? null,
        },
        session.token,
      );
      await clearReportDraft();
      setAiDetection(null);
      setImage(null);
      setTitle("");
      setDescription("");
      setDistrict("");
      setAddress("");
      setLatitude("");
      setLongitude("");
      setMessage(`Submitted successfully: "${incident.title}".`);
      onSubmitted?.();
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Unable to submit the report right now.");
    } finally {
      setLoadingSubmit(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Scene image</Text>
        <Text style={styles.sectionCopy}>
          Capture or pick an image. YOLO can suggest the incident type and severity before you submit.
        </Text>

        <View style={styles.buttonRow}>
          <ActionButton label="Take photo" onPress={() => void takePhoto()} />
          <ActionButton label="Choose photo" onPress={() => void pickFromLibrary()} />
        </View>

        {image ? <Image source={{ uri: image.uri }} style={styles.preview} /> : null}
        {image ? <Text style={styles.helperText}>{image.name}</Text> : null}

        {image ? (
          <ActionButton
            label={loadingDetect ? "Analyzing..." : "Run YOLO again"}
            onPress={() => void runDetection()}
            disabled={loadingDetect}
            primary
          />
        ) : null}

        {aiDetection ? (
          <View style={styles.detectBox}>
            <Text style={styles.detectTitle}>{buildDetectionSummary(aiDetection)}</Text>
            <Text style={styles.helperText}>
              {categoryLabels[normalizeCategory(aiDetection.category)]} | {severityLabels[aiDetection.severity]} |{" "}
              Confidence {Math.round(aiDetection.confidence * 100)}%
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Report details</Text>

        <TextInput
          style={styles.input}
          value={title}
          onChangeText={setTitle}
          placeholder="Title"
          placeholderTextColor="#98a2b3"
        />
        <TextInput
          style={[styles.input, styles.textArea]}
          value={description}
          onChangeText={setDescription}
          placeholder="Describe what happened"
          placeholderTextColor="#98a2b3"
          multiline
        />

        <Text style={styles.label}>Incident type</Text>
        <View style={styles.chipWrap}>
          {categories.map((item) => (
            <Chip
              key={item}
              label={categoryLabels[item]}
              active={category === item}
              onPress={() => setCategory(item)}
            />
          ))}
        </View>

        <Text style={styles.label}>Priority</Text>
        <View style={styles.chipWrap}>
          {severities.map((item) => (
            <Chip
              key={item}
              label={severityLabels[item]}
              active={severity === item}
              onPress={() => setSeverity(item)}
            />
          ))}
        </View>

        <TextInput
          style={styles.input}
          value={district}
          onChangeText={setDistrict}
          placeholder="District / ward"
          placeholderTextColor="#98a2b3"
        />
        <TextInput
          style={styles.input}
          value={address}
          onChangeText={setAddress}
          placeholder="Street address / landmark"
          placeholderTextColor="#98a2b3"
        />

        <ActionButton
          label={loadingLocation ? "Getting location..." : "Use current location"}
          onPress={() => void useCurrentLocation()}
          disabled={loadingLocation}
        />

        <View style={styles.coordRow}>
          <TextInput
            style={[styles.input, styles.coordInput]}
            value={latitude}
            onChangeText={setLatitude}
            placeholder="Latitude"
            placeholderTextColor="#98a2b3"
          />
          <TextInput
            style={[styles.input, styles.coordInput]}
            value={longitude}
            onChangeText={setLongitude}
            placeholder="Longitude"
            placeholderTextColor="#98a2b3"
          />
        </View>

        {error ? <Banner tone="error" message={error} /> : null}
        {message ? <Banner tone="success" message={message} /> : null}

        <View style={styles.buttonRow}>
          <ActionButton label="Clear draft" onPress={() => void clearDraftForm()} />
          <Pressable style={styles.submitButton} onPress={() => void submitReport()} disabled={loadingSubmit}>
            {loadingSubmit ? <ActivityIndicator color="#fcfcfd" /> : <Text style={styles.submitButtonText}>Submit report</Text>}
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
      style={[styles.actionButton, primary ? styles.actionButtonPrimary : null, disabled ? styles.buttonDisabled : null]}
      onPress={onPress}
      disabled={disabled}
    >
      <Text style={[styles.actionButtonText, primary ? styles.actionButtonTextPrimary : null]}>{label}</Text>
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
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#e4e7ec",
    padding: 16,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 20,
    lineHeight: 26,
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
    paddingHorizontal: 14,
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
  },
  actionButtonTextPrimary: {
    color: "#fcfcfd",
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  preview: {
    width: "100%",
    height: 220,
    borderRadius: 18,
    backgroundColor: "#e4e7ec",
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
    minHeight: 110,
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
