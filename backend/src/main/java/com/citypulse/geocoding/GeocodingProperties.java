package com.citypulse.geocoding;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.geocoding")
public record GeocodingProperties(
    String baseUrl,
    String defaultCountryCode,
    String defaultCountryName,
    String defaultCity,
    int maxResults) {}
