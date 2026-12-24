"use client";

import { useMemo, useState } from "react";
import type { AiDetection, Severity } from "@/lib/api";
import { formatCategoryLabel, severityLabels } from "@/lib/site-data";

type AiBoundingBoxImageProps = {
  src: string;
  alt: string;
  detections?: AiDetection[] | null;
  aiDetectionsJson?: string | null;
  imageWidth?: number | null;
  imageHeight?: number | null;
  badgeLabel?: string | null;
  modelVersion?: string | null;
  latencyMs?: number | null;
  className?: string;
  imageClassName?: string;
  defaultShowBoxes?: boolean;
};

function parseDetections(
  detections?: AiDetection[] | null,
  aiDetectionsJson?: string | null,
): AiDetection[] {
  if (Array.isArray(detections) && detections.length > 0) {
    return detections;
  }
  if (!aiDetectionsJson) {
    return [];
  }
  try {
    const parsed = JSON.parse(aiDetectionsJson) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (item): item is AiDetection =>
          Boolean(item) &&
          typeof item === "object" &&
          "box" in item &&
          typeof (item as AiDetection).box?.x1 === "number",
      );
    }
  } catch {
    return [];
  }
  return [];
}

function getBoxStrokeColor(severity?: Severity): string {
  switch (severity) {
    case "CRITICAL":
      return "#ff7162";
    case "HIGH":
      return "#fecb00";
    case "MEDIUM":
      return "#85adff";
    default:
      return "#10b981";
  }
}

export function AiBoundingBoxImage({
  src,
  alt,
  detections,
  aiDetectionsJson,
  imageWidth,
  imageHeight,
  badgeLabel,
  modelVersion,
  latencyMs,
  className = "",
  imageClassName = "h-64 w-full object-contain",
  defaultShowBoxes = true,
}: AiBoundingBoxImageProps) {
  const parsedDetections = useMemo(
    () => parseDetections(detections, aiDetectionsJson),
    [aiDetectionsJson, detections],
  );
  const [showBoxes, setShowBoxes] = useState(defaultShowBoxes);
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const viewWidth = imageWidth && imageWidth > 0 ? imageWidth : naturalSize?.width ?? 640;
  const viewHeight = imageHeight && imageHeight > 0 ? imageHeight : naturalSize?.height ?? 480;
  const hasBoxes = parsedDetections.length > 0;
  const resolvedImageClassName = imageClassName.includes("object-cover")
    ? imageClassName.replace("object-cover", "object-contain")
    : imageClassName.includes("object-")
      ? imageClassName
      : `${imageClassName} object-contain`;

  return (
    <div
      className={`group overflow-hidden rounded-[1.5rem] border border-outline-variant/30 bg-surface-high ${className}`}
    >
      <div className="relative bg-black/40">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          className={`block ${resolvedImageClassName}`}
          onLoad={(event) => {
            const img = event.currentTarget;
            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
              setNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
            }
          }}
        />

        {hasBoxes && showBoxes ? (
          <svg
            viewBox={`0 0 ${viewWidth} ${viewHeight}`}
            preserveAspectRatio="xMidYMid meet"
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-hidden="true"
          >
            {parsedDetections.map((item, index) => {
              const x = Math.max(0, Math.min(viewWidth, item.box.x1));
              const y = Math.max(0, Math.min(viewHeight, item.box.y1));
              const width = Math.max(4, Math.min(viewWidth - x, item.box.x2 - item.box.x1));
              const height = Math.max(4, Math.min(viewHeight - y, item.box.y2 - item.box.y1));
              const color = getBoxStrokeColor(item.severity);
              const isActive = activeIndex === index;
              const labelText = `${formatCategoryLabel(item.category || item.label)} ${Math.round(
                (item.confidence ?? 0) * 100,
              )}%`;
              const labelY = y > 26 ? y - 22 : y + 4;

              return (
                <g key={`${item.label}-${index}`}>
                  <rect
                    x={x}
                    y={y}
                    width={width}
                    height={height}
                    fill={isActive ? `${color}33` : `${color}18`}
                    stroke={color}
                    strokeWidth={Math.max(2, viewWidth / 220)}
                    rx={Math.max(4, viewWidth / 120)}
                  />
                  <rect
                    x={x}
                    y={labelY}
                    width={Math.min(viewWidth - x, Math.max(96, labelText.length * (viewWidth / 72)))}
                    height={Math.max(18, viewHeight / 20)}
                    rx={4}
                    fill="rgba(8, 12, 18, 0.88)"
                  />
                  <text
                    x={x + 6}
                    y={labelY + Math.max(13, viewHeight / 28)}
                    fill="#ffffff"
                    fontSize={Math.max(11, Math.round(viewWidth / 46))}
                    fontWeight="700"
                  >
                    {labelText}
                  </text>
                </g>
              );
            })}
          </svg>
        ) : null}

        <div className="absolute inset-x-3 top-3 flex flex-wrap items-center justify-between gap-2">
          {badgeLabel ? (
            <span className="rounded-full border border-white/15 bg-black/70 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur">
              {badgeLabel}
            </span>
          ) : (
            <span />
          )}

          {hasBoxes ? (
            <button
              type="button"
              onClick={() => setShowBoxes((current) => !current)}
              className="rounded-full border border-primary/40 bg-black/75 px-3 py-1 text-xs font-semibold text-primary backdrop-blur transition hover:bg-black/90"
            >
              {showBoxes ? "Ẩn khung AI" : "Hiện khung AI"}
            </button>
          ) : null}
        </div>
      </div>

      {hasBoxes && showBoxes ? (
        <div className="border-t border-outline-variant/25 bg-black/55 px-3 py-2 text-xs text-white/85 backdrop-blur">
          <div className="flex flex-wrap items-center gap-2">
            {parsedDetections.map((item, index) => (
              <button
                key={`${item.label}-pill-${index}`}
                type="button"
                onMouseEnter={() => setActiveIndex(index)}
                onMouseLeave={() => setActiveIndex(null)}
                onClick={() => setActiveIndex((current) => (current === index ? null : index))}
                className="rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[11px] font-medium transition hover:border-primary/60"
              >
                {formatCategoryLabel(item.category || item.label)} ·{" "}
                {severityLabels[item.severity] ?? item.severity} · {Math.round((item.confidence ?? 0) * 100)}%
              </button>
            ))}
            {modelVersion ? (
              <span className="ml-auto text-[11px] text-white/55">
                {modelVersion}
                {latencyMs !== null && latencyMs !== undefined ? ` (${latencyMs} ms)` : ""}
              </span>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
