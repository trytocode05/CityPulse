"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { getMediaUrl, type HeatmapPoint, type Incident } from "@/lib/api";
import { formatCategoryLabel, severityLabels, slaStatusLabels, statusLabels } from "@/lib/site-data";

const TILE_SIZE = 256;
const GRID_SIZE = 5;
const MAP_SIZE = TILE_SIZE * GRID_SIZE;
const POPUP_WIDTH = 420;
const POPUP_HEIGHT = 620;
const POPUP_GAP = 18;
const MAP_EDGE_PADDING = 16;
const DEFAULT_CENTER = {
  latitude: 21.0285,
  longitude: 105.8542,
};

export type MapCoordinate = {
  latitude: number;
  longitude: number;
};

export type MapTileStyle = "osm" | "light" | "satellite";

type IncidentMapSurfaceProps = {
  incidents: Incident[];
  heatmapPoints?: HeatmapPoint[];
  showHeatmap?: boolean;
  tileStyle?: MapTileStyle;
  onTileStyleChange?: (style: MapTileStyle) => void;
  center?: MapCoordinate | null;
  userLocation?: MapCoordinate | null;
  cityLabel?: string;
  selectedIncidentId?: string | null;
  onSelectIncident?: (incidentId: string | null) => void;
  onVoteIncident?: (incidentId: string) => void;
  onCommentIncident?: (incidentId: string) => void;
};

type PopupPosition = {
  left: number;
  top: number;
  direction: "left" | "right";
};

type PopupAnchor = {
  left: number;
  top: number;
};

type Marker = {
  id: string;
  left: number;
  top: number;
  title: string;
  district: string;
  category: string;
  severity: Incident["severity"];
  status: Incident["status"];
};

type DragState = {
  pointerId: number;
  startX: number;
  startY: number;
  center: MapCoordinate;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function clampLatitude(latitude: number): number {
  return Math.max(Math.min(latitude, 85.05112878), -85.05112878);
}

function longitudeToTile(longitude: number, zoom: number): number {
  return ((longitude + 180) / 360) * 2 ** zoom;
}

function latitudeToTile(latitude: number, zoom: number): number {
  const safeLatitude = clampLatitude(latitude);
  const radians = (safeLatitude * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(radians) + 1 / Math.cos(radians)) / Math.PI) / 2) * 2 ** zoom;
}

function tileToLongitude(tileX: number, zoom: number): number {
  return (tileX / 2 ** zoom) * 360 - 180;
}

function tileToLatitude(tileY: number, zoom: number): number {
  const n = Math.PI - (2 * Math.PI * tileY) / 2 ** zoom;
  return (180 / Math.PI) * Math.atan(Math.sinh(n));
}

function getTileUrl(style: MapTileStyle, zoom: number, x: number, y: number): string {
  switch (style) {
    case "light":
      return `https://basemaps.cartocdn.com/light_all/${zoom}/${x}/${y}.png`;
    case "satellite":
      return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zoom}/${y}/${x}`;
    default:
      return `https://tile.openstreetmap.org/${zoom}/${x}/${y}.png`;
  }
}

function formatCategory(category: string): string {
  return formatCategoryLabel(category);
}

function formatStatus(status: Incident["status"]): string {
  return statusLabels[status] ?? status.replaceAll("_", " ");
}

function formatIncidentTime(createdAt: string): string {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) {
    return "Vừa cập nhật";
  }

  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function getPreferredCenter(incidents: Incident[], requestedCenter: MapCoordinate | null): MapCoordinate {
  if (requestedCenter) {
    return requestedCenter;
  }

  if (incidents.length === 0) {
    return DEFAULT_CENTER;
  }

  const totals = incidents.reduce(
    (sum, incident) => ({
      latitude: sum.latitude + incident.latitude,
      longitude: sum.longitude + incident.longitude,
    }),
    { latitude: 0, longitude: 0 },
  );

  return {
    latitude: totals.latitude / incidents.length,
    longitude: totals.longitude / incidents.length,
  };
}

