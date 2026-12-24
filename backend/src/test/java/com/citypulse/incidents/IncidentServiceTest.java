package com.citypulse.incidents;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.citypulse.audit.AuditLogService;
import com.citypulse.comments.CommentRepository;
import com.citypulse.common.ApiException;
import com.citypulse.gamification.GamificationService;
import com.citypulse.media.MediaStorageService;
import com.citypulse.media.StoredMedia;
import com.citypulse.notifications.NotificationService;
import com.citypulse.notifications.NotificationType;
import com.citypulse.realtime.IncidentRealtimeService;
import com.citypulse.users.Role;
import com.citypulse.users.User;
import com.citypulse.users.UserRepository;
import com.citypulse.votes.VoteRepository;
import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.util.ReflectionTestUtils;

@ExtendWith(MockitoExtension.class)
class IncidentServiceTest {
  @Mock
  private IncidentRepository incidents;

  @Mock
  private UserRepository users;

  @Mock
  private VoteRepository votes;

  @Mock
  private CommentRepository comments;

  @Mock
  private StatusHistoryRepository statusHistory;

  @Mock
  private IncidentImageRepository incidentImages;

  @Mock
  private MediaStorageService mediaStorage;

  @Mock
  private NotificationService notificationService;

  @Mock
  private IncidentRealtimeService realtimeService;

  @Mock
  private AuditLogService auditLogService;

  @Mock
  private GamificationService gamificationService;

  @InjectMocks
  private IncidentService incidentService;

  @Test
  void assignedOfficialCanMarkIncidentResolved() {
    UUID incidentId = UUID.randomUUID();
    User reporter = user(UUID.randomUUID(), "reporter@citypulse.vn", Role.CITIZEN, "Nguoi bao cao");
    User assignee = user(UUID.randomUUID(), "official@citypulse.vn", Role.OFFICIAL, "Can bo xu ly");
    Incident incident = incident(incidentId, reporter, assignee, IncidentStatus.IN_PROGRESS);

    stubIncidentLookups(incidentId, incident);
    when(users.findByEmailIgnoreCase("official@citypulse.vn")).thenReturn(Optional.of(assignee));

    IncidentResponse response = incidentService.updateStatus(
        incidentId,
        IncidentStatus.RESOLVED,
        "Da sua xong",
        "official@citypulse.vn");

    assertThat(response.status()).isEqualTo(IncidentStatus.RESOLVED);
    assertThat(response.resolutionNote()).isEqualTo("Da sua xong");
    assertThat(response.resolvedAt()).isNotNull();
    verify(statusHistory).save(any(StatusHistory.class));
    verify(notificationService).notifyIncidentChangeRecipients(
        eq(incident),
        eq(NotificationType.INCIDENT_STATUS_CHANGED),
        eq("Incident status updated"),
        eq("Your report \"" + incident.getTitle() + "\" is now resolved"),
        any(),
        any(),
        eq("official@citypulse.vn"),
        eq(null),
        eq(null),
        eq(null));
    verify(realtimeService).publishIncidentChanged(response);
  }

  @Test
  void moderatorCannotMarkAssignedIncidentResolved() {
    UUID incidentId = UUID.randomUUID();
    User reporter = user(UUID.randomUUID(), "reporter@citypulse.vn", Role.CITIZEN, "Nguoi bao cao");
    User assignee = user(UUID.randomUUID(), "official@citypulse.vn", Role.OFFICIAL, "Can bo xu ly");
    User moderator = user(UUID.randomUUID(), "moderator@citypulse.vn", Role.MODERATOR, "Dieu phoi vien");
    Incident incident = incident(incidentId, reporter, assignee, IncidentStatus.IN_PROGRESS);

    when(incidents.findById(incidentId)).thenReturn(Optional.of(incident));
    when(users.findByEmailIgnoreCase("moderator@citypulse.vn")).thenReturn(Optional.of(moderator));

    assertThatThrownBy(() -> incidentService.updateStatus(
        incidentId,
        IncidentStatus.RESOLVED,
        "Dong ticket",
        "moderator@citypulse.vn"))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.FORBIDDEN);

