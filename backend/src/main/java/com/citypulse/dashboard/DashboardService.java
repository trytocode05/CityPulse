package com.citypulse.dashboard;

import com.citypulse.incidents.Incident;
import com.citypulse.incidents.IncidentRepository;
import com.citypulse.incidents.IncidentResponse;
import com.citypulse.incidents.IncidentStatus;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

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

  @Transactional(readOnly = true)
  public DashboardStatsResponse stats(Integer days, Instant from, Instant to) {
    if (days == null && from == null && to == null) {
      return stats();
    }
    List<Incident> filtered = filterByWindow(incidents.findAll(), days, from, to);
    long reported = filtered.stream().filter(i -> i.getStatus() == IncidentStatus.REPORTED).count();
    long confirmed = filtered.stream().filter(i -> i.getStatus() == IncidentStatus.CONFIRMED).count();
    long inProgress = filtered.stream().filter(i -> i.getStatus() == IncidentStatus.IN_PROGRESS).count();
    long resolved = filtered.stream().filter(i -> i.getStatus() == IncidentStatus.RESOLVED).count();
    long rejected = filtered.stream().filter(i -> i.getStatus() == IncidentStatus.REJECTED).count();
    return new DashboardStatsResponse(filtered.size(), reported, confirmed, inProgress, resolved, rejected);
  }

  public List<DailyTrendResponse> trends() {
    return incidents.countDailyTrend().stream()
        .map(row -> new DailyTrendResponse((LocalDate) row[0], ((Number) row[1]).longValue()))
        .toList();
  }

  @Transactional(readOnly = true)
  public List<DailyTrendResponse> trends(Integer days, Instant from, Instant to) {
    if (days == null && from == null && to == null) {
      return trends();
    }
    List<Incident> filtered = filterByWindow(incidents.findAll(), days, from, to);
    Map<LocalDate, Long> grouped = new TreeMap<>();
    for (Incident incident : filtered) {
      LocalDate date = incident.getCreatedAt().atZone(ZoneOffset.UTC).toLocalDate();
      grouped.merge(date, 1L, Long::sum);
    }
    return grouped.entrySet().stream()
        .map(entry -> new DailyTrendResponse(entry.getKey(), entry.getValue()))
        .toList();
  }

  public List<DistrictBreakdownResponse> areas() {
    return incidents.countTopDistricts().stream()
        .map(row -> new DistrictBreakdownResponse((String) row[0], ((Number) row[1]).longValue()))
        .toList();
  }

  @Transactional(readOnly = true)
  public List<DistrictBreakdownResponse> areas(Integer days, Instant from, Instant to) {
    if (days == null && from == null && to == null) {
      return areas();
    }
    List<Incident> filtered = filterByWindow(incidents.findAll(), days, from, to);
    return filtered.stream()
        .collect(Collectors.groupingBy(Incident::getDistrict, Collectors.counting()))
        .entrySet().stream()
        .sorted(Map.Entry.<String, Long>comparingByValue().reversed()
            .thenComparing(Map.Entry.comparingByKey()))
        .limit(5)
        .map(entry -> new DistrictBreakdownResponse(entry.getKey(), entry.getValue()))
        .toList();
  }

  @Transactional(readOnly = true)
  public List<CategoryBreakdownResponse> categories(Integer days, Instant from, Instant to) {
    if (days == null && from == null && to == null) {
      return incidents.countByCategory().stream()
          .map(row -> new CategoryBreakdownResponse((String) row[0], ((Number) row[1]).longValue()))
          .toList();
    }
    List<Incident> filtered = filterByWindow(incidents.findAll(), days, from, to);
    return filtered.stream()
        .collect(Collectors.groupingBy(Incident::getCategory, Collectors.counting()))
        .entrySet().stream()
        .sorted(Map.Entry.<String, Long>comparingByValue().reversed()
            .thenComparing(Map.Entry.comparingByKey()))
        .map(entry -> new CategoryBreakdownResponse(entry.getKey(), entry.getValue()))
        .toList();
  }

  @Transactional(readOnly = true)
  public SlaDashboardResponse sla(Integer days, Instant from, Instant to) {
    List<Incident> filtered = filterByWindow(incidents.findAll(), days, from, to);
    long totalOpen = 0;
    long onTrack = 0;
    long atRisk = 0;
    long breached = 0;
    long resolvedTotal = 0;
    long resolvedWithinSla = 0;

    Map<String, long[]> districtCounters = new LinkedHashMap<>();

    for (Incident incident : filtered) {
      String slaStatus = IncidentResponse.computeSlaStatus(incident);
      if (incident.getStatus() == IncidentStatus.RESOLVED) {
        resolvedTotal++;
        if ("MET".equals(slaStatus)) {
          resolvedWithinSla++;
        }
      } else if (incident.getStatus() != IncidentStatus.REJECTED) {
        totalOpen++;
        switch (slaStatus) {
          case "BREACHED" -> breached++;
          case "AT_RISK" -> atRisk++;
          default -> onTrack++;
        }
        long[] counts = districtCounters.computeIfAbsent(incident.getDistrict(), ignored -> new long[3]);
        counts[0]++;
        if ("BREACHED".equals(slaStatus)) {
          counts[1]++;
        } else if ("AT_RISK".equals(slaStatus)) {
          counts[2]++;
        }
      }
    }

    double complianceRate = resolvedTotal == 0
        ? 100.0
        : Math.round((resolvedWithinSla * 1000.0) / resolvedTotal) / 10.0;

    List<DistrictSlaBacklogDto> backlog = districtCounters.entrySet().stream()
        .map(entry -> new DistrictSlaBacklogDto(
            entry.getKey(),
            entry.getValue()[0],
            entry.getValue()[1],
            entry.getValue()[2]))
        .sorted(Comparator.comparingLong(DistrictSlaBacklogDto::breachedIncidents).reversed()
            .thenComparing(Comparator.comparingLong(DistrictSlaBacklogDto::openIncidents).reversed())
            .thenComparing(DistrictSlaBacklogDto::district))
        .limit(8)
        .toList();

    return new SlaDashboardResponse(
        totalOpen,
        onTrack,
        atRisk,
        breached,
        resolvedWithinSla,
        resolvedTotal,
        complianceRate,
        backlog);
  }

  private List<Incident> filterByWindow(List<Incident> source, Integer days, Instant from, Instant to) {
    Instant effectiveFrom = from;
    if (effectiveFrom == null && days != null && days > 0) {
      effectiveFrom = Instant.now().minus(Duration.ofDays(days));
    }
    Instant finalFrom = effectiveFrom;
    return source.stream()
        .filter(incident -> finalFrom == null || !incident.getCreatedAt().isBefore(finalFrom))
        .filter(incident -> to == null || !incident.getCreatedAt().isAfter(to))
        .toList();
  }
}
