package com.citypulse.regression;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.citypulse.admin.AdminOpsService;
import com.citypulse.ai.AiDetectionProperties;
import com.citypulse.ai.AiDetectionService;
import com.citypulse.audit.AuditLogService;
import com.citypulse.comments.CommentRepository;
import com.citypulse.common.ApiException;
import com.citypulse.gamification.GamificationService;
import com.citypulse.geocoding.GeocodingProperties;
import com.citypulse.geocoding.GeocodingService;
import com.citypulse.incidents.CivicInsightsResponse;
import com.citypulse.incidents.Incident;
import com.citypulse.incidents.IncidentImageRepository;
import com.citypulse.incidents.IncidentRepository;
import com.citypulse.incidents.IncidentResponse;
import com.citypulse.incidents.IncidentService;
import com.citypulse.incidents.IncidentStatus;
import com.citypulse.incidents.Severity;
import com.citypulse.incidents.StatusHistoryRepository;
import com.citypulse.media.MediaStorageProperties;
import com.citypulse.media.MediaStorageService;
import com.citypulse.notifications.Notification;
import com.citypulse.notifications.NotificationRepository;
import com.citypulse.notifications.NotificationService;
import com.citypulse.notifications.NotificationType;
import com.citypulse.realtime.IncidentRealtimeService;
import com.citypulse.users.Role;
import com.citypulse.users.User;
import com.citypulse.users.UserRepository;
import com.citypulse.votes.VoteRepository;
import com.citypulse.watchlist.IncidentSubscription;
import com.citypulse.watchlist.IncidentSubscriptionRepository;
import com.citypulse.watchlist.WatchedArea;
import com.citypulse.watchlist.WatchedAreaRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.util.ReflectionTestUtils;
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

  @Test
  void mediaStorageServiceRejectsSpoofedAndPolyglotPayloadsAndAcceptsRealImages() throws Exception {
    MediaStorageProperties props = new MediaStorageProperties();
    props.setMaxImageBytes(1024 * 1024);
    MediaStorageService mediaStorage = new MediaStorageService(props, (dir, pub, filename, bytes, ct) -> pub + "/" + filename);

    MockMultipartFile htmlSpoof = new MockMultipartFile(
        "images", "evil.jpg", "image/jpeg", "<html><script>alert(1)</script></html>".getBytes(StandardCharsets.UTF_8));
    assertThatThrownBy(() -> mediaStorage.storeIncidentImage(UUID.randomUUID(), htmlSpoof))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);

    MockMultipartFile svgSpoof = new MockMultipartFile(
        "images", "evil.png", "image/png", "<svg onload='alert(1)'></svg>".getBytes(StandardCharsets.UTF_8));
    assertThatThrownBy(() -> mediaStorage.storeIncidentImage(UUID.randomUUID(), svgSpoof))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);

    byte[] polyglotBytes = concat(
        new byte[] {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0},
        "<html><script>alert(1)</script></html>".getBytes(StandardCharsets.UTF_8));
    MockMultipartFile polyglotJpeg = new MockMultipartFile("images", "polyglot.jpg", "image/jpeg", polyglotBytes);
    assertThatThrownBy(() -> mediaStorage.storeIncidentImage(UUID.randomUUID(), polyglotJpeg))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);

    BufferedImage sample = new BufferedImage(4, 4, BufferedImage.TYPE_INT_RGB);
    ByteArrayOutputStream jpegOut = new ByteArrayOutputStream();
    ImageIO.write(sample, "jpg", jpegOut);
    MockMultipartFile validJpeg = new MockMultipartFile("images", "ok.jpg", "image/jpeg", jpegOut.toByteArray());
    assertThat(mediaStorage.storeIncidentImage(UUID.randomUUID(), validJpeg).imageUrl()).endsWith(".jpg");

    ByteArrayOutputStream pngOut = new ByteArrayOutputStream();
    ImageIO.write(sample, "png", pngOut);
    MockMultipartFile validPng = new MockMultipartFile("images", "ok.png", "image/png", pngOut.toByteArray());
    assertThat(mediaStorage.storeIncidentImage(UUID.randomUUID(), validPng).imageUrl()).endsWith(".png");

    MockMultipartFile validWebp = new MockMultipartFile(
        "images", "ok.webp", "image/webp", new byte[] {'R', 'I', 'F', 'F', 0, 0, 0, 0, 'W', 'E', 'B', 'P', 0});
    assertThat(mediaStorage.storeIncidentImage(UUID.randomUUID(), validWebp).imageUrl()).endsWith(".webp");
  }

  private byte[] concat(byte[] a, byte[] b) {
    byte[] out = new byte[a.length + b.length];
    System.arraycopy(a, 0, out, 0, a.length);
    System.arraycopy(b, 0, out, a.length, b.length);
    return out;
  }

  @Test
  void aiDetectionServiceRejectsScriptAndPdfPayloads() {
    AiDetectionProperties props = new AiDetectionProperties();
    props.setEnabled(false);
    props.setFallbackToMock(true);
    AiDetectionService service = new AiDetectionService(props, new ObjectMapper());

    MockMultipartFile pdfSpoof = new MockMultipartFile(
        "image", "doc.jpg", "image/jpeg", "%PDF-1.7\n1 0 obj".getBytes(StandardCharsets.UTF_8));
    assertThatThrownBy(() -> service.detect(pdfSpoof))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);

    MockMultipartFile htmlSpoof = new MockMultipartFile(
        "image", "xss.png", "image/png", "<!DOCTYPE html><script>alert(1)</script>".getBytes(StandardCharsets.UTF_8));
    assertThatThrownBy(() -> service.detect(htmlSpoof))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);
  }

  @Test
  void notificationServiceDeduplicatesRecipientsAndSendsAreaAlerts() {
    NotificationRepository notificationRepo = mock(NotificationRepository.class);
    UserRepository userRepo = mock(UserRepository.class);
    IncidentSubscriptionRepository subscriptionRepo = mock(IncidentSubscriptionRepository.class);
    WatchedAreaRepository watchedAreaRepo = mock(WatchedAreaRepository.class);
    when(notificationRepo.save(any())).thenAnswer(inv -> {
      Notification n = inv.getArgument(0);
      ReflectionTestUtils.setField(n, "id", UUID.randomUUID());
      return n;
    });

    NotificationService notificationService = new NotificationService(
        notificationRepo, userRepo, null, null, null, subscriptionRepo, watchedAreaRepo);

    User reporter = new User();
    ReflectionTestUtils.setField(reporter, "id", UUID.randomUUID());
    reporter.setEmail("reporter@citypulse.vn");
    reporter.setFullName("Reporter");
    reporter.setRole(Role.CITIZEN);
    reporter.setActive(true);

    User opsAndWatcher = new User();
    ReflectionTestUtils.setField(opsAndWatcher, "id", UUID.randomUUID());
    opsAndWatcher.setEmail("mod@citypulse.vn");
    opsAndWatcher.setFullName("Mod");
    opsAndWatcher.setRole(Role.MODERATOR);
    opsAndWatcher.setActive(true);

    Incident incident = new Incident();
    ReflectionTestUtils.setField(incident, "id", UUID.randomUUID());
    incident.setTitle("Ngập sâu");
    incident.setDistrict("Hoàn Kiếm");
    incident.setLatitude(BigDecimal.valueOf(21.0285));
    incident.setLongitude(BigDecimal.valueOf(105.8542));
    incident.setReporter(reporter);

    WatchedArea modArea = new WatchedArea();
    modArea.setLabel("Hoàn Kiếm");
    modArea.setUser(opsAndWatcher);
    WatchedArea reporterArea = new WatchedArea();
    reporterArea.setLabel("Nhà tôi");
    reporterArea.setUser(reporter);

    when(userRepo.findByRoleInAndActiveTrueOrderByFullNameAsc(any())).thenReturn(List.of(opsAndWatcher));
    when(watchedAreaRepo.findMatchingAreas("Hoàn Kiếm", 21.0285, 105.8542))
        .thenReturn(List.of(modArea, reporterArea));

    notificationService.notifyIncidentCreationRecipients(incident, reporter);

    ArgumentCaptor<Notification> savedCaptor = ArgumentCaptor.forClass(Notification.class);
    verify(notificationRepo).save(savedCaptor.capture());
    assertThat(savedCaptor.getAllValues()).hasSize(1);
    assertThat(savedCaptor.getValue().getUser().getId()).isEqualTo(opsAndWatcher.getId());
    assertThat(savedCaptor.getValue().getType()).isEqualTo(NotificationType.INCIDENT_CREATED);

    // Status change deduplicates when reporter is also subscribed
    IncidentSubscription reporterSub = new IncidentSubscription();
    reporterSub.setUser(reporter);
    reporterSub.setIncident(incident);
    when(subscriptionRepo.findByIncidentIdWithUser(incident.getId())).thenReturn(List.of(reporterSub));

    notificationService.notifyIncidentChangeRecipients(
        incident, NotificationType.INCIDENT_STATUS_CHANGED,
        "T1", "M1", "T2", "M2", "admin@citypulse.vn", null, null, null);
    verify(notificationRepo, org.mockito.Mockito.times(2)).save(any());
  }

  @Test
  void incidentServiceCivicInsightsComputesMetricsAndHotspots() {
    IncidentRepository incidentRepo = mock(IncidentRepository.class);
    IncidentService service = new IncidentService(
        incidentRepo, mock(UserRepository.class), mock(VoteRepository.class),
        mock(CommentRepository.class), mock(StatusHistoryRepository.class),
        mock(IncidentImageRepository.class), mock(MediaStorageService.class),
        mock(NotificationService.class), mock(IncidentRealtimeService.class),
        mock(AuditLogService.class), mock(GamificationService.class));

    when(incidentRepo.fetchCivicInsightsSummary()).thenReturn(
        java.util.Collections.singletonList(new Object[] {2L, 1L, 1L, 1.0d, 1L, 1L}));
    when(incidentRepo.fetchTopOpenDistrictHotspots()).thenReturn(
        java.util.Collections.singletonList(new Object[] {"Hoàn Kiếm", 1L, 1L, "flood"}));

    CivicInsightsResponse insights = service.civicInsights();
    assertThat(insights.totalIncidents()).isEqualTo(2L);
    assertThat(insights.openIncidents()).isEqualTo(1L);
    assertThat(insights.resolvedIncidents()).isEqualTo(1L);
    assertThat(insights.resolutionRatePercent()).isEqualTo(50.0);
    assertThat(insights.avgResolutionHours()).isEqualTo(1.0);
    assertThat(insights.slaCompliancePercent()).isEqualTo(100.0);
    assertThat(insights.recentVerifiedCount()).isEqualTo(1L);
    assertThat(insights.hotspots()).hasSize(1);
    assertThat(insights.hotspots().getFirst().district()).isEqualTo("Hoàn Kiếm");
    assertThat(insights.hotspots().getFirst().criticalCount()).isEqualTo(1L);
    assertThat(insights.hotspots().getFirst().topCategory()).isEqualTo("flood");
  }
}
