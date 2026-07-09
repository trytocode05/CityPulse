package com.citypulse.geocoding;

public record ReverseGeocodingResult(
    String displayName,
    String district,
    double latitude,
    double longitude) {}
