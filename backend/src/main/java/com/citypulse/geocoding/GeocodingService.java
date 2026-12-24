package com.citypulse.geocoding;

import com.citypulse.common.ApiException;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.util.UriBuilder;

@Service
public class GeocodingService {
  private static final Duration SEARCH_CACHE_TTL = Duration.ofMinutes(5);
  private static final Duration REVERSE_CACHE_TTL = Duration.ofMinutes(10);
  private static final Duration ROUTE_CACHE_TTL = Duration.ofMinutes(5);
  private static final int MAX_CACHE_ENTRIES = 512;

  private final RestClient restClient;
  private final RestClient routingClient;
  private final GeocodingProperties properties;
  private final Map<String, CacheEntry<List<GeocodingSearchResult>>> searchCache = boundedLruCache();
  private final Map<String, CacheEntry<ReverseGeocodingResult>> reverseCache = boundedLruCache();
  private final Map<String, CacheEntry<RouteResponse>> routeCache = boundedLruCache();

  private static <T> Map<String, CacheEntry<T>> boundedLruCache() {
    return Collections.synchronizedMap(
        new LinkedHashMap<String, CacheEntry<T>>(64, 0.75f, true) {
          @Override
          protected boolean removeEldestEntry(Map.Entry<String, CacheEntry<T>> eldest) {
            return size() > MAX_CACHE_ENTRIES;
          }
        });
  }

  public GeocodingService(RestClient geocodingRestClient, GeocodingProperties properties) {
    this(geocodingRestClient, properties, null);
  }

  @Autowired
  public GeocodingService(
      @Qualifier("geocodingRestClient") RestClient geocodingRestClient,
      GeocodingProperties properties,
      @Qualifier("routingRestClient") RestClient routingRestClient) {
    this.restClient = geocodingRestClient;
    this.properties = properties;
    this.routingClient = routingRestClient;
  }

  public List<GeocodingSearchResult> search(
      String rawQuery,
      String rawDistrict,
      Double latitude,
      Double longitude,
      Integer requestedLimit) {
    String query = normalize(rawQuery);
    if (latitude != null) {
      validateLatitude(latitude);
    }
    if (longitude != null) {
      validateLongitude(longitude);
    }
    if (!StringUtils.hasText(query)) {
      return List.of();
    }

    String district = normalize(rawDistrict);
    int limit = clampLimit(requestedLimit);
    String cacheKey = searchCacheKey(query, district, latitude, longitude, limit);
    List<GeocodingSearchResult> cached = getCached(searchCache, cacheKey, SEARCH_CACHE_TTL);
    if (cached != null) {
      return cached;
    }

    LinkedHashSet<String> candidateQueries = buildCandidateQueries(query, district);
    LinkedHashMap<String, GeocodingSearchResult> unique = new LinkedHashMap<>();
    boolean fallbackNeeded = false;

    for (String candidateQuery : candidateQueries) {
      List<NominatimSearchItem> items;
      try {
        items = fetchSearchResults(candidateQuery, latitude, longitude, limit);
      } catch (RestClientException error) {
        fallbackNeeded = true;
        break;
      }

      for (NominatimSearchItem item : items) {
        GeocodingSearchResult result = toSearchResult(item, candidateQuery);
        String key = uniqueKey(result);
        unique.putIfAbsent(key, result);
        if (unique.size() >= limit) {
          List<GeocodingSearchResult> results = new ArrayList<>(unique.values());
          putCached(searchCache, cacheKey, results);
          return results;
        }
      }

      if (!unique.isEmpty()) {
        break;
      }
    }

    if (fallbackNeeded || unique.isEmpty()) {
      List<GeocodingSearchResult> fallbackResults = VietnamGazetteer.search(query, district, latitude, longitude, limit);
      if (!fallbackResults.isEmpty()) {
        putCached(searchCache, cacheKey, fallbackResults);
        return fallbackResults;
      }
    }

    List<GeocodingSearchResult> results = new ArrayList<>(unique.values());
    putCached(searchCache, cacheKey, results);
    return results;
  }

