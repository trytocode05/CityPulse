package com.citypulse.admin;

import com.citypulse.incidents.AssignIncidentRequest;
import com.citypulse.incidents.IncidentResponse;
import com.citypulse.incidents.IncidentService;
import com.citypulse.users.UpdateUserRoleRequest;
import com.citypulse.users.UserService;
import com.citypulse.users.UserSummaryResponse;
import jakarta.validation.Valid;
import java.security.Principal;
import java.util.List;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin")
public class AdminController {
  private final UserService userService;
  private final IncidentService incidentService;

  public AdminController(UserService userService, IncidentService incidentService) {
    this.userService = userService;
    this.incidentService = incidentService;
  }

  @GetMapping("/users")
  List<UserSummaryResponse> users() {
    return userService.list();
  }

  @GetMapping("/users/assignable")
  List<UserSummaryResponse> assignableUsers() {
    return userService.listAssignableOfficials();
  }

  @PatchMapping("/users/{id}/role")
  UserSummaryResponse updateRole(
      @PathVariable UUID id,
      @Valid @RequestBody UpdateUserRoleRequest request) {
    return userService.updateRole(id, request.role());
  }

  @PatchMapping("/incidents/{id}/assign")
  IncidentResponse assignIncident(
      @PathVariable UUID id,
      @Valid @RequestBody AssignIncidentRequest request,
      Principal principal) {
    return incidentService.assign(id, request.assignedToUserId(), request.note(), principal.getName());
  }
}
