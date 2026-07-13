package com.citypulse.incidents;

import com.citypulse.common.ApiException;
import com.citypulse.comments.CommentRepository;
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
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class IncidentService {
  private final IncidentRepository incidents;
  private final UserRepository users;
  private final VoteRepository votes;
  private final CommentRepository comments;
  private final StatusHistoryRepository statusHistory;
  private final IncidentImageRepository incidentImages;
  private final MediaStorageService mediaStorage;
  private final NotificationService notificationService;
  private final IncidentRealtimeService realtimeService;

  public IncidentService(
      IncidentRepository incidents,
      UserRepository users,
      VoteRepository votes,
      CommentRepository comments,
      StatusHistoryRepository statusHistory,
      IncidentImageRepository incidentImages,
      MediaStorageService mediaStorage,
      NotificationService notificationService,
      IncidentRealtimeService realtimeService) {
    this.incidents = incidents;
    this.users = users;
    this.votes = votes;
    this.comments = comments;
    this.statusHistory = statusHistory;
    this.incidentImages = incidentImages;
    this.mediaStorage = mediaStorage;
    this.notificationService = notificationService;
    this.realtimeService = realtimeService;
  }

  @Transactional(readOnly = true)
  public List<IncidentResponse> list(IncidentStatus status, String district) {
    Sort sort = Sort.by(Sort.Direction.DESC, "createdAt");
    String normalizedDistrict = normalizeNullable(district);
    List<Incident> results;

    if (status != null && normalizedDistrict != null) {
      results = incidents.findByStatusAndDistrictIgnoreCase(status, normalizedDistrict, sort);
    } else if (status != null) {
      results = incidents.findByStatus(status, sort);
    } else if (normalizedDistrict != null) {
      results = incidents.findByDistrictIgnoreCase(normalizedDistrict, sort);
    } else {
      results = incidents.findAll(sort);
    }

    return results.stream()
        .map(this::toResponse)
        .toList();
  }

  @Transactional(readOnly = true)
  public List<IncidentResponse> listMine(String reporterEmail) {
    return incidents.findByReporterEmailIgnoreCase(reporterEmail, Sort.by(Sort.Direction.DESC, "createdAt")).stream()
        .map(this::toResponse)
        .toList();
  }

  @Transactional(readOnly = true)
  public IncidentResponse get(UUID id) {
    return toResponse(find(id));
  }

  @Transactional(readOnly = true)
  public List<IncidentResponse> nearby(double latitude, double longitude, double radiusMeters) {
    validateCoordinates(latitude, longitude);
    if (radiusMeters <= 0 || radiusMeters > 50_000) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "radiusMeters must be between 1 and 50000");
    }

    return incidents.findNearby(latitude, longitude, radiusMeters).stream()
        .map(this::toResponse)
        .toList();
  }

  @Transactional(readOnly = true)
  public List<HeatmapPointResponse> heatmap(double gridSize) {
    if (gridSize <= 0 || gridSize > 0.1d) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "gridSize must be between 0 and 0.1");
    }

    return incidents.heatmap(gridSize).stream()
        .map(row -> new HeatmapPointResponse(
            ((Number) row[0]).doubleValue(),
            ((Number) row[1]).doubleValue(),
            ((Number) row[2]).longValue()))
        .toList();
  }

  @Transactional
  public IncidentResponse create(CreateIncidentRequest request, String reporterEmail) {
    return create(request, reporterEmail, List.of(), null, null, null);
  }

  @Transactional
  public IncidentResponse create(
      CreateIncidentRequest request,
      String reporterEmail,
      List<org.springframework.web.multipart.MultipartFile> images,
      String aiCategory,
      Severity aiSeverity,
      BigDecimal aiConfidence) {
    User reporter = users.findByEmailIgnoreCase(reporterEmail)
        .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "User not found"));

    Incident incident = new Incident();
    incident.setTitle(request.title().trim());
    incident.setDescription(request.description().trim());
    incident.setCategory(request.category().trim().toLowerCase());
    incident.setSeverity(request.severity());
    incident.setDistrict(request.district().trim());
    incident.setAddress(request.address().trim());
    incident.setLatitude(request.latitude());
    incident.setLongitude(request.longitude());
    incident.setReporter(reporter);
    incidents.save(incident);
    saveImages(incident, images, aiCategory, aiSeverity, aiConfidence);
    recordStatusHistory(incident, null, IncidentStatus.REPORTED, "Incident reported by citizen", reporter);
    notificationService.notifyOperations(
        incident,
        NotificationType.INCIDENT_CREATED,
        "New incident reported",
        reporter.getFullName() + " reported: " + incident.getTitle());
    IncidentResponse response = toResponse(incident);
    realtimeService.publishIncidentChanged(response);
    return response;
  }

  @Transactional
  public IncidentResponse updateStatus(UUID id, IncidentStatus status, String note, String actorEmail) {
    Incident incident = find(id);
    User actor = users.findByEmailIgnoreCase(actorEmail)
        .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "User not found"));
    validateStatusUpdatePermission(incident, status, actor);
    IncidentStatus oldStatus = incident.getStatus();
    incident.setStatus(status);
    if (status == IncidentStatus.RESOLVED) {
      incident.setResolvedAt(Instant.now());
      if (note != null && !note.isBlank()) {
        incident.setResolutionNote(note.trim());
      }
    } else if (status != IncidentStatus.RESOLVED) {
      incident.setResolvedAt(null);
      if (status != IncidentStatus.IN_PROGRESS) {
        incident.setResolutionNote(null);
      }
    }
    recordStatusHistory(incident, oldStatus, status, normalizeNote(note), actor);
    notificationService.notifyReporter(
        incident,
        NotificationType.INCIDENT_STATUS_CHANGED,
        "Incident status updated",
        "Your report \"" + incident.getTitle() + "\" is now " + status.name().replace("_", " ").toLowerCase(),
        actorEmail);
    IncidentResponse response = toResponse(incident);
    realtimeService.publishIncidentChanged(response);
    return response;
  }

  @Transactional
  public IncidentResponse assign(UUID id, UUID assignedToUserId, String note, String actorEmail) {
    Incident incident = find(id);
    User actor = users.findByEmailIgnoreCase(actorEmail)
        .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "User not found"));
    User assignee = users.findById(assignedToUserId)
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Assigned user not found"));
    if (assignee.getRole() != com.citypulse.users.Role.OFFICIAL && assignee.getRole() != com.citypulse.users.Role.ADMIN) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Assigned user must be an official or admin");
    }

    incident.setAssignedTo(assignee);
    if (normalizeNote(note) != null) {
      incident.setResolutionNote(normalizeNote(note));
    }
    if (incident.getStatus() == IncidentStatus.CONFIRMED) {
      IncidentStatus oldStatus = incident.getStatus();
      incident.setStatus(IncidentStatus.IN_PROGRESS);
      recordStatusHistory(
          incident,
          oldStatus,
          IncidentStatus.IN_PROGRESS,
          normalizeNote(note) == null ? "Incident assigned to " + assignee.getFullName() : normalizeNote(note),
          actor);
    }

    notificationService.notifyUser(
        assignee,
        incident,
        NotificationType.INCIDENT_ASSIGNED,
        "Incident assigned to you",
        "You were assigned to handle: " + incident.getTitle());
    notificationService.notifyReporter(
        incident,
        NotificationType.INCIDENT_ASSIGNED,
        "Incident assigned",
        "Your report \"" + incident.getTitle() + "\" was assigned to " + assignee.getFullName(),
        actorEmail);

    IncidentResponse response = toResponse(incident);
    realtimeService.publishIncidentChanged(response);
    return response;
  }

  @Transactional
  public IncidentResponse confirmFromVotes(UUID id, String actorEmail) {
    Incident incident = find(id);
    if (incident.getStatus() != IncidentStatus.REPORTED) {
      return toResponse(incident);
    }

    User actor = users.findByEmailIgnoreCase(actorEmail)
        .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "User not found"));
    incident.setStatus(IncidentStatus.CONFIRMED);
    recordStatusHistory(incident, IncidentStatus.REPORTED, IncidentStatus.CONFIRMED, "Community vote threshold reached", actor);
    notificationService.notifyReporter(
        incident,
        NotificationType.INCIDENT_CONFIRMED,
        "Incident confirmed",
        "Your report \"" + incident.getTitle() + "\" reached the community confirmation threshold.",
        actorEmail);
    IncidentResponse response = toResponse(incident);
    realtimeService.publishIncidentChanged(response);
    return response;
  }

  @Transactional(readOnly = true)
  public List<StatusHistoryResponse> history(UUID incidentId) {
    find(incidentId);
    return statusHistory.findByIncidentIdOrderByCreatedAtAsc(incidentId).stream()
        .map(StatusHistoryResponse::from)
        .toList();
  }

  public Incident find(UUID id) {
    return incidents.findById(id)
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Incident not found"));
  }

  public void publishIncidentChanged(UUID id) {
    realtimeService.publishIncidentChanged(toResponse(find(id)));
  }

  private void validateCoordinates(double latitude, double longitude) {
    if (latitude < -90 || latitude > 90) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "latitude must be between -90 and 90");
    }
    if (longitude < -180 || longitude > 180) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "longitude must be between -180 and 180");
    }
  }

  private IncidentResponse toResponse(Incident incident) {
    return IncidentResponse.from(
        incident,
        incidentImages.findByIncidentIdOrderByDisplayOrderAscCreatedAtAsc(incident.getId()).stream()
            .map(IncidentImageResponse::from)
            .toList(),
        votes.countByIncidentId(incident.getId()),
        comments.countByIncidentId(incident.getId()));
  }

  private void saveImages(
      Incident incident,
      List<org.springframework.web.multipart.MultipartFile> images,
      String aiCategory,
      Severity aiSeverity,
      BigDecimal aiConfidence) {
    if (images == null || images.isEmpty()) {
      return;
    }

    List<IncidentImage> records = new ArrayList<>();
    for (int index = 0; index < images.size(); index++) {
      org.springframework.web.multipart.MultipartFile image = images.get(index);
      if (image == null || image.isEmpty()) {
        continue;
      }

      StoredMedia stored = mediaStorage.storeIncidentImage(incident.getId(), image);
      IncidentImage record = new IncidentImage();
      record.setIncident(incident);
      record.setImageUrl(stored.imageUrl());
      record.setOriginalFilename(stored.originalFilename());
      record.setContentType(stored.contentType());
      record.setSizeBytes(stored.sizeBytes());
      record.setDisplayOrder(index);
      record.setAiCategory(normalizeNullable(aiCategory));
      record.setAiSeverity(aiSeverity == null ? null : aiSeverity.name());
      record.setAiConfidence(aiConfidence);
      records.add(record);
    }

    if (!records.isEmpty()) {
      incidentImages.saveAll(records);
    }
  }

  private void recordStatusHistory(
      Incident incident,
      IncidentStatus oldStatus,
      IncidentStatus newStatus,
      String note,
      User actor) {
    StatusHistory entry = new StatusHistory();
    entry.setIncident(incident);
    entry.setChangedBy(actor);
    entry.setOldStatus(oldStatus);
    entry.setNewStatus(newStatus);
    entry.setNote(note);
    statusHistory.save(entry);
  }

  private void validateStatusUpdatePermission(Incident incident, IncidentStatus status, User actor) {
    if (status != IncidentStatus.RESOLVED) {
      return;
    }

    if (actor.getRole() == Role.ADMIN) {
      return;
    }

    User assignee = incident.getAssignedTo();
    if (assignee != null && assignee.getEmail() != null && assignee.getEmail().equalsIgnoreCase(actor.getEmail())) {
      return;
    }

    throw new ApiException(
        HttpStatus.FORBIDDEN,
        "Only the assigned handler or an admin can mark an incident as resolved");
  }

  private String normalizeNote(String note) {
    if (note == null) {
      return null;
    }
    String trimmed = note.trim();
    return trimmed.isEmpty() ? null : trimmed;
  }

  private String normalizeNullable(String value) {
    if (value == null) {
      return null;
    }
    String trimmed = value.trim();
    return trimmed.isEmpty() ? null : trimmed;
  }
}
