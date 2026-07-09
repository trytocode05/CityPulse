package com.citypulse.dashboard;

public record DashboardStatsResponse(
    long totalIncidents,
    long reported,
    long confirmed,
    long inProgress,
    long resolved,
    long rejected) {
}