    verify(statusHistory, never()).save(any(StatusHistory.class));
    verify(notificationService, never()).notifyIncidentChangeRecipients(
        any(), any(), any(), any(), any(), any(), any(), any(), any(), any());
    verify(realtimeService, never()).publishIncidentChanged(any());
  }

  @Test
  void adminCanOverrideAndMarkIncidentResolved() {
    UUID incidentId = UUID.randomUUID();
    User reporter = user(UUID.randomUUID(), "reporter@citypulse.vn", Role.CITIZEN, "Nguoi bao cao");
    User assignee = user(UUID.randomUUID(), "official@citypulse.vn", Role.OFFICIAL, "Can bo xu ly");
    User admin = user(UUID.randomUUID(), "admin@citypulse.vn", Role.ADMIN, "Quan tri");
    Incident incident = incident(incidentId, reporter, assignee, IncidentStatus.IN_PROGRESS);

    stubIncidentLookups(incidentId, incident);
    when(users.findByEmailIgnoreCase("admin@citypulse.vn")).thenReturn(Optional.of(admin));

    IncidentResponse response = incidentService.updateStatus(
        incidentId,
        IncidentStatus.RESOLVED,
        "Admin xac nhan hoan tat",
        "admin@citypulse.vn");

    assertThat(response.status()).isEqualTo(IncidentStatus.RESOLVED);
    assertThat(response.resolutionNote()).isEqualTo("Admin xac nhan hoan tat");
    assertThat(response.resolvedAt()).isNotNull();
    verify(statusHistory).save(any(StatusHistory.class));
    verify(realtimeService).publishIncidentChanged(response);
  }

  @Test
  @SuppressWarnings("unchecked")
  void createWithAiMetadataPersistsImageDimensionsBoundingBoxesAndAwardsXp() {
    UUID incidentId = UUID.randomUUID();
    User reporter = user(UUID.randomUUID(), "reporter@citypulse.vn", Role.CITIZEN, "Nguoi bao cao");
    when(users.findByEmailIgnoreCase("reporter@citypulse.vn")).thenReturn(Optional.of(reporter));
    when(incidents.save(any(Incident.class))).thenAnswer(inv -> {
      Incident saved = inv.getArgument(0);
      ReflectionTestUtils.setField(saved, "id", incidentId);
      return saved;
    });
    when(incidentImages.findByIncidentIdOrderByDisplayOrderAscCreatedAtAsc(incidentId)).thenReturn(List.of());
    when(votes.countByIncidentId(incidentId)).thenReturn(0L);
    when(comments.countByIncidentId(incidentId)).thenReturn(0L);

    MockMultipartFile file = new MockMultipartFile("images", "pothole.jpg", "image/jpeg", new byte[] {1, 2, 3, 4});
    when(mediaStorage.storeIncidentImage(incidentId, file))
        .thenReturn(new StoredMedia("/uploads/incidents/pothole.jpg", "pothole.jpg", "image/jpeg", 4L, 800, 600));

    CreateIncidentRequest request = new CreateIncidentRequest(
        "Ổ gà lớn",
        "Mặt đường lún sâu",
        "pothole",
        Severity.CRITICAL,
        "Quận 1",
        "123 Lê Lợi",
        BigDecimal.valueOf(10.774),
        BigDecimal.valueOf(106.701));
    String detectionsJson = "[{\"label\":\"pothole\",\"confidence\":0.91}]";

    IncidentResponse response = incidentService.create(
        request,
        "reporter@citypulse.vn",
        List.of(file),
        "pothole",
        Severity.HIGH,
        BigDecimal.valueOf(0.91),
        detectionsJson,
        null,
        null,
        "yolov8-citypulse",
        42);

    assertThat(response.id()).isEqualTo(incidentId);
    assertThat(response.slaDueAt()).isNotNull();

    ArgumentCaptor<List<IncidentImage>> imagesCaptor = ArgumentCaptor.forClass(List.class);
    verify(incidentImages).saveAll(imagesCaptor.capture());
    IncidentImage savedImg = imagesCaptor.getValue().getFirst();
    assertThat(savedImg.getImageRole()).isEqualTo("BEFORE_EVIDENCE");
    assertThat(savedImg.getImageWidth()).isEqualTo(800);
    assertThat(savedImg.getImageHeight()).isEqualTo(600);
    assertThat(savedImg.getAiDetectionsJson()).isEqualTo(detectionsJson);
    assertThat(savedImg.getAiModelVersion()).isEqualTo("yolov8-citypulse");
    assertThat(savedImg.getAiLatencyMs()).isEqualTo(42);

    verify(gamificationService).awardXp(
        eq(reporter),
        any(Incident.class),
        eq("REPORT_CREATED"),
        eq(GamificationService.XP_REPORT_CREATED),
        any(String.class));
  }

  @Test
  void updateAndDeleteRespectOwnerAndReportedStatusRules() {
    UUID incidentId = UUID.randomUUID();
    User reporter = user(UUID.randomUUID(), "reporter@citypulse.vn", Role.CITIZEN, "Nguoi bao cao");
    User other = user(UUID.randomUUID(), "other@citypulse.vn", Role.CITIZEN, "Nguoi khac");
    User admin = user(UUID.randomUUID(), "admin@citypulse.vn", Role.ADMIN, "Quan tri");
    Incident incident = incident(incidentId, reporter, null, IncidentStatus.REPORTED);

    UpdateIncidentRequest updateReq = new UpdateIncidentRequest(
        "Tiêu đề mới",
        "Mô tả mới",
        "flood",
        Severity.CRITICAL,
        "Quận 3",
        "456 Võ Văn Tần",
        BigDecimal.valueOf(10.778),
        BigDecimal.valueOf(106.690));

    when(incidents.findById(incidentId)).thenReturn(Optional.of(incident));
    when(users.findByEmailIgnoreCase("other@citypulse.vn")).thenReturn(Optional.of(other));
    assertThatThrownBy(() -> incidentService.update(incidentId, updateReq, "other@citypulse.vn"))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.FORBIDDEN);

    stubIncidentLookups(incidentId, incident);
    when(users.findByEmailIgnoreCase("reporter@citypulse.vn")).thenReturn(Optional.of(reporter));
    IncidentResponse updated = incidentService.update(incidentId, updateReq, "reporter@citypulse.vn");
    assertThat(updated.title()).isEqualTo("Tiêu đề mới");
    assertThat(updated.category()).isEqualTo("flood");

    incident.setStatus(IncidentStatus.CONFIRMED);
    assertThatThrownBy(() -> incidentService.update(incidentId, updateReq, "reporter@citypulse.vn"))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.CONFLICT);

    assertThatThrownBy(() -> incidentService.delete(incidentId, "reporter@citypulse.vn"))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.CONFLICT);

    when(users.findByEmailIgnoreCase("admin@citypulse.vn")).thenReturn(Optional.of(admin));
    incidentService.delete(incidentId, "admin@citypulse.vn");
    verify(incidents).delete(incident);
    verify(realtimeService).publishIncidentDeleted(incidentId);
  }

  @Test
  void duplicatesReturnsOpenNearbyMatchesAndValidatesRadius() {
    UUID incidentId = UUID.randomUUID();
    User reporter = user(UUID.randomUUID(), "reporter@citypulse.vn", Role.CITIZEN, "Nguoi bao cao");
    Incident open = incident(incidentId, reporter, null, IncidentStatus.REPORTED);

    when(incidents.findOpenDuplicates(10.77, 106.70, 150.0, "pothole")).thenReturn(List.of(open));
    when(incidentImages.findByIncidentIdOrderByDisplayOrderAscCreatedAtAsc(incidentId)).thenReturn(List.of());
    when(votes.countByIncidentId(incidentId)).thenReturn(2L);
    when(comments.countByIncidentId(incidentId)).thenReturn(1L);

    List<IncidentResponse> results = incidentService.duplicates(10.77, 106.70, "pothole", 150.0);
    assertThat(results).hasSize(1);
    assertThat(results.getFirst().votes()).isEqualTo(2L);

    assertThatThrownBy(() -> incidentService.duplicates(10.77, 106.70, "pothole", 0))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);
  }

  @Test
  @SuppressWarnings("unchecked")
  void uploadResolutionProofRequiresAssignedHandlerOrAdminAndSavesAfterProof() {
    UUID incidentId = UUID.randomUUID();
    User reporter = user(UUID.randomUUID(), "reporter@citypulse.vn", Role.CITIZEN, "Nguoi bao cao");
    User assignee = user(UUID.randomUUID(), "official@citypulse.vn", Role.OFFICIAL, "Can bo");
    User otherOfficial = user(UUID.randomUUID(), "other-official@citypulse.vn", Role.OFFICIAL, "Can bo khac");
    Incident incident = incident(incidentId, reporter, assignee, IncidentStatus.IN_PROGRESS);

    when(incidents.findById(incidentId)).thenReturn(Optional.of(incident));
    when(users.findByEmailIgnoreCase("other-official@citypulse.vn")).thenReturn(Optional.of(otherOfficial));
    MockMultipartFile proofFile = new MockMultipartFile("images", "after.jpg", "image/jpeg", new byte[] {9, 8, 7});

    assertThatThrownBy(() -> incidentService.uploadResolutionProof(
        incidentId,
        List.of(proofFile),
        "Done",
        true,
        "other-official@citypulse.vn"))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.FORBIDDEN);

    when(users.findByEmailIgnoreCase("official@citypulse.vn")).thenReturn(Optional.of(assignee));
    assertThatThrownBy(() -> incidentService.uploadResolutionProof(
        incidentId,
        List.of(),
        "No image",
        true,
        "official@citypulse.vn"))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);

    stubIncidentLookups(incidentId, incident);
    when(mediaStorage.storeIncidentImage(incidentId, proofFile))
        .thenReturn(new StoredMedia("/uploads/incidents/after.jpg", "after.jpg", "image/jpeg", 3L, 640, 480));

    IncidentResponse response = incidentService.uploadResolutionProof(
        incidentId,
        List.of(proofFile),
        "Đã vá xong mặt đường",
        true,
        "official@citypulse.vn");

    assertThat(response.status()).isEqualTo(IncidentStatus.RESOLVED);
    assertThat(response.resolutionNote()).isEqualTo("Đã vá xong mặt đường");
    ArgumentCaptor<List<IncidentImage>> imagesCaptor = ArgumentCaptor.forClass(List.class);
    verify(incidentImages).saveAll(imagesCaptor.capture());
    assertThat(imagesCaptor.getValue().getFirst().getImageRole()).isEqualTo("AFTER_PROOF");
  }

  @Test
  void verifyResolutionConfirmedAndReopenCapBehavior() {
    UUID incidentId = UUID.randomUUID();
    User reporter = user(UUID.randomUUID(), "reporter@citypulse.vn", Role.CITIZEN, "Nguoi bao cao");
    User other = user(UUID.randomUUID(), "other@citypulse.vn", Role.CITIZEN, "Nguoi khac");
    User assignee = user(UUID.randomUUID(), "official@citypulse.vn", Role.OFFICIAL, "Can bo");
    Incident incident = incident(incidentId, reporter, assignee, IncidentStatus.RESOLVED);

    when(incidents.findById(incidentId)).thenReturn(Optional.of(incident));
    when(users.findByEmailIgnoreCase("other@citypulse.vn")).thenReturn(Optional.of(other));
    assertThatThrownBy(() -> incidentService.verifyResolution(incidentId, true, "OK", "other@citypulse.vn"))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.FORBIDDEN);

    stubIncidentLookups(incidentId, incident);
    when(users.findByEmailIgnoreCase("reporter@citypulse.vn")).thenReturn(Optional.of(reporter));

    IncidentResponse verified = incidentService.verifyResolution(
        incidentId,
        true,
        "Mặt đường đã phẳng đẹp",
        "reporter@citypulse.vn");
    assertThat(verified.citizenVerified()).isTrue();
    assertThat(verified.citizenVerifiedAt()).isNotNull();
    verify(gamificationService).awardXp(
        eq(reporter),
        eq(incident),
        eq("RESOLUTION_VERIFIED"),
        eq(GamificationService.XP_RESOLUTION_VERIFIED),
        any(String.class));

    // Reopen path & max 3 cap
    IncidentResponse reopened = incidentService.verifyResolution(
        incidentId,
        false,
        "Vẫn còn đọng nước",
        "reporter@citypulse.vn");
    assertThat(reopened.status()).isEqualTo(IncidentStatus.IN_PROGRESS);
    assertThat(reopened.reopenCount()).isEqualTo(1);
    assertThat(reopened.citizenVerified()).isFalse();
    verify(notificationService).notifyOperations(
        eq(incident),
        eq(NotificationType.INCIDENT_REOPENED),
        any(String.class),
        any(String.class));

    incident.setStatus(IncidentStatus.RESOLVED);
    incident.setReopenCount(3);
    assertThatThrownBy(() -> incidentService.verifyResolution(
        incidentId,
        false,
        "Mở lại lần 4",
        "reporter@citypulse.vn"))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.CONFLICT);
  }

  private void stubIncidentLookups(UUID incidentId, Incident incident) {
    when(incidents.findById(incidentId)).thenReturn(Optional.of(incident));
    when(incidentImages.findByIncidentIdOrderByDisplayOrderAscCreatedAtAsc(incidentId)).thenReturn(List.of());
    when(votes.countByIncidentId(incidentId)).thenReturn(0L);
    when(comments.countByIncidentId(incidentId)).thenReturn(0L);
  }

  private Incident incident(UUID id, User reporter, User assignee, IncidentStatus status) {
    Incident incident = new Incident();
    ReflectionTestUtils.setField(incident, "id", id);
    incident.setTitle("O ga tren duong");
    incident.setDescription("Can xu ly som");
    incident.setCategory("road");
    incident.setSeverity(Severity.HIGH);
    incident.setStatus(status);
    incident.setDistrict("Quan 1");
    incident.setAddress("123 Nguyen Hue");
    incident.setLatitude(BigDecimal.valueOf(10.7769));
    incident.setLongitude(BigDecimal.valueOf(106.7009));
    incident.setReporter(reporter);
    incident.setAssignedTo(assignee);
    return incident;
  }

  private User user(UUID id, String email, Role role, String fullName) {
    User user = new User();
    ReflectionTestUtils.setField(user, "id", id);
    user.setEmail(email);
    user.setRole(role);
    user.setFullName(fullName);
    return user;
  }
}