  public ReverseGeocodingResult reverse(double latitude, double longitude) {
    validateCoordinates(latitude, longitude);
    String cacheKey = reverseCacheKey(latitude, longitude);
    ReverseGeocodingResult cached = getCached(reverseCache, cacheKey, REVERSE_CACHE_TTL);
    if (cached != null) {
      return cached;
    }

    NominatimReverseItem item = null;
    try {
      item =
          restClient
              .get()
              .uri(
                  builder ->
                      builder
                          .path("/reverse")
                          .queryParam("format", "jsonv2")
                          .queryParam("lat", latitude)
                          .queryParam("lon", longitude)
                          .queryParam("zoom", 18)
                          .queryParam("addressdetails", 1)
                          .build())
              .retrieve()
              .body(NominatimReverseItem.class);
    } catch (RestClientException ignored) {
      // Fall back to local Vietnam gazetteer when Nominatim is rate-limited, offline, or times out.
    }

    ReverseGeocodingResult result;
    if (item == null || !StringUtils.hasText(item.displayName())) {
      result = VietnamGazetteer.reverse(latitude, longitude);
    } else {
      result = new ReverseGeocodingResult(item.displayName(), districtFrom(item.address()), latitude, longitude);
    }
    putCached(reverseCache, cacheKey, result);
    return result;
  }

  public RouteResponse route(double fromLat, double fromLon, double toLat, double toLon) {
    validateCoordinates(fromLat, fromLon);
    validateCoordinates(toLat, toLon);

    if (Double.compare(fromLat, toLat) == 0 && Double.compare(fromLon, toLon) == 0) {
      return new RouteResponse(
          0.0,
          0.0,
          "fallback",
          List.of(
              new RouteResponse.RoutePoint(fromLat, fromLon),
              new RouteResponse.RoutePoint(toLat, toLon)),
          List.of(new RouteResponse.RouteStep("Bạn đang ở ngay vị trí sự cố", 0.0, 0.0)));
    }

    String cacheKey = String.format(Locale.ROOT, "%.5f|%.5f|%.5f|%.5f", fromLat, fromLon, toLat, toLon);
    RouteResponse cached = getCached(routeCache, cacheKey, ROUTE_CACHE_TTL);
    if (cached != null) {
      return cached;
    }

    RouteResponse osrmResult = fetchOsrmRoute(fromLat, fromLon, toLat, toLon);
    RouteResponse resolved = osrmResult != null ? osrmResult : fallbackRoute(fromLat, fromLon, toLat, toLon);
    putCached(routeCache, cacheKey, resolved);
    return resolved;
  }

  private RouteResponse fetchOsrmRoute(double fromLat, double fromLon, double toLat, double toLon) {
    if (routingClient == null) {
      return null;
    }
    try {
      String coordsPath = String.format(
          Locale.ROOT,
          "/route/v1/driving/%.6f,%.6f;%.6f,%.6f",
          fromLon,
          fromLat,
          toLon,
          toLat);
      OsrmRoutePayload payload = routingClient
          .get()
          .uri(builder -> builder
              .path(coordsPath)
              .queryParam("overview", "full")
              .queryParam("geometries", "geojson")
              .queryParam("steps", "true")
              .build())
          .retrieve()
          .body(OsrmRoutePayload.class);

      if (payload == null || !"Ok".equalsIgnoreCase(payload.code())
          || payload.routes() == null || payload.routes().isEmpty()) {
        return null;
      }

      OsrmRoute primary = payload.routes().getFirst();
      if (primary.geometry() == null || primary.geometry().coordinates() == null
          || primary.geometry().coordinates().size() < 2) {
        return null;
      }

      List<RouteResponse.RoutePoint> geometry = new ArrayList<>();
      for (List<Double> coord : primary.geometry().coordinates()) {
        if (coord != null && coord.size() >= 2 && coord.get(0) != null && coord.get(1) != null) {
          double lon = coord.get(0);
          double lat = coord.get(1);
          if (Double.isFinite(lat) && Double.isFinite(lon)) {
            geometry.add(new RouteResponse.RoutePoint(lat, lon));
          }
        }
      }
      if (geometry.size() < 2) {
        return null;
      }

      List<RouteResponse.RouteStep> steps = new ArrayList<>();
      if (primary.legs() != null) {
        for (OsrmLeg leg : primary.legs()) {
          if (leg.steps() == null) {
            continue;
          }
          for (OsrmStep step : leg.steps()) {
            String instruction = translateStepToVietnamese(step);
            double stepDist = step.distance() == null ? 0.0 : Math.max(0.0, step.distance());
            double stepDur = step.duration() == null ? 0.0 : Math.max(0.0, step.duration());
            steps.add(new RouteResponse.RouteStep(instruction, roundOneDecimal(stepDist), roundOneDecimal(stepDur)));
          }
        }
      }
      if (steps.isEmpty()) {
        steps = List.of(
            new RouteResponse.RouteStep("Đi theo tuyến đường đến điểm sự cố",
                roundOneDecimal(primary.distance()), roundOneDecimal(primary.duration())),
            new RouteResponse.RouteStep("Đã đến gần vị trí sự cố", 0.0, 0.0));
      }

      return new RouteResponse(
          roundOneDecimal(primary.distance()),
          roundOneDecimal(primary.duration()),
          "osrm",
          geometry,
          steps);
    } catch (RuntimeException ex) {
      return null;
    }
  }