function getSeverityBadgeClass(severity: Incident["severity"]): string {
  switch (severity) {
    case "CRITICAL":
      return "border-[#ff7162]/45 bg-[#ff7162]/18 text-[#ffd7d1]";
    case "HIGH":
      return "border-[#fecb00]/45 bg-[#fecb00]/18 text-[#ffecad]";
    case "MEDIUM":
      return "border-[#6dd3ff]/45 bg-[#6dd3ff]/18 text-[#d7f4ff]";
    default:
      return "border-[#7ef1c4]/45 bg-[#7ef1c4]/18 text-[#d9fff0]";
  }
}

function getSeverityColor(severity: Incident["severity"]): string {
  switch (severity) {
    default:
      return "#37b26c";
    case "MEDIUM":
      return "#f4c542";
    case "HIGH":
      return "#f08c2e";
    case "CRITICAL":
      return "#e03131";
  }
}

function getMarkerDisplayColor(severity: Incident["severity"], selected: boolean): string {
  if (selected) {
    return "#2094f3";
  }

  return getSeverityColor(severity);
}

function getMarkerScale(severity: Incident["severity"], selected: boolean): number {
  const baseScale =
    severity === "CRITICAL" ? 1.18 : severity === "HIGH" ? 1.08 : severity === "MEDIUM" ? 0.98 : 0.9;

  return selected ? baseScale * 1.18 : baseScale;
}

function buildWindowPopupPosition(
  popupAnchor: PopupAnchor | null,
  containerSize: { width: number; height: number },
): PopupPosition | null {
  if (!popupAnchor) {
    return null;
  }

  const popupWidth = Math.min(POPUP_WIDTH, containerSize.width - 24);
  const popupHeight = Math.min(POPUP_HEIGHT, containerSize.height - 32);
  const canOpenRight = popupAnchor.left + POPUP_GAP + popupWidth + MAP_EDGE_PADDING <= containerSize.width;
  const preferredLeft = canOpenRight ? popupAnchor.left + POPUP_GAP : popupAnchor.left - popupWidth - POPUP_GAP;

  return {
    left: clamp(
      preferredLeft,
      MAP_EDGE_PADDING,
      Math.max(MAP_EDGE_PADDING, containerSize.width - popupWidth - MAP_EDGE_PADDING),
    ),
    top: clamp(
      popupAnchor.top - popupHeight / 2,
      MAP_EDGE_PADDING,
      Math.max(MAP_EDGE_PADDING, containerSize.height - popupHeight - MAP_EDGE_PADDING),
    ),
    direction: canOpenRight ? "right" : "left",
  };
}

function getReactionTone(severity: Incident["severity"]): { emoji: string; label: string } {
  switch (severity) {
    case "CRITICAL":
      return { emoji: "😡", label: "Bức xúc" };
    case "HIGH":
      return { emoji: "😮", label: "Đáng lo" };
    case "MEDIUM":
      return { emoji: "😟", label: "Cần theo dõi" };
    default:
      return { emoji: "💙", label: "Quan tâm" };
  }
}

