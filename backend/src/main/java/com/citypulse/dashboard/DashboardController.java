package com.citypulse.dashboard;

import java.time.Instant;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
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
  DashboardStatsResponse stats(
      @RequestParam(required = false) Integer days,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to) {
    return dashboardService.stats(days, from, to);
  }

  @GetMapping("/trends")
  @PreAuthorize("hasAnyRole('MODERATOR','OFFICIAL','ADMIN')")
  List<DailyTrendResponse> trends(
      @RequestParam(required = false) Integer days,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to) {
    return dashboardService.trends(days, from, to);
  }

  @GetMapping("/areas")
  @PreAuthorize("hasAnyRole('MODERATOR','OFFICIAL','ADMIN')")
  List<DistrictBreakdownResponse> areas(
      @RequestParam(required = false) Integer days,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to) {
    return dashboardService.areas(days, from, to);
  }

  @GetMapping("/categories")
  @PreAuthorize("hasAnyRole('MODERATOR','OFFICIAL','ADMIN')")
  List<CategoryBreakdownResponse> categories(
      @RequestParam(required = false) Integer days,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to) {
    return dashboardService.categories(days, from, to);
  }

  @GetMapping("/sla")
  @PreAuthorize("hasAnyRole('MODERATOR','OFFICIAL','ADMIN')")
  SlaDashboardResponse sla(
      @RequestParam(required = false) Integer days,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to) {
    return dashboardService.sla(days, from, to);
  }
}
