package com.citypulse.dashboard;

import com.citypulse.incidents.IncidentRepository;
import com.citypulse.incidents.IncidentStatus;
import java.time.LocalDate;
import java.util.List;
import org.springframework.stereotype.Service;

@Service
public class DashboardService {
  private final IncidentRepository incidents;

  public DashboardService(IncidentRepository incidents) {
    this.incidents = incidents;
  }

  public DashboardStatsResponse stats() {
    return new DashboardStatsResponse(
        incidents.count(),
        incidents.countByStatus(IncidentStatus.REPORTED),
        incidents.countByStatus(IncidentStatus.CONFIRMED),
        incidents.countByStatus(IncidentStatus.IN_PROGRESS),
        incidents.countByStatus(IncidentStatus.RESOLVED),
        incidents.countByStatus(IncidentStatus.REJECTED));
  }

  public List<DailyTrendResponse> trends() {
    return incidents.countDailyTrend().stream()
        .map(row -> new DailyTrendResponse((LocalDate) row[0], ((Number) row[1]).longValue()))
        .toList();
  }

  public List<DistrictBreakdownResponse> areas() {
    return incidents.countTopDistricts().stream()
        .map(row -> new DistrictBreakdownResponse((String) row[0], ((Number) row[1]).longValue()))
        .toList();
  }
}
