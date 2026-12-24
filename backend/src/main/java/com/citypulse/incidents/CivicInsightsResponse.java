package com.citypulse.incidents;

import java.util.List;

public record CivicInsightsResponse(
    long totalIncidents,
    long openIncidents,
    long resolvedIncidents,
    double resolutionRatePercent,
    double avgResolutionHours,
    double slaCompliancePercent,
    List<DistrictHotspot> hotspots,
    long recentVerifiedCount) {
  public record DistrictHotspot(
      String district,
      long openCount,
      long criticalCount,
      String topCategory) {}
}
