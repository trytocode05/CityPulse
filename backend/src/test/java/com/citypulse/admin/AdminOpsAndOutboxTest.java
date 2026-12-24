package com.citypulse.admin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.citypulse.audit.AuditLogService;
import com.citypulse.comments.CommentRepository;
import com.citypulse.common.ApiException;
import com.citypulse.incidents.Incident;
import com.citypulse.incidents.IncidentRepository;
import com.citypulse.incidents.IncidentResponse;
import com.citypulse.incidents.IncidentService;
import com.citypulse.incidents.IncidentStatus;
import com.citypulse.incidents.Severity;
import com.citypulse.notifications.NotificationOutbox;
import com.citypulse.notifications.OutboxResponse;
import com.citypulse.users.Role;
import com.citypulse.users.User;
import com.citypulse.users.UserRepository;
import com.citypulse.users.UserService;
import com.citypulse.votes.VoteRepository;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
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
class AdminOpsAndOutboxTest {
  @Mock
  private IncidentRepository incidents;

  @Mock
  private VoteRepository votes;

  @Mock
  private CommentRepository comments;

  @Mock
  private IncidentService incidentService;

  @Mock
  private UserRepository users;

  @Mock
  private AuditLogService auditLogService;

  @InjectMocks
  private AdminOpsService adminOpsService;

  @Test
  void priorityAreasScoresAndOrdersDistrictsDeterministically() {
    UUID criticalId = UUID.randomUUID();
    UUID lowId = UUID.randomUUID();
    UUID resolvedId = UUID.randomUUID();

    Incident criticalBreached = incident(
        criticalId, "Ngập nặng", Severity.CRITICAL, IncidentStatus.CONFIRMED, "Quận 1",
        Instant.now().minus(5, ChronoUnit.DAYS), Instant.now().minus(2, ChronoUnit.DAYS));
    Incident lowOpen = incident(
        lowId, "Rác nhỏ", Severity.LOW, IncidentStatus.REPORTED, "Quận 7",
        Instant.now().minus(1, ChronoUnit.DAYS), Instant.now().plus(5, ChronoUnit.DAYS));
    Incident resolvedOnly = incident(
        resolvedId, "Đã xong", Severity.HIGH, IncidentStatus.RESOLVED, "Quận 3",
        Instant.now().minus(4, ChronoUnit.DAYS), Instant.now().plus(1, ChronoUnit.DAYS));

    when(incidents.findAll()).thenReturn(List.of(lowOpen, criticalBreached, resolvedOnly));
    when(votes.countByIncidentId(criticalId)).thenReturn(6L);
    when(comments.countByIncidentId(criticalId)).thenReturn(3L);
    when(votes.countByIncidentId(lowId)).thenReturn(0L);
    when(comments.countByIncidentId(lowId)).thenReturn(0L);
    when(votes.countByIncidentId(resolvedId)).thenReturn(2L);
    when(comments.countByIncidentId(resolvedId)).thenReturn(1L);

    List<PriorityAreaResponse> areas = adminOpsService.priorityAreas();

    assertThat(areas).hasSize(2);
    assertThat(areas.get(0).district()).isEqualTo("Quận 1");
    assertThat(areas.get(0).priorityLevel()).isEqualTo("CRITICAL");
    assertThat(areas.get(0).breachedSlaCount()).isEqualTo(1L);
    assertThat(areas.get(0).topIncidentId()).isEqualTo(criticalId);
    assertThat(areas.get(1).district()).isEqualTo("Quận 7");
    assertThat(areas.get(0).score()).isGreaterThan(areas.get(1).score());
  }

  @Test
  void exportCsvIncludesUtf8BomAndNeutralizesFormulaCells() {
    UUID id = UUID.randomUUID();
    IncidentResponse row = new IncidentResponse(
        id,
        "=CMD()",
        "Desc",
        "pothole",
        Severity.HIGH,
        IncidentStatus.REPORTED,
        "Quận 1",
        "+123 Đường A",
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
        3L,
        1L);
    when(incidentService.list(null, null, null, null, null, null, null, null, null, null, null))
        .thenReturn(List.of(row));

    byte[] csvBytes = adminOpsService.exportCsv(null, null, null, null);
    String csv = new String(csvBytes, StandardCharsets.UTF_8);

    assertThat(csv).startsWith("\uFEFFID,Tiêu đề");
    assertThat(csv).contains("\"'=CMD()\"");
    assertThat(csv).contains("\"'+123 Đường A\"");
  }

