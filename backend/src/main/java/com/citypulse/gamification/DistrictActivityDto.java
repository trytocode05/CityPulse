package com.citypulse.gamification;

public record DistrictActivityDto(
    String district,
    long totalIncidents,
    long resolvedIncidents) {
}
