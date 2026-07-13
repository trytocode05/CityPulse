package com.citypulse.incidents;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.citypulse.comments.CommentRepository;
import com.citypulse.common.ApiException;
import com.citypulse.media.MediaStorageService;
import com.citypulse.notifications.NotificationService;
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
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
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
    verify(notificationService).notifyReporter(
        incident,
        com.citypulse.notifications.NotificationType.INCIDENT_STATUS_CHANGED,
        "Incident status updated",
        "Your report \"" + incident.getTitle() + "\" is now resolved",
        "official@citypulse.vn");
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
    verify(notificationService, never()).notifyReporter(any(), any(), any(), any(), any());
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
