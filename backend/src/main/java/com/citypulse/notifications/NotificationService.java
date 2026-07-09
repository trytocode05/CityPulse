package com.citypulse.notifications;

import com.citypulse.common.ApiException;
import com.citypulse.incidents.Incident;
import com.citypulse.users.User;
import com.citypulse.users.UserRepository;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class NotificationService {
  private final NotificationRepository notifications;
  private final UserRepository users;

  public NotificationService(NotificationRepository notifications, UserRepository users) {
    this.notifications = notifications;
    this.users = users;
  }

  public List<NotificationResponse> list(String email, int limit) {
    int safeLimit = Math.max(1, Math.min(limit, 50));
    return notifications.findByUserEmailIgnoreCaseOrderByCreatedAtDesc(email, PageRequest.of(0, safeLimit))
        .stream()
        .map(NotificationResponse::from)
        .toList();
  }

  public NotificationSummaryResponse summary(String email) {
    return new NotificationSummaryResponse(notifications.countByUserEmailIgnoreCaseAndReadAtIsNull(email));
  }

  @Transactional
  public NotificationResponse markRead(UUID id, String email) {
    Notification notification = notifications.findByIdAndUserEmailIgnoreCase(id, email)
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Notification not found"));
    if (notification.getReadAt() == null) {
      notification.setReadAt(Instant.now());
    }
    return NotificationResponse.from(notification);
  }

  public void notifyReporter(
      Incident incident,
      NotificationType type,
      String title,
      String message,
      String actorEmail) {
    if (incident.getReporter() == null || incident.getReporter().getEmail().equalsIgnoreCase(actorEmail)) {
      return;
    }
    create(incident.getReporter(), incident, type, title, message);
  }

  public void notifyUser(User user, Incident incident, NotificationType type, String title, String message) {
    create(user, incident, type, title, message);
  }

  public void notifyOperations(Incident incident, NotificationType type, String title, String message) {
    users.findByRoleInOrderByFullNameAsc(List.of(
            com.citypulse.users.Role.ADMIN,
            com.citypulse.users.Role.MODERATOR,
            com.citypulse.users.Role.OFFICIAL))
        .forEach(user -> create(user, incident, type, title, message));
  }

  private void create(
      User user,
      Incident incident,
      NotificationType type,
      String title,
      String message) {
    Notification notification = new Notification();
    notification.setUser(user);
    notification.setIncident(incident);
    notification.setType(type);
    notification.setTitle(title);
    notification.setMessage(message);
    notifications.save(notification);
  }
}
