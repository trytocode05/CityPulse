package com.citypulse.admin;

import com.citypulse.audit.AuditLogResponse;
import com.citypulse.audit.AuditLogService;
import com.citypulse.incidents.AssignIncidentRequest;
import com.citypulse.incidents.IncidentResponse;
import com.citypulse.incidents.IncidentService;
import com.citypulse.incidents.IncidentStatus;
import com.citypulse.incidents.Severity;
import com.citypulse.notifications.NotificationDispatchService;
import com.citypulse.notifications.OutboxResponse;
import com.citypulse.users.UpdateUserActiveRequest;
import com.citypulse.users.UpdateUserRoleRequest;
import com.citypulse.users.UserService;
import com.citypulse.users.UserSummaryResponse;
import jakarta.validation.Valid;
import java.security.Principal;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin")
public class AdminController {
  private final UserService userService;
  private final IncidentService incidentService;
  private final AdminOpsService adminOpsService;
  private final AuditLogService auditLogService;
  private final NotificationDispatchService notificationDispatchService;

  public AdminController(UserService userService, IncidentService incidentService) {
    this(userService, incidentService, null, null, null);
  }

  @Autowired
  public AdminController(
      UserService userService,
      IncidentService incidentService,
      AdminOpsService adminOpsService,
      AuditLogService auditLogService,
      NotificationDispatchService notificationDispatchService) {
    this.userService = userService;
    this.incidentService = incidentService;
    this.adminOpsService = adminOpsService;
    this.auditLogService = auditLogService;
    this.notificationDispatchService = notificationDispatchService;
  }

  @GetMapping("/users")
  @PreAuthorize("hasRole('ADMIN')")
  List<UserSummaryResponse> users() {
    return userService.list();
  }

  @GetMapping("/users/assignable")
  @PreAuthorize("hasAnyRole('MODERATOR','OFFICIAL','ADMIN')")
  List<UserSummaryResponse> assignableUsers() {
    return userService.listAssignableOfficials();
  }

  @PatchMapping("/users/{id}/role")
  @PreAuthorize("hasRole('ADMIN')")
  UserSummaryResponse updateRole(
      @PathVariable UUID id,
      @Valid @RequestBody UpdateUserRoleRequest request,
      Principal principal) {
    return userService.updateRole(id, request.role(), principal == null ? null : principal.getName());
  }

  @PatchMapping("/users/{id}/active")
  @PreAuthorize("hasRole('ADMIN')")
  UserSummaryResponse updateActive(
      @PathVariable UUID id,
      @Valid @RequestBody UpdateUserActiveRequest request,
      Principal principal) {
    return userService.updateActive(id, request.active(), principal == null ? null : principal.getName());
  }

  @PatchMapping("/incidents/{id}/assign")
  @PreAuthorize("hasAnyRole('MODERATOR','OFFICIAL','ADMIN')")
  IncidentResponse assignIncident(
      @PathVariable UUID id,
      @Valid @RequestBody AssignIncidentRequest request,
      Principal principal) {
    return incidentService.assign(id, request.assignedToUserId(), request.note(), principal.getName());
  }

  @PatchMapping("/incidents/bulk-status")
  @PreAuthorize("hasAnyRole('MODERATOR','OFFICIAL','ADMIN')")
  List<IncidentResponse> bulkStatus(
      @Valid @RequestBody BulkStatusRequest request,
      Principal principal) {
    return adminOpsService.bulkUpdateStatus(request, principal.getName());
  }

  @PatchMapping("/incidents/bulk-assign")
  @PreAuthorize("hasAnyRole('MODERATOR','OFFICIAL','ADMIN')")
  List<IncidentResponse> bulkAssign(
      @Valid @RequestBody BulkAssignRequest request,
      Principal principal) {
    return adminOpsService.bulkAssign(request, principal.getName());
  }

  @GetMapping("/priority-areas")
  @PreAuthorize("hasAnyRole('MODERATOR','OFFICIAL','ADMIN')")
  List<PriorityAreaResponse> priorityAreas() {
    return adminOpsService.priorityAreas();
  }

  @GetMapping("/audit-logs")
  @PreAuthorize("hasAnyRole('MODERATOR','OFFICIAL','ADMIN')")
  List<AuditLogResponse> auditLogs(
      @RequestParam(required = false) UUID incidentId,
      @RequestParam(defaultValue = "50") int limit) {
    return auditLogService.list(incidentId, limit);
  }

  @GetMapping("/incidents/export")
  @PreAuthorize("hasAnyRole('MODERATOR','OFFICIAL','ADMIN')")
  ResponseEntity<byte[]> exportCsv(
      @RequestParam(required = false) IncidentStatus status,
      @RequestParam(required = false) String district,
      @RequestParam(required = false) Severity severity,
      @RequestParam(required = false) String q) {
    byte[] payload = adminOpsService.exportCsv(status, district, severity, q);
    return ResponseEntity.ok()
        .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"citypulse-incidents.csv\"")
        .contentType(MediaType.parseMediaType("text/csv; charset=UTF-8"))
        .body(payload);
  }

  @GetMapping("/outbox")
  @PreAuthorize("hasRole('ADMIN')")
  List<OutboxResponse> outbox(@RequestParam(defaultValue = "30") int limit) {
    return notificationDispatchService.listOutbox(limit);
  }
}
