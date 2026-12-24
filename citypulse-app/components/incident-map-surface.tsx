"use client";

import Image from "next/image";
import Link from "next/link";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import {
  getMediaUrl,
  type HeatmapPoint,
  type Incident,
  type RoutePoint,
  type RouteResponse,
} from "@/lib/api";
import { formatCategoryLabel, severityLabels, slaStatusLabels, statusLabels } from "@/lib/site-data";

const TILE_SIZE = 256;
const MIN_ZOOM = 11;
const MAX_ZOOM = 18;
const POPUP_WIDTH = 312;
const POPUP_HEIGHT = 252;
const POPUP_GAP = 16;
const MAP_EDGE_PADDING = 14;

export const DEFAULT_MAP_CENTER: MapCoordinate = {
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
  focusToken?: number;
  userLocation?: MapCoordinate | null;
  cityLabel?: string;
  selectedIncidentId?: string | null;
  onSelectIncident?: (incidentId: string | null) => void;
  onVoteIncident?: (incidentId: string) => void;
  onCommentIncident?: (incidentId: string) => void;
  route?: RouteResponse | null;
  routeOrigin?: RoutePoint | null;
  onRequestDirections?: (incidentId: string) => void;
  watchedIncidentIds?: Set<string> | string[];
  onToggleWatchIncident?: (incidentId: string) => void;
  watchPendingId?: string | null;
  onCenterChange?: (coordinate: MapCoordinate) => void;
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

function normalizeLongitude(longitude: number): number {
  const wrapped = ((((longitude + 180) % 360) + 360) % 360) - 180;
  return wrapped === -180 && longitude > 0 ? 180 : wrapped;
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
  return normalizeLongitude((tileX / 2 ** zoom) * 360 - 180);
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

function getPreferredCenter(incidents: Incident[], requestedCenter: MapCoordinate | null): MapCoordinate {
  if (requestedCenter) {
    return requestedCenter;
  }

  if (incidents.length === 0) {
    return DEFAULT_MAP_CENTER;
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
      return "border-rose-400/45 bg-rose-500/20 text-rose-200";
    case "HIGH":
      return "border-amber-400/45 bg-amber-400/20 text-amber-200";
    case "MEDIUM":
      return "border-sky-400/45 bg-sky-400/20 text-sky-100";
    default:
      return "border-emerald-400/45 bg-emerald-400/20 text-emerald-100";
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

function buildCompactPopupPosition(
  popupAnchor: PopupAnchor | null,
  containerSize: { width: number; height: number },
): PopupPosition | null {
  if (!popupAnchor || containerSize.width <= 0 || containerSize.height <= 0) {
    return null;
  }

  const popupWidth = Math.min(POPUP_WIDTH, Math.max(220, containerSize.width - 24));
  const canOpenRight = popupAnchor.left + POPUP_GAP + popupWidth + MAP_EDGE_PADDING <= containerSize.width;
  const preferredLeft = canOpenRight ? popupAnchor.left + POPUP_GAP : popupAnchor.left - popupWidth - POPUP_GAP;

  return {
    left: clamp(
      preferredLeft,
      MAP_EDGE_PADDING,
      Math.max(MAP_EDGE_PADDING, containerSize.width - popupWidth - MAP_EDGE_PADDING),
    ),
    top: clamp(
      popupAnchor.top - POPUP_HEIGHT / 2,
      58,
      Math.max(58, containerSize.height - POPUP_HEIGHT - MAP_EDGE_PADDING),
    ),
    direction: canOpenRight ? "right" : "left",
  };
}

function MapControlIcon({
  children,
  label,
}: {
  children: ReactNode;
  label: string;
}) {
  return (
    <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-[#0d131d]/92 text-slate-100 shadow-[0_10px_28px_rgba(0,0,0,0.45)] backdrop-blur transition hover:border-primary/60 hover:bg-[#151e2c]">
      <span className="sr-only">{label}</span>
      {children}
    </span>
  );
}

function CompactIncidentPreview({
  incident,
  position,
  isMobileLayout,
  isWatching,
  watchPending,
  hasActiveRoute,
  onClose,
  onRequestDirections,
  onToggleWatchIncident,
}: {
  incident: Incident;
  position: PopupPosition;
  isMobileLayout: boolean;
  isWatching: boolean;
  watchPending: boolean;
  hasActiveRoute: boolean;
  onClose: () => void;
  onRequestDirections?: (incidentId: string) => void;
  onToggleWatchIncident?: (incidentId: string) => void;
}) {
  const thumb = incident.images[0] ?? null;

  return (
    <article
      data-map-popup="true"
      className={
        isMobileLayout
          ? "absolute inset-x-3 bottom-3 z-20 rounded-2xl border border-white/[0.14] bg-[#0a0f18]/95 p-3.5 text-white shadow-[0_20px_50px_rgba(0,0,0,0.65)] backdrop-blur-xl"
          : "absolute z-20 w-[312px] rounded-2xl border border-white/[0.14] bg-[#0a0f18]/95 p-3.5 text-white shadow-[0_20px_50px_rgba(0,0,0,0.65)] backdrop-blur-xl"
      }
      style={
        isMobileLayout
          ? undefined
          : {
              left: `${position.left}px`,
              top: `${position.top}px`,
            }
      }
    >
      <div className="flex items-start gap-3">
        {thumb ? (
          <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#151e2c]">
            <Image
              src={getMediaUrl(thumb.imageUrl)}
              alt={thumb.originalFilename ?? incident.title}
              fill
              sizes="56px"
              unoptimized
              className="object-cover"
            />
          </div>
        ) : (
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#151e2c] text-[10px] font-bold uppercase tracking-[0.12em] text-text-secondary">
            Sự cố
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="truncate text-[11px] font-semibold uppercase tracking-[0.12em] text-primary">
              {formatCategory(incident.category)}
            </p>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng thẻ xem nhanh"
              className=" -mr-1 -mt-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-text-secondary transition hover:bg-white/10 hover:text-white"
            >
              ×
            </button>
          </div>
          <h3 className="mt-0.5 line-clamp-2 text-sm font-bold leading-5 text-white">
            {incident.title}
          </h3>
          <p className="mt-1 truncate text-xs text-text-secondary">
            {incident.district} · {incident.address}
          </p>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <span
          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.1em] ${getSeverityBadgeClass(incident.severity)}`}
        >
          {severityLabels[incident.severity]}
        </span>
        <span className="rounded-full border border-white/12 bg-[#151e2c] px-2 py-0.5 text-[10px] font-semibold text-slate-200">
          {formatStatus(incident.status)}
        </span>
        {incident.slaStatus ? (
          <span className="rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
            {slaStatusLabels[incident.slaStatus] ?? incident.slaStatus}
          </span>
        ) : null}
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => onRequestDirections?.(incident.id)}
          className={`rounded-xl px-2.5 py-2 text-xs font-bold transition ${
            hasActiveRoute
              ? "border border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
              : "bg-primary text-[#04152d] hover:brightness-110"
          }`}
        >
          {hasActiveRoute ? "Đang dẫn đường" : "Chỉ đường"}
        </button>

        <button
          type="button"
          disabled={watchPending || !onToggleWatchIncident}
          onClick={() => onToggleWatchIncident?.(incident.id)}
          className={`rounded-xl border px-2.5 py-2 text-xs font-semibold transition disabled:opacity-60 ${
            isWatching
              ? "border-amber-400/50 bg-amber-400/15 text-amber-200"
              : "border-white/12 bg-[#151e2c] text-slate-100 hover:border-primary/50"
          }`}
        >
          {watchPending ? "Đang lưu..." : isWatching ? "Đang theo dõi" : "Theo dõi"}
        </button>

        <Link
          href={`/incidents/${incident.id}`}
          className="inline-flex items-center justify-center rounded-xl border border-white/12 bg-[#151e2c] px-2.5 py-2 text-center text-xs font-semibold text-white transition hover:border-primary/50"
        >
          Chi tiết
        </Link>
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
  focusToken,
  userLocation,
  cityLabel,
  selectedIncidentId,
  onSelectIncident,
  route = null,
  routeOrigin = null,
  onRequestDirections,
  watchedIncidentIds,
  onToggleWatchIncident,
  watchPendingId = null,
  onCenterChange,
}: IncidentMapSurfaceProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<DragState | null>(null);
  const hasUserInteractedRef = useRef(false);
  const initialCenterAppliedRef = useRef(false);
  const lastAppliedCenterPropRef = useRef<string | null>(null);
  const lastFocusTokenRef = useRef<number | undefined>(focusToken);
  const lastFittedRouteKeyRef = useRef<string | null>(null);

  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
  const initialPreferredCenter = useMemo(
    () => getPreferredCenter(incidents, center ?? null),
    // Only used on initial mount before user interaction
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [mapCenter, setMapCenter] = useState<MapCoordinate>(initialPreferredCenter);
  const [zoom, setZoom] = useState(13);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const watchedSet = useMemo(() => {
    if (!watchedIncidentIds) {
      return new Set<string>();
    }
    return watchedIncidentIds instanceof Set ? watchedIncidentIds : new Set(watchedIncidentIds);
  }, [watchedIncidentIds]);

  useLayoutEffect(() => {
    const element = containerRef.current;
    if (!element) {
      return;
    }

    const updateSize = () => {
      const rect = element.getBoundingClientRect();
      setContainerSize((prev) =>
        Math.abs(prev.width - rect.width) < 0.5 && Math.abs(prev.height - rect.height) < 0.5
          ? prev
          : { width: rect.width, height: rect.height },
      );
    };

    updateSize();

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

  // Apply initial preferred center once incidents arrive if user hasn't interacted yet,
  // or when explicit center / focusToken changes. Never clobber mapCenter on background SSE updates.
  useEffect(() => {
    const centerKey = center ? `${center.latitude.toFixed(6)},${center.longitude.toFixed(6)}` : null;
    const focusChanged = focusToken !== undefined && focusToken !== lastFocusTokenRef.current;

    if (focusChanged && center) {
      lastFocusTokenRef.current = focusToken;
      lastAppliedCenterPropRef.current = centerKey;
      hasUserInteractedRef.current = true;
      setMapCenter(center);
      return;
    }

    if (center && centerKey !== lastAppliedCenterPropRef.current && !hasUserInteractedRef.current) {
      lastAppliedCenterPropRef.current = centerKey;
      initialCenterAppliedRef.current = true;
      setMapCenter(center);
      return;
    }

    if (!initialCenterAppliedRef.current && !hasUserInteractedRef.current && incidents.length > 0 && !center) {
      initialCenterAppliedRef.current = true;
      setMapCenter(getPreferredCenter(incidents, null));
    }
  }, [center, focusToken, incidents]);

  useEffect(() => {
    onCenterChange?.(mapCenter);
  }, [mapCenter, onCenterChange]);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement === containerRef.current);
    };

    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  const selectedIncident = useMemo(
    () => incidents.find((incident) => incident.id === selectedIncidentId) ?? null,
    [incidents, selectedIncidentId],
  );

  // Auto-fit zoom and center smoothly whenever a route is loaded/activated
  useEffect(() => {
    if (!route || route.geometry.length === 0 || containerSize.width <= 0 || containerSize.height <= 0) {
      if (!route) {
        lastFittedRouteKeyRef.current = null;
      }
      return;
    }

    const points: RoutePoint[] = [...route.geometry];
    if (routeOrigin) {
      points.push(routeOrigin);
    }
    if (selectedIncident) {
      points.push({ latitude: selectedIncident.latitude, longitude: selectedIncident.longitude });
    }

    const first = points[0];
    const last = points[points.length - 1];
    const routeKey = `${points.length}:${first.latitude.toFixed(5)},${first.longitude.toFixed(5)}->${last.latitude.toFixed(5)},${last.longitude.toFixed(5)}`;
    if (lastFittedRouteKeyRef.current === routeKey) {
      return;
    }
    lastFittedRouteKeyRef.current = routeKey;
    hasUserInteractedRef.current = true;

    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLon = Infinity;
    let maxLon = -Infinity;

    for (const point of points) {
      if (point.latitude < minLat) minLat = point.latitude;
      if (point.latitude > maxLat) maxLat = point.latitude;
      if (point.longitude < minLon) minLon = point.longitude;
      if (point.longitude > maxLon) maxLon = point.longitude;
    }

    const availableWidth = Math.max(160, containerSize.width - 110);
    const availableHeight = Math.max(160, containerSize.height - 130);

    let bestZoom = 12;
    for (let z = 16; z >= MIN_ZOOM; z -= 1) {
      const spanX = Math.abs(longitudeToTile(maxLon, z) - longitudeToTile(minLon, z)) * TILE_SIZE;
      const spanY = Math.abs(latitudeToTile(minLat, z) - latitudeToTile(maxLat, z)) * TILE_SIZE;
      if (spanX <= availableWidth && spanY <= availableHeight) {
        bestZoom = z;
        break;
      }
      bestZoom = z;
    }

    const midTileX = (longitudeToTile(minLon, bestZoom) + longitudeToTile(maxLon, bestZoom)) / 2;
    const midTileY = (latitudeToTile(minLat, bestZoom) + latitudeToTile(maxLat, bestZoom)) / 2;

    setZoom(bestZoom);
    setMapCenter({
      latitude: clampLatitude(tileToLatitude(midTileY, bestZoom)),
      longitude: tileToLongitude(midTileX, bestZoom),
    });
  }, [containerSize.height, containerSize.width, route, routeOrigin, selectedIncident]);

  const worldTileCount = 2 ** zoom;
  const centerWorldX = longitudeToTile(mapCenter.longitude, zoom) * TILE_SIZE;
  const centerWorldY = latitudeToTile(mapCenter.latitude, zoom) * TILE_SIZE;
  const viewLeft = Math.round(centerWorldX - containerSize.width / 2);
  const viewTop = Math.round(centerWorldY - containerSize.height / 2);

  const tiles = useMemo(() => {
    if (containerSize.width <= 0 || containerSize.height <= 0) {
      return [];
    }

    const minTileX = Math.floor(viewLeft / TILE_SIZE);
    const maxTileX = Math.floor((viewLeft + containerSize.width) / TILE_SIZE);
    const minTileY = Math.floor(viewTop / TILE_SIZE);
    const maxTileY = Math.floor((viewTop + containerSize.height) / TILE_SIZE);

    const items: Array<{ key: string; url: string; left: number; top: number }> = [];
    for (let ty = minTileY; ty <= maxTileY; ty += 1) {
      if (ty < 0 || ty >= worldTileCount) {
        continue;
      }
      for (let tx = minTileX; tx <= maxTileX; tx += 1) {
        const wrappedX = ((tx % worldTileCount) + worldTileCount) % worldTileCount;
        items.push({
          key: `${tileStyle}-${zoom}-${tx}-${ty}`,
          url: getTileUrl(tileStyle, zoom, wrappedX, ty),
          left: tx * TILE_SIZE - viewLeft,
          top: ty * TILE_SIZE - viewTop,
        });
      }
    }
    return items;
  }, [containerSize.height, containerSize.width, tileStyle, viewLeft, viewTop, worldTileCount, zoom]);

  const markers = useMemo<Marker[]>(() => {
    if (containerSize.width <= 0 || containerSize.height <= 0) {
      return [];
    }

    return incidents.map((incident) => ({
      id: incident.id,
      left: longitudeToTile(incident.longitude, zoom) * TILE_SIZE - viewLeft,
      top: latitudeToTile(incident.latitude, zoom) * TILE_SIZE - viewTop,
      title: incident.title,
      district: incident.district,
      category: incident.category,
      severity: incident.severity,
      status: incident.status,
    }));
  }, [containerSize.height, containerSize.width, incidents, viewLeft, viewTop, zoom]);

  const routeSvgData = useMemo(() => {
    if (!route || route.geometry.length === 0 || containerSize.width <= 0 || containerSize.height <= 0) {
      return null;
    }

    const projected = route.geometry.map((point) => ({
      x: longitudeToTile(point.longitude, zoom) * TILE_SIZE - viewLeft,
      y: latitudeToTile(point.latitude, zoom) * TILE_SIZE - viewTop,
    }));

    const pointsAttr = projected.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
    const originCoord = routeOrigin ?? route.geometry[0];
    const destCoord = selectedIncident
      ? { latitude: selectedIncident.latitude, longitude: selectedIncident.longitude }
      : route.geometry[route.geometry.length - 1];

    const originPx = {
      x: longitudeToTile(originCoord.longitude, zoom) * TILE_SIZE - viewLeft,
      y: latitudeToTile(originCoord.latitude, zoom) * TILE_SIZE - viewTop,
    };
    const destPx = {
      x: longitudeToTile(destCoord.longitude, zoom) * TILE_SIZE - viewLeft,
      y: latitudeToTile(destCoord.latitude, zoom) * TILE_SIZE - viewTop,
    };

    return { pointsAttr, originPx, destPx };
  }, [containerSize.height, containerSize.width, route, routeOrigin, selectedIncident, viewLeft, viewTop, zoom]);

  const selectedMarker = markers.find((marker) => marker.id === selectedIncidentId) ?? null;
  const popupPosition = buildCompactPopupPosition(
    selectedMarker ? { left: selectedMarker.left, top: selectedMarker.top } : null,
    containerSize,
  );
  const isMobileLayout = containerSize.width > 0 && containerSize.width < 640;

  function adjustZoom(delta: number): void {
    hasUserInteractedRef.current = true;
    setZoom((current) => clamp(current + delta, MIN_ZOOM, MAX_ZOOM));
  }

  function recenterMap(): void {
    hasUserInteractedRef.current = true;
    if (userLocation) {
      setMapCenter(userLocation);
      return;
    }
    if (center) {
      setMapCenter(center);
      return;
    }
    setMapCenter(getPreferredCenter(incidents, null));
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
    if (
      target instanceof Element &&
      (target.closest("[data-map-marker='true']") ||
        target.closest("[data-map-popup='true']") ||
        target.closest("[data-map-controls='true']"))
    ) {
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
    if (!dragState || dragState.pointerId !== event.pointerId) {
      return;
    }

    const deltaX = event.clientX - dragState.startX;
    const deltaY = event.clientY - dragState.startY;

    if (!isDragging && (Math.abs(deltaX) > 3 || Math.abs(deltaY) > 3)) {
      setIsDragging(true);
      hasUserInteractedRef.current = true;
    }

    const nextTileX = longitudeToTile(dragState.center.longitude, zoom) - deltaX / TILE_SIZE;
    const nextTileY = clamp(
      latitudeToTile(dragState.center.latitude, zoom) - deltaY / TILE_SIZE,
      0,
      worldTileCount,
    );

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
      const target = event.target;
      const clickedInteractive =
        target instanceof Element &&
        (target.closest("[data-map-marker='true']") ||
          target.closest("[data-map-popup='true']") ||
          target.closest("[data-map-controls='true']"));
      if (!clickedInteractive) {
        onSelectIncident?.(null);
      }
    }

    window.setTimeout(() => {
      setIsDragging(false);
    }, 0);
  }

  return (
    <div
      ref={containerRef}
      data-map-canvas="true"
      className={`relative h-[56vh] min-h-[380px] w-full overflow-hidden rounded-3xl border border-white/[0.1] bg-[#0a121f] shadow-[0_22px_65px_rgba(0,0,0,0.45)] touch-none select-none lg:h-[calc(100vh-11.5rem)] lg:min-h-[540px] ${
        isDragging ? "cursor-grabbing" : "cursor-grab"
      }`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onDoubleClick={(event) => {
        const target = event.target;
        if (
          target instanceof Element &&
          (target.closest("[data-map-marker='true']") ||
            target.closest("[data-map-popup='true']") ||
            target.closest("[data-map-controls='true']"))
        ) {
          return;
        }
        adjustZoom(1);
      }}
    >
      {/* 1:1 Native Viewport Tiles */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden bg-[#0c1626]">
        {tiles.map((tile) => (
          <Image
            key={tile.key}
            src={tile.url}
            alt=""
            width={TILE_SIZE}
            height={TILE_SIZE}
            unoptimized
            draggable={false}
            className={`absolute h-[256px] w-[256px] max-w-none select-none ${
              tileStyle === "osm"
                ? "brightness-[0.94] contrast-[1.03] saturate-[1.04]"
                : tileStyle === "light"
                  ? "brightness-[0.96] contrast-[1.02]"
                  : ""
            }`}
            style={{
              left: `${tile.left}px`,
              top: `${tile.top}px`,
            }}
          />
        ))}
      </div>

      {/* Heatmap layer */}
      {showHeatmap && containerSize.width > 0
        ? heatmapPoints.map((point, index) => {
            const left = longitudeToTile(point.longitude, zoom) * TILE_SIZE - viewLeft;
            const top = latitudeToTile(point.latitude, zoom) * TILE_SIZE - viewTop;
            const intensity = Math.max(1, Math.min(10, point.intensity));
            const radius = 36 + intensity * 11;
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

      {/* In-app Route SVG Overlay */}
      {routeSvgData ? (
        <svg
          data-map-route-svg="true"
          className="pointer-events-none absolute inset-0 z-[5] h-full w-full overflow-visible"
          width={containerSize.width}
          height={containerSize.height}
          viewBox={`0 0 ${containerSize.width} ${containerSize.height}`}
        >
          <defs>
            <filter id="citypulse-route-glow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="3.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <polyline
            fill="none"
            stroke="rgba(37, 99, 235, 0.42)"
            strokeWidth="10"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={routeSvgData.pointsAttr}
            filter="url(#citypulse-route-glow)"
          />
          <polyline
            fill="none"
            stroke="#06090f"
            strokeWidth="6.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={routeSvgData.pointsAttr}
          />
          <polyline
            fill="none"
            stroke="#60a5fa"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={route?.mode === "fallback" ? "8 6" : undefined}
            points={routeSvgData.pointsAttr}
          />

          {/* Destination ring */}
          <circle
            cx={routeSvgData.destPx.x}
            cy={routeSvgData.destPx.y}
            r="16"
            fill="rgba(32, 148, 243, 0.16)"
            stroke="#60a5fa"
            strokeWidth="2.5"
          />

          {/* Origin dot */}
          <circle
            cx={routeSvgData.originPx.x}
            cy={routeSvgData.originPx.y}
            r="8"
            fill="#10b981"
            stroke="#ffffff"
            strokeWidth="2.5"
          />
        </svg>
      ) : null}

      {routeSvgData ? (
        <div
          className="pointer-events-none absolute z-[6] -translate-x-1/2 -translate-y-[calc(100%+12px)] whitespace-nowrap rounded-full border border-emerald-400/50 bg-[#06090f]/92 px-2.5 py-1 text-[10px] font-bold text-emerald-200 shadow-lg"
          style={{
            left: `${routeSvgData.originPx.x}px`,
            top: `${routeSvgData.originPx.y}px`,
          }}
        >
          Điểm xuất phát
        </div>
      ) : null}

      {/* Incident Markers */}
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
            className={`group absolute flex h-12 w-12 -translate-x-1/2 -translate-y-full items-center justify-center rounded-full ${
              selected ? "z-[12]" : "z-[8]"
            }`}
            style={{
              left: `${marker.left}px`,
              top: `${marker.top}px`,
            }}
            aria-label={marker.title}
          >
            <span
              className="pointer-events-none relative block h-10 w-8 origin-bottom transition-transform duration-200 group-hover:scale-110"
              style={{
                filter: `drop-shadow(0 0 14px ${markerColor})`,
                transform: `scale(${markerScale})`,
              }}
            >
              <span
                className="absolute left-1/2 top-[2px] h-6 w-6 -translate-x-1/2 rounded-full border-2 border-white shadow-[0_6px_14px_rgba(15,23,42,0.3)]"
                style={{
                  backgroundColor: markerColor,
                }}
              />
              <span
                className="absolute left-1/2 top-[16px] h-3.5 w-3.5 -translate-x-1/2 rotate-45 rounded-[3px] border-b-2 border-r-2 border-white"
                style={{
                  backgroundColor: markerColor,
                }}
              />
              <span className="absolute left-1/2 top-[8px] h-2 w-2 -translate-x-1/2 rounded-full bg-white/95" />
            </span>
          </button>
        );
      })}

      {/* User GPS Indicator */}
      {userLocation && containerSize.width > 0 ? (
        <div
          className="pointer-events-none absolute z-[9] -translate-x-1/2 -translate-y-1/2"
          style={{
            left: `${longitudeToTile(userLocation.longitude, zoom) * TILE_SIZE - viewLeft}px`,
            top: `${latitudeToTile(userLocation.latitude, zoom) * TILE_SIZE - viewTop}px`,
          }}
        >
          <span className="block h-5 w-5 rounded-full border-2 border-white bg-[#2563eb] shadow-[0_0_0_8px_rgba(37,99,235,0.28)]" />
        </div>
      ) : null}

      {/* Top HUD Bar */}
      <div
        data-map-controls="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-start justify-between gap-2 p-3 sm:p-4"
      >
        <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-white/15 bg-[#06090f]/88 px-3 py-1.5 text-[11px] font-semibold tracking-[0.06em] text-slate-100 shadow-lg backdrop-blur">
          <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" />
          <span>{cityLabel ?? "Bản đồ sự cố đô thị"}</span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          {onTileStyleChange ? (
            <div className="flex overflow-hidden rounded-full border border-white/15 bg-[#06090f]/90 text-[11px] font-semibold text-slate-200 shadow-lg backdrop-blur">
              {(
                [
                  ["osm", "OSM"],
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
                      ? "bg-primary px-2.5 py-1.5 text-[#04152d]"
                      : "px-2.5 py-1.5 transition hover:bg-white/10 hover:text-white"
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}

          <div className="hidden rounded-full border border-white/15 bg-[#06090f]/88 px-3 py-1.5 text-[11px] font-medium text-slate-200 shadow-lg backdrop-blur sm:block">
            Thu phóng {zoom}
          </div>
        </div>
      </div>

      {/* Right-side Map Controls */}
      <div data-map-controls="true" className="absolute right-3 top-14 z-10 flex flex-col gap-2 sm:right-4">
        <button
          type="button"
          onClick={() => void toggleFullscreen()}
          className="block"
          aria-label={isFullscreen ? "Thu nhỏ bản đồ" : "Toàn màn hình"}
          title={isFullscreen ? "Thu nhỏ bản đồ" : "Toàn màn hình"}
        >
          <MapControlIcon label={isFullscreen ? "Thu nhỏ bản đồ" : "Toàn màn hình"}>
            {isFullscreen ? (
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M9 15H5v4" />
                <path d="M15 9h4V5" />
                <path d="M5 19l5-5" />
                <path d="M19 5l-5 5" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2">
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
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2">
              <circle cx="12" cy="12" r="3.5" />
              <path d="M12 2v3" />
              <path d="M12 19v3" />
              <path d="M2 12h3" />
              <path d="M19 12h3" />
              <circle cx="12" cy="12" r="8" opacity="0.38" />
            </svg>
          </MapControlIcon>
        </button>

        <div className="overflow-hidden rounded-xl border border-white/15 bg-[#0d131d]/92 shadow-[0_10px_28px_rgba(0,0,0,0.45)] backdrop-blur">
          <button
            type="button"
            onClick={() => adjustZoom(1)}
            className="block w-10 px-2.5 py-2 text-slate-100 transition hover:bg-[#151e2c]"
            aria-label="Phóng to bản đồ"
            title="Phóng to bản đồ"
          >
            <svg viewBox="0 0 24 24" className="mx-auto h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4">
              <path d="M12 5v14" />
              <path d="M5 12h14" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => adjustZoom(-1)}
            className="block w-10 border-t border-white/10 px-2.5 py-2 text-slate-100 transition hover:bg-[#151e2c]"
            aria-label="Thu nhỏ bản đồ"
            title="Thu nhỏ bản đồ"
          >
            <svg viewBox="0 0 24 24" className="mx-auto h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4">
              <path d="M5 12h14" />
            </svg>
          </button>
        </div>
      </div>

      {/* Compact Pin Preview */}
      {selectedIncident && popupPosition ? (
        <CompactIncidentPreview
          incident={selectedIncident}
          position={popupPosition}
          isMobileLayout={isMobileLayout}
          isWatching={watchedSet.has(selectedIncident.id)}
          watchPending={watchPendingId === selectedIncident.id}
          hasActiveRoute={Boolean(route && route.geometry.length > 0)}
          onClose={() => onSelectIncident?.(null)}
          onRequestDirections={onRequestDirections}
          onToggleWatchIncident={onToggleWatchIncident}
        />
      ) : null}
    </div>
  );
}
