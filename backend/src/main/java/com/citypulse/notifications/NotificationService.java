package com.citypulse.notifications;

import com.citypulse.common.ApiException;
import com.citypulse.incidents.Incident;
import com.citypulse.realtime.IncidentRealtimeService;
import com.citypulse.users.Role;
import com.citypulse.users.User;
import com.citypulse.users.UserRepository;
import com.citypulse.watchlist.IncidentSubscription;
import com.citypulse.watchlist.IncidentSubscriptionRepository;
import com.citypulse.watchlist.WatchedArea;
import com.citypulse.watchlist.WatchedAreaRepository;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class NotificationService {
  private final NotificationRepository notifications;
  private final UserRepository users;
  private final NotificationDeviceRepository devices;
  private final NotificationDispatchService dispatchService;
  private final IncidentRealtimeService realtimeService;
  private final IncidentSubscriptionRepository subscriptions;
  private final WatchedAreaRepository watchedAreas;

  public NotificationService(NotificationRepository notifications, UserRepository users) {
    this(notifications, users, null, null, null, null, null);
  }

  public NotificationService(
      NotificationRepository notifications,
      UserRepository users,
      NotificationDeviceRepository devices,
      NotificationDispatchService dispatchService,
      IncidentRealtimeService realtimeService) {
    this(notifications, users, devices, dispatchService, realtimeService, null, null);
  }

  @Autowired
  public NotificationService(
      NotificationRepository notifications,
      UserRepository users,
      NotificationDeviceRepository devices,
      NotificationDispatchService dispatchService,
      IncidentRealtimeService realtimeService,
      IncidentSubscriptionRepository subscriptions,
      WatchedAreaRepository watchedAreas) {
    this.notifications = notifications;
    this.users = users;
    this.devices = devices;
    this.dispatchService = dispatchService;
    this.realtimeService = realtimeService;
    this.subscriptions = subscriptions;
    this.watchedAreas = watchedAreas;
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

  @Transactional
  public NotificationSummaryResponse markAllRead(String email) {
    notifications.markAllReadByUserEmail(email, Instant.now());
    return summary(email);
  }

  @Transactional
  public Map<String, String> registerDevice(String email, RegisterDeviceRequest request) {
    if (devices == null) {
      throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "Device registration is unavailable");
    }
    User user = users.findByEmailIgnoreCase(email)
        .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "User not found"));
    String platform = request.platform().trim().toUpperCase(Locale.ROOT);
    if (!"EXPO".equals(platform) && !"WEB".equals(platform)) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Platform must be EXPO or WEB");
    }
    String token = request.pushToken().trim();
    if (devices.findByUserIdAndPushToken(user.getId(), token).isEmpty()) {
      NotificationDevice device = new NotificationDevice();
      device.setUser(user);
      device.setPlatform(platform);
      device.setPushToken(token);
      devices.save(device);
    }
    return Map.of("status", "registered", "platform", platform);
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
    if (user == null) {
      return;
    }
    create(user, incident, type, title, message);
  }

  public void notifyOperations(Incident incident, NotificationType type, String title, String message) {
    users.findByRoleInAndActiveTrueOrderByFullNameAsc(List.of(Role.ADMIN, Role.MODERATOR, Role.OFFICIAL))
        .forEach(user -> create(user, incident, type, title, message));
  }

  public void notifyIncidentCreationRecipients(Incident incident, User reporter) {
    Map<UUID, RecipientEntry> recipients = new LinkedHashMap<>();
    String reporterEmail = reporter == null ? null : reporter.getEmail();

    for (User op : users.findByRoleInAndActiveTrueOrderByFullNameAsc(List.of(Role.ADMIN, Role.MODERATOR, Role.OFFICIAL))) {
      if (op.getId() != null && !isSameEmail(op.getEmail(), reporterEmail)) {
        recipients.putIfAbsent(op.getId(), new RecipientEntry(
            op,
            NotificationType.INCIDENT_CREATED,
            "New incident reported",
            (reporter == null ? "Citizen" : reporter.getFullName()) + " reported: " + incident.getTitle()));
      }
    }

    if (watchedAreas != null && incident.getLatitude() != null && incident.getLongitude() != null) {
      List<WatchedArea> matching = watchedAreas.findMatchingAreas(
          incident.getDistrict() == null ? "" : incident.getDistrict(),
          incident.getLatitude().doubleValue(),
          incident.getLongitude().doubleValue());
      for (WatchedArea area : matching) {
        User watcher = area.getUser();
        if (watcher != null && watcher.isActive() && watcher.getId() != null
            && !isSameEmail(watcher.getEmail(), reporterEmail)) {
          recipients.putIfAbsent(watcher.getId(), new RecipientEntry(
              watcher,
              NotificationType.AREA_ALERT,
              "Cảnh báo khu vực: " + area.getLabel(),
              "Có sự cố mới tại " + incident.getDistrict() + ": " + incident.getTitle()));
        }
      }
    }

    recipients.values().forEach(entry -> create(entry.user(), incident, entry.type(), entry.title(), entry.message()));
  }

  public void notifyIncidentChangeRecipients(
      Incident incident,
      NotificationType type,
      String reporterTitle,
      String reporterMessage,
      String watcherTitle,
      String watcherMessage,
      String actorEmail,
      User extraDirectUser,
      String extraDirectTitle,
      String extraDirectMessage) {
    Map<UUID, RecipientEntry> recipients = new LinkedHashMap<>();

    if (extraDirectUser != null && extraDirectUser.getId() != null && !isSameEmail(extraDirectUser.getEmail(), actorEmail)) {
      recipients.putIfAbsent(extraDirectUser.getId(), new RecipientEntry(
          extraDirectUser,
          type,
          extraDirectTitle,
          extraDirectMessage));
    }

    User reporter = incident.getReporter();
    if (reporter != null && reporter.getId() != null && !isSameEmail(reporter.getEmail(), actorEmail)) {
      recipients.putIfAbsent(reporter.getId(), new RecipientEntry(
          reporter,
          type,
          reporterTitle,
          reporterMessage));
    }

    if (subscriptions != null && incident.getId() != null) {
      for (IncidentSubscription sub : subscriptions.findByIncidentIdWithUser(incident.getId())) {
        User watcher = sub.getUser();
        if (watcher != null && watcher.isActive() && watcher.getId() != null
            && !isSameEmail(watcher.getEmail(), actorEmail)) {
          recipients.putIfAbsent(watcher.getId(), new RecipientEntry(
              watcher,
              type,
              watcherTitle,
              watcherMessage));
        }
      }
    }

    recipients.values().forEach(entry -> create(entry.user(), incident, entry.type(), entry.title(), entry.message()));
  }

  private boolean isSameEmail(String a, String b) {
    return a != null && b != null && a.equalsIgnoreCase(b);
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
    Notification saved = notifications.save(notification);

    if (dispatchService != null) {
      dispatchService.sendPush(user, title, message);
      if (type == NotificationType.INCIDENT_ASSIGNED
          || type == NotificationType.INCIDENT_STATUS_CHANGED
          || type == NotificationType.INCIDENT_REOPENED
          || type == NotificationType.SLA_ALERT) {
        dispatchService.sendEmail(user, user.getEmail(), "[CityPulse] " + title, message);
      }
    }

    if (realtimeService != null && user != null && user.getId() != null) {
      realtimeService.publishNotificationCreated(user.getId(), NotificationResponse.from(saved));
    }
  }

  private record RecipientEntry(User user, NotificationType type, String title, String message) {}
}