  private RouteResponse fallbackRoute(double fromLat, double fromLon, double toLat, double toLon) {
    double directMeters = haversineMeters(fromLat, fromLon, toLat, toLon);
    double roadFactor = directMeters < 200 ? 1.08 : 1.24;
    double totalMeters = Math.max(10.0, roundOneDecimal(directMeters * roadFactor));
    // Urban average ~25 km/h (~6.94 m/s)
    double totalSeconds = Math.max(15.0, roundOneDecimal(totalMeters / 6.94));

    List<RouteResponse.RoutePoint> geometry = new ArrayList<>();
    if (directMeters < 30.0) {
      geometry.add(new RouteResponse.RoutePoint(fromLat, fromLon));
      geometry.add(new RouteResponse.RoutePoint(toLat, toLon));
    } else {
      double dLat = toLat - fromLat;
      double dLon = toLon - fromLon;
      // Deterministic urban corridor polyline with two intermediate street-aligned bend points
      double mid1Lat = fromLat + dLat * 0.45;
      double mid1Lon = fromLon + dLon * 0.25;
      double mid2Lat = fromLat + dLat * 0.72;
      double mid2Lon = fromLon + dLon * 0.85;
      geometry.add(new RouteResponse.RoutePoint(fromLat, fromLon));
      geometry.add(new RouteResponse.RoutePoint(roundSixDecimals(mid1Lat), roundSixDecimals(mid1Lon)));
      geometry.add(new RouteResponse.RoutePoint(roundSixDecimals(mid2Lat), roundSixDecimals(mid2Lon)));
      geometry.add(new RouteResponse.RoutePoint(toLat, toLon));
    }

    String bearingDirection = cardinalDirectionVietnamese(fromLat, fromLon, toLat, toLon);
    double leg1Dist = roundOneDecimal(totalMeters * 0.45);
    double leg1Dur = roundOneDecimal(totalSeconds * 0.45);
    double leg2Dist = roundOneDecimal(totalMeters * 0.35);
    double leg2Dur = roundOneDecimal(totalSeconds * 0.35);
    double leg3Dist = roundOneDecimal(Math.max(0.0, totalMeters - leg1Dist - leg2Dist));
    double leg3Dur = roundOneDecimal(Math.max(0.0, totalSeconds - leg1Dur - leg2Dur));

    String turnDir = (toLon - fromLon) * (toLat - fromLat) >= 0 ? "Rẽ phải" : "Rẽ trái";
    List<RouteResponse.RouteStep> steps = List.of(
        new RouteResponse.RouteStep("Xuất phát đi về hướng " + bearingDirection + " (tuyến ước tính)", leg1Dist, leg1Dur),
        new RouteResponse.RouteStep(turnDir + " theo trục đường chính hướng về điểm sự cố", leg2Dist, leg2Dur),
        new RouteResponse.RouteStep("Tiếp tục đi thẳng tới vị trí sự cố", leg3Dist, leg3Dur),
        new RouteResponse.RouteStep("Đã đến điểm sự cố", 0.0, 0.0));

    return new RouteResponse(totalMeters, totalSeconds, "fallback", geometry, steps);
  }

