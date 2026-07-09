package com.citypulse.dashboard;

import java.util.List;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/dashboard")
public class DashboardController {
  private final DashboardService dashboardService;

  public DashboardController(DashboardService dashboardService) {
    this.dashboardService = dashboardService;
  }

  @GetMapping("/stats")
  @PreAuthorize("hasAnyRole('MODERATOR','OFFICIAL','ADMIN')")
  DashboardStatsResponse stats() {
    return dashboardService.stats();
  }

  @GetMapping("/trends")
  @PreAuthorize("hasAnyRole('MODERATOR','OFFICIAL','ADMIN')")
  List<DailyTrendResponse> trends() {
    return dashboardService.trends();
  }

  @GetMapping("/areas")
  @PreAuthorize("hasAnyRole('MODERATOR','OFFICIAL','ADMIN')")
  List<DistrictBreakdownResponse> areas() {
    return dashboardService.areas();
  }
}
