package com.citypulse.dashboard;

import java.util.List;

public record SlaDashboardResponse(
    long totalOpen,
    long onTrack,
    long atRisk,
    long breached,
    long resolvedWithinSla,
    long resolvedTotal,
    double slaComplianceRate,
    List<DistrictSlaBacklogDto> districtBacklog) {
}