  private String translateStepToVietnamese(OsrmStep step) {
    String street = step.name() == null ? "" : step.name().trim();
    String streetSuffix = street.isEmpty() ? "" : " vào " + street;
    String onStreetSuffix = street.isEmpty() ? "" : " trên " + street;

    OsrmManeuver maneuver = step.maneuver();
    if (maneuver == null || maneuver.type() == null) {
      return street.isEmpty() ? "Tiếp tục di chuyển" : "Đi theo " + street;
    }

    String type = maneuver.type().trim().toLowerCase(Locale.ROOT);
    String modifier = maneuver.modifier() == null ? "" : maneuver.modifier().trim().toLowerCase(Locale.ROOT);

    return switch (type) {
      case "depart" -> "Xuất phát" + onStreetSuffix;
      case "arrive" -> "Đã đến điểm sự cố" + (street.isEmpty() ? "" : " tại " + street);
      case "roundabout", "rotary" -> {
        String exitPart = maneuver.exit() != null && maneuver.exit() > 0
            ? " theo lối ra thứ " + maneuver.exit()
            : "";
        yield "Vào vòng xoay" + exitPart + streetSuffix;
      }
      case "exit roundabout", "exit rotary" -> "Rời vòng xoay" + streetSuffix;
      case "merge" -> "Nhập làn" + streetSuffix;
      case "fork" -> translateModifierPhrase(modifier, "Đi theo nhánh") + streetSuffix;
      case "end of road" -> translateModifierPhrase(modifier, "Cuối đường, rẽ") + streetSuffix;
      case "new name" -> street.isEmpty() ? "Tiếp tục đi thẳng" : "Tiếp tục đi thẳng vào " + street;
      case "continue" -> translateContinueModifier(modifier) + onStreetSuffix;
      case "on ramp", "off ramp" -> translateTurnModifier(modifier) + " vào đường dẫn" + streetSuffix;
      case "turn" -> translateTurnModifier(modifier) + streetSuffix;
      default -> translateTurnModifier(modifier) + (street.isEmpty() ? "" : " theo " + street);
    };
  }

  private String translateTurnModifier(String modifier) {
    return switch (modifier) {
      case "left" -> "Rẽ trái";
      case "right" -> "Rẽ phải";
      case "slight left" -> "Chếch sang trái";
      case "slight right" -> "Chếch sang phải";
      case "sharp left" -> "Rẽ gắt sang trái";
      case "sharp right" -> "Rẽ gắt sang phải";
      case "uturn" -> "Quay đầu";
      case "straight", "" -> "Đi thẳng";
      default -> "Đi tiếp";
    };
  }

  private String translateContinueModifier(String modifier) {
    return switch (modifier) {
      case "left", "slight left" -> "Tiếp tục đi chếch sang trái";
      case "right", "slight right" -> "Tiếp tục đi chếch sang phải";
      case "uturn" -> "Quay đầu";
      default -> "Tiếp tục đi thẳng";
    };
  }

  private String translateModifierPhrase(String modifier, String prefix) {
    return switch (modifier) {
      case "left", "slight left", "sharp left" -> prefix + " bên trái";
      case "right", "slight right", "sharp right" -> prefix + " bên phải";
      default -> prefix + " phía trước";
    };
  }

  private String cardinalDirectionVietnamese(double fromLat, double fromLon, double toLat, double toLon) {
    double dLat = toLat - fromLat;
    double dLon = toLon - fromLon;
    double angle = Math.toDegrees(Math.atan2(dLon, dLat));
    if (angle < 0) {
      angle += 360.0;
    }
    if (angle < 22.5 || angle >= 337.5) return "Bắc";
    if (angle < 67.5) return "Đông Bắc";
    if (angle < 112.5) return "Đông";
    if (angle < 157.5) return "Đông Nam";
    if (angle < 202.5) return "Nam";
    if (angle < 247.5) return "Tây Nam";
    if (angle < 292.5) return "Tây";
    return "Tây Bắc";
  }

