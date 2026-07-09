package com.citypulse.notifications;

import java.time.Instant;
import java.util.UUID;

public record NotificationResponse(
    UUID id,
    UUID incidentId,
    NotificationType type,
    String title,
    String message,
    boolean read,
    Instant readAt,
    Instant createdAt) {
  static NotificationResponse from(Notification notification) {
    return new NotificationResponse(
        notification.getId(),
        notification.getIncident() == null ? null : notification.getIncident().getId(),
        notification.getType(),
        notification.getTitle(),
        notification.getMessage(),
        notification.getReadAt() != null,
        notification.getReadAt(),
        notification.getCreatedAt());
  }
}
