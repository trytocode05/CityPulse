package com.citypulse.dashboard;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import com.citypulse.incidents.IncidentRepository;
import com.citypulse.incidents.IncidentStatus;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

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
}