  @Test
  void outboxRedactsResetTokensWhilePreservingRegularMessages() {
    NotificationOutbox resetEntry = new NotificationOutbox();
    ReflectionTestUtils.setField(resetEntry, "id", UUID.randomUUID());
    resetEntry.setChannel("EMAIL");
    resetEntry.setRecipient("user@citypulse.vn");
    resetEntry.setSubject("Đặt lại mật khẩu CityPulse");
    resetEntry.setBody("Mã đặt lại mật khẩu của bạn là: token=secretResetTokenValue123456 (hiệu lực 30 phút).");
    resetEntry.setStatus("SIMULATED");

    OutboxResponse redacted = OutboxResponse.from(resetEntry);
    assertThat(redacted.body()).doesNotContain("secretResetTokenValue123456");
    assertThat(redacted.body()).contains("[REDACTED]");

    NotificationOutbox normalEntry = new NotificationOutbox();
    ReflectionTestUtils.setField(normalEntry, "id", UUID.randomUUID());
    normalEntry.setChannel("PUSH");
    normalEntry.setRecipient("EXPO:ExponentPushToken[abc]");
    normalEntry.setSubject("Cập nhật sự cố");
    normalEntry.setBody("Báo cáo ổ gà của bạn đã được xử lý.");
    normalEntry.setStatus("SIMULATED");

    OutboxResponse preserved = OutboxResponse.from(normalEntry);
    assertThat(preserved.body()).isEqualTo("Báo cáo ổ gà của bạn đã được xử lý.");
  }

  @Test
  void userServiceUpdateActiveBlocksSelfDisableAndAuditsOtherUsers() {
    UserService userService = new UserService(users, auditLogService);
    UUID adminId = UUID.randomUUID();
    User admin = new User();
    ReflectionTestUtils.setField(admin, "id", adminId);
    admin.setEmail("admin@citypulse.vn");
    admin.setRole(Role.ADMIN);

    when(users.findById(adminId)).thenReturn(Optional.of(admin));
    assertThatThrownBy(() -> userService.updateActive(adminId, false, "admin@citypulse.vn"))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);

    UUID citizenId = UUID.randomUUID();
    User citizen = new User();
    ReflectionTestUtils.setField(citizen, "id", citizenId);
    citizen.setEmail("citizen@citypulse.vn");
    citizen.setRole(Role.CITIZEN);
    when(users.findById(citizenId)).thenReturn(Optional.of(citizen));
    when(users.findByEmailIgnoreCase("admin@citypulse.vn")).thenReturn(Optional.of(admin));

    var res = userService.updateActive(citizenId, false, "admin@citypulse.vn");
    assertThat(res.active()).isFalse();
    assertThat(citizen.getTokenVersion()).isEqualTo(1);
    verify(auditLogService).record(
        eq(admin),
        eq(null),
        eq("USER_DISABLED"),
        eq("USER"),
        eq(citizenId),
        any(String.class),
        any());
  }

  private Incident incident(
      UUID id,
      String title,
      Severity severity,
      IncidentStatus status,
      String district,
      Instant createdAt,
      Instant slaDueAt) {
    Incident incident = new Incident();
    ReflectionTestUtils.setField(incident, "id", id);
    incident.setTitle(title);
    incident.setDescription("Mô tả");
    incident.setCategory("pothole");
    incident.setSeverity(severity);
    incident.setStatus(status);
    incident.setDistrict(district);
    incident.setAddress("123 Đường A");
    incident.setLatitude(BigDecimal.valueOf(10.77));
    incident.setLongitude(BigDecimal.valueOf(106.70));
    ReflectionTestUtils.setField(incident, "createdAt", createdAt);
    incident.setSlaDueAt(slaDueAt);
    return incident;
  }
}