function MapControlIcon({
  children,
  label,
}: {
  children: ReactNode;
  label: string;
}) {
  return (
    <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/60 bg-[rgba(255,255,255,0.94)] text-[#17324c] shadow-[0_10px_30px_rgba(15,36,63,0.12)] backdrop-blur transition hover:bg-white">
      <span className="sr-only">{label}</span>
      {children}
    </span>
  );
}

function IncidentPopup({
  incident,
  position,
  onVoteIncident,
  onCommentIncident,
}: {
  incident: Incident;
  position: PopupPosition;
  onVoteIncident?: (incidentId: string) => void;
  onCommentIncident?: (incidentId: string) => void;
}) {
  const selectedImage = incident.images[0] ?? null;
  const reactionTone = getReactionTone(incident.severity);
  const totalEngagement = incident.votes + incident.comments;

  return (
    <article
      data-map-popup="true"
      className="absolute z-20 max-h-[calc(100%-32px)] w-[min(420px,calc(100%-24px))] overflow-hidden rounded-[30px] border border-white/12 bg-[rgba(6,9,13,0.94)] text-white shadow-[0_24px_80px_rgba(0,0,0,0.45)] backdrop-blur-2xl"
      style={{
        left: `${position.left}px`,
        top: `${position.top}px`,
      }}
    >
      <div
        className={`absolute top-1/2 h-4 w-4 -translate-y-1/2 rotate-45 border-white/12 bg-[rgba(6,9,13,0.94)] ${
          position.direction === "right" ? "-left-2 border-b border-l" : "-right-2 border-r border-t"
        }`}
      />
      <div className="absolute inset-x-0 top-0 h-px bg-[linear-gradient(90deg,transparent,rgba(155,195,255,0.72),transparent)]" />

      {selectedImage ? (
        <div className="relative h-48 bg-white/[0.04]">
          <Image
            src={getMediaUrl(selectedImage.imageUrl)}
            alt={selectedImage.originalFilename ?? incident.title}
            fill
            sizes="420px"
            unoptimized
            className="object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/78 via-black/20 to-transparent" />
        </div>
      ) : (
        <div className="flex h-28 items-center justify-center bg-white/[0.04] text-xs uppercase tracking-[0.24em] text-white/45">
          Chưa có ảnh
        </div>
      )}

      <div className="max-h-[calc(100%-12rem)] space-y-4 overflow-y-auto p-5">
        <div className="flex items-center justify-between gap-3 text-[11px] uppercase tracking-[0.18em] text-white/42">
          <span>{incident.district}</span>
          <span>{formatIncidentTime(incident.createdAt)}</span>
        </div>

        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-[0.18em] text-white/45">{formatCategory(incident.category)}</p>
            <h3 className="mt-1 text-lg font-semibold leading-7">{incident.title}</h3>
          </div>
          <span
            className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] ${getSeverityBadgeClass(incident.severity)}`}
          >
            {severityLabels[incident.severity]}
          </span>
        </div>

        {incident.slaStatus ? (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs">
            <span className="text-white/55">Tiến độ SLA</span>
            <span className="font-semibold text-primary">
              {slaStatusLabels[incident.slaStatus] ?? incident.slaStatus}
            </span>
          </div>
        ) : null}

        <p className="text-sm leading-7 text-white/74">{incident.description}</p>

        <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-3">
          <p className="text-[11px] uppercase tracking-[0.16em] text-white/40">Địa chỉ</p>
          <p className="mt-1 text-sm leading-6 text-white/80">{incident.address}</p>
        </div>

        <div className="rounded-[22px] border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.06),rgba(255,255,255,0.03))] p-3">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3 text-sm">
            <div className="flex items-center gap-2 text-white/88">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-base">
                {reactionTone.emoji}
              </span>
              <span className="font-medium">{reactionTone.label}</span>
            </div>
            <div className="text-white/54">{totalEngagement} tương tác</div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-2xl bg-white/[0.04] px-3 py-3">
              <p className="text-[11px] uppercase tracking-[0.12em] text-white/38">Quan tâm</p>
              <p className="mt-1 text-base font-semibold">{incident.votes} lượt quan tâm</p>
            </div>
            <div className="rounded-2xl bg-white/[0.04] px-3 py-3">
              <p className="text-[11px] uppercase tracking-[0.12em] text-white/38">Bình luận</p>
              <p className="mt-1 text-base font-semibold">{incident.comments} phản hồi</p>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => onVoteIncident?.(incident.id)}
              className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-white/82 transition hover:bg-white/[0.08]"
            >
              👍 Quan tâm
            </button>
            <button
              type="button"
              className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-white/82 transition hover:bg-white/[0.08]"
            >
              {reactionTone.emoji} Cảm xúc
            </button>
            <Link
              href={`/incidents/${incident.id}`}
              onClick={() => onCommentIncident?.(incident.id)}
              className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-center text-xs font-semibold text-white/82 transition hover:bg-white/[0.08]"
            >
              💬 Bình luận
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-white/[0.04] px-2 py-2.5">
            <p className="text-[11px] uppercase tracking-[0.12em] text-white/38">Trạng thái</p>
            <p className="mt-1 truncate text-xs font-semibold">{formatStatus(incident.status)}</p>
          </div>
          <div className="rounded-2xl bg-white/[0.04] px-2 py-2.5">
            <p className="text-[11px] uppercase tracking-[0.12em] text-white/38">Người báo cáo</p>
            <p className="mt-1 truncate text-xs font-semibold">{incident.reporterName}</p>
          </div>
          <div className="rounded-2xl bg-white/[0.04] px-2 py-2.5">
            <p className="text-[11px] uppercase tracking-[0.12em] text-white/38">Hình ảnh</p>
            <p className="mt-1 text-xs font-semibold">{incident.images.length}</p>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="min-w-0 text-xs leading-5 text-white/46">
            Bài đăng này sẽ tiếp tục cập nhật khi có vote, bình luận hoặc đổi trạng thái.
          </p>
          <Link
            href={`/incidents/${incident.id}`}
            className="shrink-0 self-start rounded-xl bg-[#eff6ff] px-3 py-2 text-xs font-semibold text-[#0f2942] transition hover:bg-white"
          >
            Xem chi tiết
          </Link>
        </div>
      </div>
    </article>
  );
}

export function IncidentMapSurface({
  incidents,
  heatmapPoints = [],
  showHeatmap = false,
  tileStyle = "osm",
  onTileStyleChange,
  center,
  userLocation,
  cityLabel,
  selectedIncidentId,
  onSelectIncident,
  onVoteIncident,
  onCommentIncident,
}: IncidentMapSurfaceProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<DragState | null>(null);
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
  const resolvedCenter = useMemo(() => getPreferredCenter(incidents, center ?? null), [center, incidents]);
  const [mapCenter, setMapCenter] = useState<MapCoordinate>(resolvedCenter);
  const [zoom, setZoom] = useState(13);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    setMapCenter(resolvedCenter);
  }, [resolvedCenter]);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) {
      return;
    }

    const observer = new ResizeObserver((entries) => {
      const [entry] = entries;
      if (!entry) {
        return;
      }

      setContainerSize({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      });
    });

    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement === containerRef.current);
    };

    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  useEffect(() => {
    if (!selectedIncidentId) {
      return;
    }

    const handleDocumentPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) {
        onSelectIncident?.(null);
        return;
      }

      if (target.closest("[data-map-marker='true']") || target.closest("[data-map-popup='true']")) {
        return;
      }

      onSelectIncident?.(null);
    };

    document.addEventListener("pointerdown", handleDocumentPointerDown);
    return () => document.removeEventListener("pointerdown", handleDocumentPointerDown);
  }, [onSelectIncident, selectedIncidentId]);

  const centerTileX = longitudeToTile(mapCenter.longitude, zoom);
  const centerTileY = latitudeToTile(mapCenter.latitude, zoom);
  const startTileX = Math.floor(centerTileX) - Math.floor(GRID_SIZE / 2);
  const startTileY = Math.floor(centerTileY) - Math.floor(GRID_SIZE / 2);
  const tileOffsetX = (centerTileX - Math.floor(centerTileX)) * TILE_SIZE;
  const tileOffsetY = (centerTileY - Math.floor(centerTileY)) * TILE_SIZE;

  const markers = useMemo<Marker[]>(() => {
    return incidents.map((incident) => ({
      id: incident.id,
      left: (longitudeToTile(incident.longitude, zoom) - startTileX) * TILE_SIZE,
      top: (latitudeToTile(incident.latitude, zoom) - startTileY) * TILE_SIZE,
      title: incident.title,
      district: incident.district,
      category: incident.category,
      severity: incident.severity,
      status: incident.status,
    }));
  }, [incidents, startTileX, startTileY, zoom]);

  const scale =
    containerSize.width > 0 && containerSize.height > 0
      ? Math.max(containerSize.width / MAP_SIZE, containerSize.height / MAP_SIZE)
      : 1;

  const translateX = (containerSize.width - MAP_SIZE * scale) / 2 - tileOffsetX * scale;
  const translateY = (containerSize.height - MAP_SIZE * scale) / 2 - tileOffsetY * scale;
  const selectedIncident = incidents.find((incident) => incident.id === selectedIncidentId) ?? null;
  const selectedMarker = markers.find((marker) => marker.id === selectedIncidentId) ?? null;
  const popupAnchor = selectedMarker
    ? {
        left: translateX + selectedMarker.left * scale,
        top: translateY + selectedMarker.top * scale,
      }
    : null;
  const popupPosition = buildWindowPopupPosition(popupAnchor, containerSize);
  const recenterTarget = userLocation ?? center ?? resolvedCenter;

  useEffect(() => {
    if (!selectedMarker || !containerSize.width || !containerSize.height || scale === 0) {
      return;
    }

    const markerScreenLeft = translateX + selectedMarker.left * scale;
    const markerVisualWidth = 56;
    const popupWidth = Math.min(POPUP_WIDTH, containerSize.width - 24);
    const requiredRight = markerScreenLeft + markerVisualWidth / 2 + POPUP_GAP + popupWidth + MAP_EDGE_PADDING;

    if (requiredRight <= containerSize.width) {
      return;
    }

    const overflowPx = requiredRight - containerSize.width;
    const nextTileX = longitudeToTile(mapCenter.longitude, zoom) + overflowPx / (TILE_SIZE * scale);

    setMapCenter((current) => {
      const nextLongitude = tileToLongitude(nextTileX, zoom);
      if (Math.abs(nextLongitude - current.longitude) < 0.00001) {
        return current;
      }

      return {
        ...current,
        longitude: nextLongitude,
      };
    });
  }, [containerSize.height, containerSize.width, mapCenter.longitude, scale, selectedMarker, translateX, zoom]);

  function adjustZoom(delta: number): void {
    setZoom((current) => clamp(current + delta, 11, 18));
  }

  function recenterMap(): void {
    setMapCenter(recenterTarget);
  }

  async function toggleFullscreen(): Promise<void> {
    const element = containerRef.current;
    if (!element) {
      return;
    }

    if (document.fullscreenElement === element) {
      await document.exitFullscreen();
      return;
    }

    await element.requestFullscreen();
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>): void {
    const target = event.target;
    if (target instanceof Element && target.closest("[data-map-marker='true']")) {
      return;
    }

    dragStateRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      center: mapCenter,
    };
    setIsDragging(false);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>): void {
    const dragState = dragStateRef.current;
    if (!dragState || dragState.pointerId !== event.pointerId || scale === 0) {
      return;
    }

    const deltaX = event.clientX - dragState.startX;
    const deltaY = event.clientY - dragState.startY;

    if (!isDragging && (Math.abs(deltaX) > 3 || Math.abs(deltaY) > 3)) {
      setIsDragging(true);
    }

    const nextTileX = longitudeToTile(dragState.center.longitude, zoom) - deltaX / (TILE_SIZE * scale);
    const nextTileY = latitudeToTile(dragState.center.latitude, zoom) - deltaY / (TILE_SIZE * scale);

    setMapCenter({
      latitude: clampLatitude(tileToLatitude(nextTileY, zoom)),
      longitude: tileToLongitude(nextTileX, zoom),
    });
  }

  function finishDrag(event: ReactPointerEvent<HTMLDivElement>): void {
    const dragState = dragStateRef.current;
    if (!dragState || dragState.pointerId !== event.pointerId) {
      return;
    }

    const moved = Math.abs(event.clientX - dragState.startX) > 3 || Math.abs(event.clientY - dragState.startY) > 3;

    dragStateRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (!moved) {
      onSelectIncident?.(null);
    }

    window.setTimeout(() => {
      setIsDragging(false);
    }, 0);
  }

  return (
    <div
      ref={containerRef}
      className="relative h-[58vh] min-h-[420px] overflow-hidden rounded-[30px] border border-white/20 bg-[#eef6fd] shadow-[0_18px_65px_rgba(11,35,68,0.14)] lg:h-[calc(100vh-13rem)]"
    >
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(160,205,255,0.3),transparent_34%),linear-gradient(180deg,rgba(252,254,255,0.96)_0%,rgba(236,244,251,0.86)_100%)]" />

      <div
        className={`absolute left-0 top-0 origin-top-left touch-none ${isDragging ? "cursor-grabbing" : "cursor-grab"}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onPointerLeave={finishDrag}
        style={{
          width: `${MAP_SIZE}px`,
          height: `${MAP_SIZE}px`,
          transform: `translate(${translateX}px, ${translateY}px) scale(${scale})`,
        }}
      >
        {Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, index) => {
          const column = index % GRID_SIZE;
          const row = Math.floor(index / GRID_SIZE);
          const x = startTileX + column;
          const y = startTileY + row;

          return (
            <Image
              key={`${tileStyle}-${zoom}-${x}-${y}`}
              src={getTileUrl(tileStyle, zoom, x, y)}
              alt=""
              width={TILE_SIZE}
              height={TILE_SIZE}
              unoptimized
              draggable={false}
              className="absolute h-64 w-64 max-w-none select-none saturate-[1.06] brightness-[0.98] contrast-[1.01]"
              style={{
                left: `${column * TILE_SIZE}px`,
                top: `${row * TILE_SIZE}px`,
              }}
            />
          );
        })}

        <div className="absolute inset-0 bg-[linear-gradient(rgba(153,201,255,0.08)_1px,transparent_1px),linear-gradient(90deg,rgba(153,201,255,0.06)_1px,transparent_1px)] bg-[size:128px_128px] mix-blend-screen opacity-20" />

        {showHeatmap
          ? heatmapPoints.map((point, index) => {
              const left = (longitudeToTile(point.longitude, zoom) - startTileX) * TILE_SIZE;
              const top = (latitudeToTile(point.latitude, zoom) - startTileY) * TILE_SIZE;
              const intensity = Math.max(1, Math.min(10, point.intensity));
              const radius = 38 + intensity * 12;
              return (
                <div
                  key={`heat-${index}-${point.latitude}-${point.longitude}`}
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full"
                  style={{
                    left: `${left}px`,
                    top: `${top}px`,
                    width: `${radius * 2}px`,
                    height: `${radius * 2}px`,
                    background:
                      "radial-gradient(circle, rgba(255,70,56,0.58) 0%, rgba(254,203,0,0.34) 45%, rgba(254,203,0,0) 75%)",
                  }}
                />
              );
            })
          : null}

        {markers.map((marker) => {
          const selected = marker.id === selectedIncidentId;
          const markerScale = getMarkerScale(marker.severity, selected);
          const markerColor = getMarkerDisplayColor(marker.severity, selected);

          return (
            <button
              key={marker.id}
              type="button"
              data-map-marker="true"
              onClick={() => {
                if (!isDragging) {
                  onSelectIncident?.(selected ? null : marker.id);
                }
              }}
              className="group absolute flex h-14 w-14 -translate-x-1/2 -translate-y-full items-center justify-center rounded-full"
              style={{
                left: `${marker.left}px`,
                top: `${marker.top}px`,
              }}
              aria-label={marker.title}
            >
              <span
                className="pointer-events-none relative block h-11 w-9 origin-bottom transition-transform duration-300 group-hover:scale-110"
                style={{
                  filter: `drop-shadow(0 0 18px ${markerColor})`,
                  transform: `scale(${markerScale})`,
                }}
              >
                <span
                  className="absolute left-1/2 top-[2px] h-7 w-7 -translate-x-1/2 rounded-full border-2 border-white shadow-[0_6px_16px_rgba(15,23,42,0.22)]"
                  style={{
                    backgroundColor: markerColor,
                  }}
                />
                <span
                  className="absolute left-1/2 top-[18px] h-4 w-4 -translate-x-1/2 rotate-45 rounded-[4px] border-b-2 border-r-2 border-white"
                  style={{
                    backgroundColor: markerColor,
                  }}
                />
                <span className="absolute left-1/2 top-[9px] h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-white/95" />
              </span>
            </button>
          );
        })}

        {userLocation ? (
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2"
            style={{
              left: `${(longitudeToTile(userLocation.longitude, zoom) - startTileX) * TILE_SIZE}px`,
              top: `${(latitudeToTile(userLocation.latitude, zoom) - startTileY) * TILE_SIZE}px`,
            }}
          >
            <span className="block h-6 w-6 rounded-full border-2 border-white bg-[#7db2ff] shadow-[0_0_0_10px_rgba(125,178,255,0.2)]" />
          </div>
        ) : null}
      </div>

      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-2 p-4">
        <div className="rounded-full border border-white/60 bg-[rgba(255,255,255,0.92)] px-3 py-1 text-[11px] uppercase tracking-[0.2em] text-[#27425d] shadow-sm backdrop-blur">
          {cityLabel ?? "Bản đồ thành phố"}
        </div>
        <div className="pointer-events-auto flex items-center gap-2">
          {onTileStyleChange ? (
            <div className="flex overflow-hidden rounded-full border border-white/60 bg-[rgba(255,255,255,0.94)] text-[11px] font-semibold text-[#17324c] shadow-sm backdrop-blur">
              {(
                [
                  ["osm", "OSM chuẩn"],
                  ["light", "Sáng"],
                  ["satellite", "Vệ tinh"],
                ] as const
              ).map(([styleKey, label]) => (
                <button
                  key={styleKey}
                  type="button"
                  onClick={() => onTileStyleChange(styleKey)}
                  className={
                    tileStyle === styleKey
                      ? "bg-[#17324c] px-2.5 py-1 text-white"
                      : "px-2.5 py-1 transition hover:bg-white"
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}
          <div className="hidden rounded-full border border-white/60 bg-[rgba(255,255,255,0.92)] px-3 py-1 text-[11px] uppercase tracking-[0.2em] text-[#27425d] shadow-sm backdrop-blur sm:block">
            Kéo để di chuyển | Thu phóng {zoom}
          </div>
        </div>
      </div>

      <div className="absolute right-4 top-14 z-10 flex flex-col gap-2">
        <button
          type="button"
          onClick={() => void toggleFullscreen()}
          className="block"
          aria-label={isFullscreen ? "Thu nhỏ bản đồ" : "Toàn màn hình"}
          title={isFullscreen ? "Thu nhỏ bản đồ" : "Toàn màn hình"}
        >
          <MapControlIcon label={isFullscreen ? "Thu nhỏ bản đồ" : "Toàn màn hình"}>
            {isFullscreen ? (
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M9 15H5v4" />
                <path d="M15 9h4V5" />
                <path d="M5 19l5-5" />
                <path d="M19 5l-5 5" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M9 3H5v4" />
                <path d="M15 3h4v4" />
                <path d="M9 21H5v-4" />
                <path d="M15 21h4v-4" />
                <path d="M5 5l5 5" />
                <path d="M19 5l-5 5" />
                <path d="M5 19l5-5" />
                <path d="M19 19l-5-5" />
              </svg>
            )}
          </MapControlIcon>
        </button>

        <button
          type="button"
          onClick={recenterMap}
          className="block"
          aria-label="Định vị lại vị trí"
          title="Định vị lại vị trí"
        >
          <MapControlIcon label="Định vị lại vị trí">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2">
              <circle cx="12" cy="12" r="3.5" />
              <path d="M12 2v3" />
              <path d="M12 19v3" />
              <path d="M2 12h3" />
              <path d="M19 12h3" />
              <circle cx="12" cy="12" r="8" opacity="0.38" />
            </svg>
          </MapControlIcon>
        </button>

        <div className="overflow-hidden rounded-2xl border border-white/60 bg-[rgba(255,255,255,0.94)] shadow-[0_10px_30px_rgba(15,36,63,0.12)] backdrop-blur">
          <button
            type="button"
            onClick={() => adjustZoom(1)}
            className="block w-11 px-3 py-2 text-[#17324c] transition hover:bg-white"
            aria-label="Phóng to bản đồ"
            title="Phóng to bản đồ"
          >
            <svg viewBox="0 0 24 24" className="mx-auto h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.4">
              <path d="M12 5v14" />
              <path d="M5 12h14" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => adjustZoom(-1)}
            className="block w-11 border-t border-slate-200 px-3 py-2 text-[#17324c] transition hover:bg-white"
            aria-label="Thu nhỏ bản đồ"
            title="Thu nhỏ bản đồ"
          >
            <svg viewBox="0 0 24 24" className="mx-auto h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.4">
              <path d="M5 12h14" />
            </svg>
          </button>
        </div>
      </div>

      {selectedIncident && popupPosition ? (
        <IncidentPopup
          incident={selectedIncident}
          position={popupPosition}
          onVoteIncident={onVoteIncident}
          onCommentIncident={onCommentIncident}
        />
      ) : null}
    </div>
  );
}
