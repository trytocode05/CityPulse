package com.citypulse.regression;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.citypulse.admin.AdminOpsService;
import com.citypulse.audit.AuditLogService;
import com.citypulse.comments.CommentRepository;
import com.citypulse.common.ApiException;
import com.citypulse.gamification.GamificationService;
import com.citypulse.geocoding.GeocodingProperties;
import com.citypulse.geocoding.GeocodingService;
import com.citypulse.incidents.IncidentImageRepository;
import com.citypulse.incidents.IncidentRepository;
import com.citypulse.incidents.IncidentResponse;
import com.citypulse.incidents.IncidentService;
import com.citypulse.incidents.IncidentStatus;
import com.citypulse.incidents.Severity;
import com.citypulse.incidents.StatusHistoryRepository;
import com.citypulse.media.MediaStorageService;
import com.citypulse.notifications.NotificationService;
import com.citypulse.realtime.IncidentRealtimeService;
import com.citypulse.users.UserRepository;
import com.citypulse.votes.VoteRepository;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.client.RestClient;

class BoundaryAndSecurityRegressionTest {

  @Test
  void geocodingServiceRejectsNaNAndInfinityCoordinatesWithBadRequest() {
    GeocodingProperties props = new GeocodingProperties(
        "https://nominatim.test", "vn", "Việt Nam", "Hà Nội", 8);
    GeocodingService geocodingService = new GeocodingService(
        RestClient.builder().baseUrl("https://nominatim.test").build(), props);

    assertThatThrownBy(() -> geocodingService.reverse(Double.NaN, 106.7))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);

    assertThatThrownBy(() -> geocodingService.reverse(10.7, Double.NaN))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);

    assertThatThrownBy(() -> geocodingService.reverse(Double.POSITIVE_INFINITY, 106.7))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);
  }

  @Test
  void incidentServiceRejectsNaNInNearbyDuplicatesAndHeatmap() {
    IncidentService service = new IncidentService(
        mock(IncidentRepository.class),
        mock(UserRepository.class),
        mock(VoteRepository.class),
        mock(CommentRepository.class),
        mock(StatusHistoryRepository.class),
        mock(IncidentImageRepository.class),
        mock(MediaStorageService.class),
        mock(NotificationService.class),
        mock(IncidentRealtimeService.class),
        mock(AuditLogService.class),
        mock(GamificationService.class));

    assertThatThrownBy(() -> service.nearby(Double.NaN, 106.7, 1000))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);

    assertThatThrownBy(() -> service.nearby(10.7, 106.7, Double.NaN))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);

    assertThatThrownBy(() -> service.duplicates(Double.NaN, 106.7, "pothole", 150))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);

    assertThatThrownBy(() -> service.heatmap(Double.NaN))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);
  }

  @Test
  void adminCsvExportNeutralizesTabCarriageReturnAndLeadingWhitespaceFormulas() {
    IncidentService incidentService = mock(IncidentService.class);
    AdminOpsService adminOpsService = new AdminOpsService(
        mock(IncidentRepository.class),
        mock(VoteRepository.class),
        mock(CommentRepository.class),
        incidentService);

    IncidentResponse row = new IncidentResponse(
        UUID.randomUUID(),
        "\t=CMD()",
        "Desc",
        "pothole",
        Severity.HIGH,
        IncidentStatus.REPORTED,
        "\r+1+1",
        " =SUM(A1:A2)",
        BigDecimal.valueOf(10.77),
        BigDecimal.valueOf(106.70),
        Instant.now(),
        UUID.randomUUID(),
        "Reporter",
        null,
        null,
        null,
        null,
        List.of(),
        1L,
        0L);
    when(incidentService.list(null, null, null, null, null, null, null, null, null, null, null))
        .thenReturn(List.of(row));

    String csv = new String(adminOpsService.exportCsv(null, null, null, null), StandardCharsets.UTF_8);

    assertThat(csv).contains("\"'\t=CMD()\"");
    assertThat(csv).contains("\"'\r+1+1\"");
    assertThat(csv).contains("\"' =SUM(A1:A2)\"");
  }
}
