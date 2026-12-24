package com.citypulse.users;

import com.citypulse.audit.AuditLogService;
import com.citypulse.common.ApiException;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class UserService {
  private final UserRepository users;
  private final AuditLogService auditLogService;

  public UserService(UserRepository users) {
    this(users, null);
  }

  @Autowired
  public UserService(UserRepository users, AuditLogService auditLogService) {
    this.users = users;
    this.auditLogService = auditLogService;
  }

  public List<UserSummaryResponse> list() {
    return users.findAll().stream()
        .map(UserSummaryResponse::from)
        .toList();
  }

  public List<UserSummaryResponse> listAssignableOfficials() {
    return users.findByRoleInAndActiveTrueOrderByFullNameAsc(List.of(Role.OFFICIAL, Role.ADMIN)).stream()
        .map(UserSummaryResponse::from)
        .toList();
  }

  @Transactional
  public UserSummaryResponse updateRole(UUID id, Role role) {
    return updateRole(id, role, null);
  }

  @Transactional
  public UserSummaryResponse updateRole(UUID id, Role role, String actorEmail) {
    User user = users.findById(id)
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "User not found"));
    Role oldRole = user.getRole();
    user.setRole(role);
    user.setTokenVersion(user.getTokenVersion() + 1);
    user.setUpdatedAt(Instant.now());
    users.save(user);
    recordAudit(
        actorEmail,
        "USER_ROLE_UPDATED",
        user.getId(),
        "Updated role for " + user.getEmail() + " from " + oldRole + " to " + role,
        Map.of("oldRole", oldRole.name(), "newRole", role.name(), "targetEmail", user.getEmail()));
    return UserSummaryResponse.from(user);
  }

  @Transactional
  public UserSummaryResponse updateActive(UUID id, boolean active, String actorEmail) {
    User user = users.findById(id)
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "User not found"));
    if (!active && actorEmail != null && actorEmail.equalsIgnoreCase(user.getEmail())) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Cannot disable your own admin account");
    }
    user.setActive(active);
    if (!active) {
      user.setTokenVersion(user.getTokenVersion() + 1);
    }
    user.setUpdatedAt(Instant.now());
    users.save(user);
    recordAudit(
        actorEmail,
        active ? "USER_ENABLED" : "USER_DISABLED",
        user.getId(),
        (active ? "Enabled" : "Disabled") + " account " + user.getEmail(),
        Map.of("active", active, "targetEmail", user.getEmail()));
    return UserSummaryResponse.from(user);
  }

  private void recordAudit(String actorEmail, String action, UUID targetId, String summary, Map<String, Object> metadata) {
    if (auditLogService == null) {
      return;
    }
    User actor = actorEmail == null ? null : users.findByEmailIgnoreCase(actorEmail).orElse(null);
    auditLogService.record(actor, null, action, "USER", targetId, summary, metadata);
  }
}
