import { useEffect, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import type { AiDetection } from "../api/client";
import { formatCategoryLabel } from "../utils/localization";

export function parseAiDetectionsJson(raw: string | null | undefined): AiDetection[] {
  if (!raw || !raw.trim()) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (item): item is AiDetection =>
          Boolean(item) &&
          typeof item === "object" &&
          "box" in item &&
          typeof (item as AiDetection).box?.x1 === "number",
      );
    }
    return [];
  } catch {
    return [];
  }
}

export function DetectionImagePreview({
  uri,
  detections = [],
  imageWidth,
  imageHeight,
  height = 220,
  showToggle = true,
  initialShowBoxes = true,
  badgeText,
}: {
  uri: string;
  detections?: AiDetection[];
  imageWidth?: number | null;
  imageHeight?: number | null;
  height?: number;
  showToggle?: boolean;
  initialShowBoxes?: boolean;
  badgeText?: string | null;
}) {
  const [showBoxes, setShowBoxes] = useState(initialShowBoxes);
  const [containerSize, setContainerSize] = useState({ width: 0, height });
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(
    imageWidth && imageHeight && imageWidth > 0 && imageHeight > 0
      ? { width: imageWidth, height: imageHeight }
      : null,
  );

  useEffect(() => {
    if (imageWidth && imageHeight && imageWidth > 0 && imageHeight > 0) {
      setNaturalSize({ width: imageWidth, height: imageHeight });
      return;
    }

    let cancelled = false;
    Image.getSize(
      uri,
      (width, nextHeight) => {
        if (!cancelled && width > 0 && nextHeight > 0) {
          setNaturalSize({ width, height: nextHeight });
        }
      },
      () => {
        // Ignore if remote image dimensions cannot be inspected.
      },
    );
    return () => {
      cancelled = true;
    };
  }, [imageHeight, imageWidth, uri]);

  function handleLayout(event: LayoutChangeEvent) {
    const { width, height: layoutHeight } = event.nativeEvent.layout;
    setContainerSize({ width, height: layoutHeight });
  }

  const hasDetections = detections.length > 0;
  let drawWidth = containerSize.width;
  let drawHeight = containerSize.height;
  let offsetX = 0;
  let offsetY = 0;

  if (
    naturalSize &&
    naturalSize.width > 0 &&
    naturalSize.height > 0 &&
    containerSize.width > 0 &&
    containerSize.height > 0
  ) {
    const scale = Math.min(
      containerSize.width / naturalSize.width,
      containerSize.height / naturalSize.height,
    );
    drawWidth = naturalSize.width * scale;
    drawHeight = naturalSize.height * scale;
    offsetX = (containerSize.width - drawWidth) / 2;
    offsetY = (containerSize.height - drawHeight) / 2;
  }

  return (
    <View style={styles.wrapper}>
      <View style={[styles.frame, { height }]} onLayout={handleLayout}>
        <Image source={{ uri }} style={styles.image} resizeMode="contain" />

        {badgeText ? (
          <View style={styles.cornerBadge}>
            <Text style={styles.cornerBadgeText}>{badgeText}</Text>
          </View>
        ) : null}

        {hasDetections &&
        showBoxes &&
        naturalSize &&
        naturalSize.width > 0 &&
        naturalSize.height > 0 &&
        drawWidth > 0 &&
        drawHeight > 0
          ? detections.map((det, index) => {
              const scaleX = drawWidth / naturalSize.width;
              const scaleY = drawHeight / naturalSize.height;
              const left = offsetX + Math.max(0, det.box.x1) * scaleX;
              const top = offsetY + Math.max(0, det.box.y1) * scaleY;
              const boxWidth = Math.max(12, (det.box.x2 - det.box.x1) * scaleX);
              const boxHeight = Math.max(12, (det.box.y2 - det.box.y1) * scaleY);
              const conf = Math.round((det.confidence ?? 0) * 100);

              return (
                <View
                  key={`${det.label}-${index}`}
                  pointerEvents="none"
                  style={[
                    styles.boundingBox,
                    {
                      left,
                      top,
                      width: Math.min(boxWidth, containerSize.width - left),
                      height: Math.min(boxHeight, containerSize.height - top),
                    },
                  ]}
                >
                  <View style={styles.boxTag}>
                    <Text style={styles.boxTagText} numberOfLines={1}>
                      {formatCategoryLabel(det.category || det.label)} {conf}%
                    </Text>
                  </View>
                </View>
              );
            })
          : null}
      </View>

      {hasDetections && showToggle ? (
        <View style={styles.toggleRow}>
          <Text style={styles.detectionCountText}>
            AI phát hiện {detections.length} vùng nghi ngờ
          </Text>
          <Pressable
            style={[styles.toggleButton, showBoxes ? styles.toggleButtonActive : null]}
            onPress={() => setShowBoxes((current) => !current)}
          >
            <Text style={[styles.toggleButtonText, showBoxes ? styles.toggleButtonTextActive : null]}>
              {showBoxes ? "Ẩn khung AI" : "Hiện khung AI"}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 8,
  },
  frame: {
    width: "100%",
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#0f172a",
    position: "relative",
  },
  image: {
    width: "100%",
    height: "100%",
  },
  cornerBadge: {
    position: "absolute",
    top: 10,
    left: 10,
    backgroundColor: "rgba(15, 23, 42, 0.82)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  cornerBadgeText: {
    color: "#f8fafc",
    fontSize: 11,
    fontWeight: "800",
  },
  boundingBox: {
    position: "absolute",
    borderWidth: 2,
    borderColor: "#22c55e",
    backgroundColor: "rgba(34, 197, 94, 0.12)",
    borderRadius: 6,
  },
  boxTag: {
    position: "absolute",
    top: -1,
    left: -1,
    backgroundColor: "#15803d",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderBottomRightRadius: 6,
    borderTopLeftRadius: 4,
    maxWidth: 180,
  },
  boxTagText: {
    color: "#ffffff",
    fontSize: 10,
    fontWeight: "800",
  },
  toggleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  detectionCountText: {
    fontSize: 12,
    color: "#0f766e",
    fontWeight: "700",
    flex: 1,
  },
  toggleButton: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: "#ffffff",
  },
  toggleButtonActive: {
    borderColor: "#0f766e",
    backgroundColor: "#f0fdfa",
  },
  toggleButtonText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#334155",
  },
  toggleButtonTextActive: {
    color: "#0f766e",
  },
});
