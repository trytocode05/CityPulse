package com.citypulse.geocoding;

import com.citypulse.common.ApiException;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ConcurrentHashMap;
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

  private final RestClient restClient;
  private final GeocodingProperties properties;
  private final ConcurrentHashMap<String, CacheEntry<List<GeocodingSearchResult>>> searchCache =
      new ConcurrentHashMap<>();
  private final ConcurrentHashMap<String, CacheEntry<ReverseGeocodingResult>> reverseCache =
      new ConcurrentHashMap<>();

  public GeocodingService(RestClient geocodingRestClient, GeocodingProperties properties) {
    this.restClient = geocodingRestClient;
    this.properties = properties;
  }

  public List<GeocodingSearchResult> search(
      String rawQuery,
      String rawDistrict,
      Double latitude,
      Double longitude,
      Integer requestedLimit) {
    String query = normalize(rawQuery);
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
    if (!Double.isFinite(latitude)
        || !Double.isFinite(longitude)
        || latitude < -90
        || latitude > 90
        || longitude < -180
        || longitude > 180) {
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

  private <T> T getCached(ConcurrentHashMap<String, CacheEntry<T>> cache, String key, Duration ttl) {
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

  private <T> void putCached(ConcurrentHashMap<String, CacheEntry<T>> cache, String key, T value) {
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
}
