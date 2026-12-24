package com.citypulse.notifications;

import jakarta.validation.Valid;
import java.security.Principal;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/notifications")
public class NotificationController {
  private final NotificationService service;

  public NotificationController(NotificationService service) {
    this.service = service;
  }

  @GetMapping
  List<NotificationResponse> list(
      @RequestParam(defaultValue = "20") int limit,
      Principal principal) {
    return service.list(principal.getName(), limit);
  }

  @GetMapping("/summary")
  NotificationSummaryResponse summary(Principal principal) {
    return service.summary(principal.getName());
  }

  @PatchMapping("/{id}/read")
  NotificationResponse markRead(@PathVariable UUID id, Principal principal) {
    return service.markRead(id, principal.getName());
  }

  @PatchMapping("/read-all")
  NotificationSummaryResponse markAllRead(Principal principal) {
    return service.markAllRead(principal.getName());
  }

  @PostMapping("/devices")
  Map<String, String> registerDevice(
      @Valid @RequestBody RegisterDeviceRequest request,
      Principal principal) {
    return service.registerDevice(principal.getName(), request);
  }
}
