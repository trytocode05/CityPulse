package com.citypulse.dashboard;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import com.citypulse.incidents.Incident;
import com.citypulse.incidents.IncidentRepository;
import com.citypulse.incidents.IncidentStatus;
import com.citypulse.incidents.Severity;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

@ExtendWith(MockitoExtension.class)
class DashboardServiceTest {
  @Mock
  private IncidentRepository incidents;

  @InjectMocks
  private DashboardService dashboardService;

  @Test
  void statsAggregatesStatusCounts() {
    when(incidents.count()).thenReturn(12L);
    when(incidents.countByStatus(IncidentStatus.REPORTED)).thenReturn(3L);
    when(incidents.countByStatus(IncidentStatus.CONFIRMED)).thenReturn(2L);
    when(incidents.countByStatus(IncidentStatus.IN_PROGRESS)).thenReturn(4L);
    when(incidents.countByStatus(IncidentStatus.RESOLVED)).thenReturn(2L);
    when(incidents.countByStatus(IncidentStatus.REJECTED)).thenReturn(1L);

    DashboardStatsResponse response = dashboardService.stats();

    assertThat(response.totalIncidents()).isEqualTo(12L);
    assertThat(response.inProgress()).isEqualTo(4L);
    assertThat(response.rejected()).isEqualTo(1L);
  }

  @Test
  void trendsMapsDailyRows() {
    when(incidents.countDailyTrend()).thenReturn(List.of(
        new Object[] {LocalDate.of(2026, 6, 1), 4L},
        new Object[] {LocalDate.of(2026, 6, 2), 7L}));

    List<DailyTrendResponse> trends = dashboardService.trends();

    assertThat(trends).containsExactly(
        new DailyTrendResponse(LocalDate.of(2026, 6, 1), 4L),
        new DailyTrendResponse(LocalDate.of(2026, 6, 2), 7L));
  }

  @Test
  void areasMapsDistrictBreakdownRows() {
    when(incidents.countTopDistricts()).thenReturn(List.of(
        new Object[] {"District 1", 5L},
        new Object[] {"Thu Duc", 3L}));

    List<DistrictBreakdownResponse> areas = dashboardService.areas();

    assertThat(areas).containsExactly(
        new DistrictBreakdownResponse("District 1", 5L),
        new DistrictBreakdownResponse("Thu Duc", 3L));
  }

  @Test
  void categoriesAggregatesWithinWindowOrViaRepository() {
    when(incidents.countByCategory()).thenReturn(List.of(
        new Object[] {"pothole", 6L},
        new Object[] {"flood", 2L}));

    List<CategoryBreakdownResponse> allCategories = dashboardService.categories(null, null, null);
    assertThat(allCategories).containsExactly(
        new CategoryBreakdownResponse("pothole", 6L),
        new CategoryBreakdownResponse("flood", 2L));

    Incident recent = incident("pothole", IncidentStatus.REPORTED, "Quận 1", Instant.now().minus(1, ChronoUnit.DAYS),
        Instant.now().plus(24, ChronoUnit.HOURS), null);
    Incident old = incident("flood", IncidentStatus.REPORTED, "Quận 3", Instant.now().minus(20, ChronoUnit.DAYS),
        Instant.now().minus(15, ChronoUnit.DAYS), null);
    when(incidents.findAll()).thenReturn(List.of(recent, old));

    List<CategoryBreakdownResponse> last7Days = dashboardService.categories(7, null, null);
    assertThat(last7Days).containsExactly(new CategoryBreakdownResponse("pothole", 1L));
  }

  @Test
  void slaComputesComplianceAndDistrictBacklog() {
    Instant now = Instant.now();
    Incident onTrack = incident("pothole", IncidentStatus.REPORTED, "Quận 1", now.minus(1, ChronoUnit.HOURS),
        now.plus(24, ChronoUnit.HOURS), null);
    Incident atRisk = incident("traffic", IncidentStatus.IN_PROGRESS, "Quận 1", now.minus(10, ChronoUnit.HOURS),
        now.plus(2, ChronoUnit.HOURS), null);
    Incident breached = incident("flood", IncidentStatus.CONFIRMED, "Bình Thạnh", now.minus(30, ChronoUnit.HOURS),
        now.minus(5, ChronoUnit.HOURS), null);
    Incident resolvedOnTime = incident("garbage", IncidentStatus.RESOLVED, "Quận 3", now.minus(20, ChronoUnit.HOURS),
        now.plus(10, ChronoUnit.HOURS), now.minus(2, ChronoUnit.HOURS));
    Incident resolvedLate = incident("broken_infra", IncidentStatus.RESOLVED, "Quận 3", now.minus(40, ChronoUnit.HOURS),
        now.minus(10, ChronoUnit.HOURS), now.minus(1, ChronoUnit.HOURS));

    when(incidents.findAll()).thenReturn(List.of(onTrack, atRisk, breached, resolvedOnTime, resolvedLate));

    SlaDashboardResponse sla = dashboardService.sla(null, null, null);

    assertThat(sla.totalOpen()).isEqualTo(3L);
    assertThat(sla.onTrack()).isEqualTo(1L);
    assertThat(sla.atRisk()).isEqualTo(1L);
    assertThat(sla.breached()).isEqualTo(1L);
    assertThat(sla.resolvedTotal()).isEqualTo(2L);
    assertThat(sla.resolvedWithinSla()).isEqualTo(1L);
    assertThat(sla.slaComplianceRate()).isEqualTo(50.0);
    assertThat(sla.districtBacklog()).hasSize(2);
    assertThat(sla.districtBacklog().getFirst().district()).isEqualTo("Bình Thạnh");
    assertThat(sla.districtBacklog().getFirst().breachedIncidents()).isEqualTo(1L);
  }

  private Incident incident(
      String category,
      IncidentStatus status,
      String district,
      Instant createdAt,
      Instant slaDueAt,
      Instant resolvedAt) {
    Incident incident = new Incident();
    incident.setTitle("Sự cố " + category);
    incident.setDescription("Mô tả");
    incident.setCategory(category);
    incident.setSeverity(Severity.HIGH);
    incident.setStatus(status);
    incident.setDistrict(district);
    incident.setAddress("123 Đường A");
    incident.setLatitude(BigDecimal.valueOf(10.77));
    incident.setLongitude(BigDecimal.valueOf(106.70));
    ReflectionTestUtils.setField(incident, "createdAt", createdAt);
    incident.setSlaDueAt(slaDueAt);
    incident.setResolvedAt(resolvedAt);
    return incident;
  }
}
