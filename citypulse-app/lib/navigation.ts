function isFiniteCoord(lat?: number | null, lng?: number | null): lat is number {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Builds a Google Maps driving directions URL targeting the incident coordinates.
 */
export function buildGoogleMapsDirectionsUrl(
  destLat: number,
  destLng: number,
  originLat?: number | null,
  originLng?: number | null,
): string {
  const dest = isFiniteCoord(destLat, destLng) ? `${destLat},${destLng}` : "0,0";
  const parts = [`api=1`, `destination=${dest}`, `travelmode=driving`];
  if (isFiniteCoord(originLat, originLng)) {
    parts.push(`origin=${originLat},${originLng}`);
  }
  return `https://www.google.com/maps/dir/?${parts.join("&")}`;
}

/**
 * Builds an Apple Maps driving directions URL targeting the incident coordinates.
 */
export function buildAppleMapsDirectionsUrl(
  destLat: number,
  destLng: number,
  originLat?: number | null,
  originLng?: number | null,
): string {
  const dest = isFiniteCoord(destLat, destLng) ? `${destLat},${destLng}` : "0,0";
  const parts = [`daddr=${dest}`, `dirflg=d`];
  if (isFiniteCoord(originLat, originLng)) {
    parts.push(`saddr=${originLat},${originLng}`);
  }
  return `https://maps.apple.com/?${parts.join("&")}`;
}

/**
 * Formats a distance in meters into Vietnamese ("m" or "km").
 */
export function formatDistanceMeters(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) {
    return "0 m";
  }
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  const km = meters / 1000;
  const formatted = new Intl.NumberFormat("vi-VN", {
    maximumFractionDigits: km >= 10 ? 1 : 2,
  }).format(km);
  return `${formatted} km`;
}

/**
 * Formats a duration in seconds into Vietnamese ("phút" / "giờ").
 */
export function formatDurationSeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return "1 phút";
  }
  const totalMinutes = Math.max(1, Math.round(seconds / 60));
  if (totalMinutes < 60) {
    return `${totalMinutes} phút`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const remainingMinutes = totalMinutes % 60;
  return remainingMinutes > 0 ? `${hours} giờ ${remainingMinutes} phút` : `${hours} giờ`;
}
