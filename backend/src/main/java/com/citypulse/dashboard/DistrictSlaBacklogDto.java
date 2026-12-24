package com.citypulse.dashboard;

public record DistrictSlaBacklogDto(
    String district,
    long openIncidents,
    long breachedIncidents,
    long atRiskIncidents) {
}