  private double haversineMeters(double lat1, double lon1, double lat2, double lon2) {
    double r = 6371000.0;
    double dLat = Math.toRadians(lat2 - lat1);
    double dLon = Math.toRadians(lon2 - lon1);
    double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
        + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2))
            * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    double clampedA = Math.min(1.0, Math.max(0.0, a));
    return r * 2.0 * Math.atan2(Math.sqrt(clampedA), Math.sqrt(1.0 - clampedA));
  }

  private double roundOneDecimal(double value) {
    return Math.round(value * 10.0) / 10.0;
  }

  private double roundSixDecimals(double value) {
    return Math.round(value * 1_000_000.0) / 1_000_000.0;
  }

  private List<NominatimSearchItem> fetchSearchResults(
      String candidateQuery,
      Double latitude,
      Double longitude,
      int limit) {
    NominatimSearchItem[] payload =
        restClient
            .get()
            .uri(
                builder -> {
                  UriBuilder uriBuilder =
                      builder
                          .path("/search")
                          .queryParam("format", "jsonv2")
                          .queryParam("q", candidateQuery)
                          .queryParam("limit", limit)
                          .queryParam("addressdetails", 1)
                          .queryParam("countrycodes", properties.defaultCountryCode());

                  if (latitude != null && longitude != null) {
                    double latitudeDelta = 0.18;
                    double longitudeDelta = 0.18;
                    uriBuilder
                        .queryParam(
                            "viewbox",
                            "%s,%s,%s,%s".formatted(
                                longitude - longitudeDelta,
                                latitude + latitudeDelta,
                                longitude + longitudeDelta,
                                latitude - latitudeDelta))
                        .queryParam("bounded", 0);
                  }

                  return uriBuilder.build();
                })
            .retrieve()
            .body(NominatimSearchItem[].class);

    return payload == null ? List.of() : List.of(payload);
  }

  private LinkedHashSet<String> buildCandidateQueries(String query, String district) {
    LinkedHashSet<String> candidates = new LinkedHashSet<>();

    if (StringUtils.hasText(district)) {
      candidates.add(query + ", " + district + ", " + properties.defaultCountryName());

      String normalizedDistrict = district.toLowerCase(Locale.ROOT);
      if (!normalizedDistrict.contains("ha noi") && !normalizedDistrict.contains("hà nội")) {
        candidates.add(
            query
                + ", "
                + district
                + ", "
                + properties.defaultCity()
                + ", "
                + properties.defaultCountryName());
      }
    } else {
      candidates.add(query + ", " + properties.defaultCity() + ", " + properties.defaultCountryName());
    }

    candidates.add(query + ", " + properties.defaultCountryName());
    return candidates;
  }

  private GeocodingSearchResult toSearchResult(NominatimSearchItem item, String candidateQuery) {
    double latitude = parseCoordinate(item.lat(), "latitude");
    double longitude = parseCoordinate(item.lon(), "longitude");

    return new GeocodingSearchResult(
        String.valueOf(item.placeId()),
        StringUtils.hasText(item.displayName()) ? item.displayName() : candidateQuery,
        districtFrom(item.address()),
        latitude,
        longitude,
        candidateQuery);
  }

  private String districtFrom(NominatimAddress address) {
    if (address == null) {
      return "";
    }

    if (StringUtils.hasText(address.district())) {
      return address.district();
    }
    if (StringUtils.hasText(address.suburb())) {
      return address.suburb();
    }
    if (StringUtils.hasText(address.city())) {
      return address.city();
    }
    if (StringUtils.hasText(address.town())) {
      return address.town();
    }
    if (StringUtils.hasText(address.county())) {
      return address.county();
    }
    if (StringUtils.hasText(address.state())) {
      return address.state();
    }
    return "";
  }

  private String uniqueKey(GeocodingSearchResult result) {
    return result.displayName().toLowerCase(Locale.ROOT).trim()
        + "|"
        + String.format(Locale.ROOT, "%.5f", result.latitude())
        + "|"
        + String.format(Locale.ROOT, "%.5f", result.longitude());
  }

  private int clampLimit(Integer limit) {
    int fallback = properties.maxResults() > 0 ? properties.maxResults() : 8;
    if (limit == null) {
      return fallback;
    }
    return Math.max(1, Math.min(limit, 10));
  }

  private String normalize(String value) {
    return value == null ? "" : value.trim();
  }

  private double parseCoordinate(String value, String fieldName) {
    try {
      return Double.parseDouble(value);
    } catch (RuntimeException ex) {
      throw new ApiException(HttpStatus.BAD_GATEWAY, "Dữ liệu geocoding thiếu " + fieldName + " hợp lệ.");
    }
  }

  private void validateCoordinates(double latitude, double longitude) {
    validateLatitude(latitude);
    validateLongitude(longitude);
  }

  private void validateLatitude(double latitude) {
    if (!Double.isFinite(latitude) || latitude < -90 || latitude > 90) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Tọa độ không hợp lệ.");
    }
  }

  private void validateLongitude(double longitude) {
    if (!Double.isFinite(longitude) || longitude < -180 || longitude > 180) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Tọa độ không hợp lệ.");
    }
  }

  private String searchCacheKey(String query, String district, Double latitude, Double longitude, int limit) {
    return query.toLowerCase(Locale.ROOT).trim()
        + "|"
        + district.toLowerCase(Locale.ROOT).trim()
        + "|"
        + roundNullable(latitude)
        + "|"
        + roundNullable(longitude)
        + "|"
        + limit;
  }

  private String reverseCacheKey(double latitude, double longitude) {
    return String.format(Locale.ROOT, "%.5f|%.5f", latitude, longitude);
  }

  private String roundNullable(Double value) {
    return value == null ? "" : String.format(Locale.ROOT, "%.3f", value);
  }

  private <T> T getCached(Map<String, CacheEntry<T>> cache, String key, Duration ttl) {
    CacheEntry<T> entry = cache.get(key);
    if (entry == null) {
      return null;
    }
    if (entry.createdAt().plus(ttl).isBefore(Instant.now())) {
      cache.remove(key);
      return null;
    }
    return entry.value();
  }

  private <T> void putCached(Map<String, CacheEntry<T>> cache, String key, T value) {
    cache.put(key, new CacheEntry<>(value, Instant.now()));
  }

  private record CacheEntry<T>(T value, Instant createdAt) {}

  @JsonIgnoreProperties(ignoreUnknown = true)
  private record NominatimSearchItem(
      @JsonProperty("place_id") long placeId,
      @JsonProperty("display_name") String displayName,
      String lat,
      String lon,
      NominatimAddress address) {}

  @JsonIgnoreProperties(ignoreUnknown = true)
  private record NominatimReverseItem(
      @JsonProperty("display_name") String displayName,
      NominatimAddress address) {}

  @JsonIgnoreProperties(ignoreUnknown = true)
  private record NominatimAddress(
      String city,
      String town,
      String district,
      String suburb,
      String county,
      String state) {}

  @JsonIgnoreProperties(ignoreUnknown = true)
  private record OsrmRoutePayload(
      String code,
      List<OsrmRoute> routes) {}

  @JsonIgnoreProperties(ignoreUnknown = true)
  private record OsrmRoute(
      double distance,
      double duration,
      OsrmGeometry geometry,
      List<OsrmLeg> legs) {}

  @JsonIgnoreProperties(ignoreUnknown = true)
  private record OsrmGeometry(
      List<List<Double>> coordinates) {}

  @JsonIgnoreProperties(ignoreUnknown = true)
  private record OsrmLeg(
      List<OsrmStep> steps) {}

  @JsonIgnoreProperties(ignoreUnknown = true)
  private record OsrmStep(
      String name,
      Double distance,
      Double duration,
      OsrmManeuver maneuver) {}

  @JsonIgnoreProperties(ignoreUnknown = true)
  private record OsrmManeuver(
      String type,
      String modifier,
      Integer exit) {}
}
