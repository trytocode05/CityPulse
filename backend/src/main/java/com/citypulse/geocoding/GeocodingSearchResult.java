package com.citypulse.geocoding;

public record GeocodingSearchResult(
    String placeId,
    String displayName,
    String district,
    double latitude,
    double longitude,
    String matchedQuery) {}
