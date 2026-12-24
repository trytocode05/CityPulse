package com.citypulse.incidents;

import com.citypulse.audit.AuditLogService;
import com.citypulse.comments.CommentRepository;
import com.citypulse.common.ApiException;
import com.citypulse.gamification.GamificationService;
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
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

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
  private final AuditLogService auditLogService;
  private final GamificationService gamificationService;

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
    this(
        incidents,
        users,
        votes,
        comments,
        statusHistory,
        incidentImages,
        mediaStorage,
        notificationService,
        realtimeService,
        null,
        null);
  }

  @Autowired
  public IncidentService(
      IncidentRepository incidents,
      UserRepository users,
      VoteRepository votes,
      CommentRepository comments,
      StatusHistoryRepository statusHistory,
      IncidentImageRepository incidentImages,
      MediaStorageService mediaStorage,
      NotificationService notificationService,
      IncidentRealtimeService realtimeService,
      AuditLogService auditLogService,
      GamificationService gamificationService) {
    this.incidents = incidents;
    this.users = users;
    this.votes = votes;
    this.comments = comments;
    this.statusHistory = statusHistory;
    this.incidentImages = incidentImages;
    this.mediaStorage = mediaStorage;
    this.notificationService = notificationService;
    this.realtimeService = realtimeService;
    this.auditLogService = auditLogService;
    this.gamificationService = gamificationService;
  }

  @Transactional(readOnly = true)
  public List<IncidentResponse> list(IncidentStatus status, String district) {
    return list(status, district, null, null, null, null, null, null, null, null, null);
  }

  @Transactional(readOnly = true)
  public List<IncidentResponse> list(
      IncidentStatus status,
      String district,
      String category,
      Severity severity,
      String q,
      Long minVotes,
      Long minComments,
      BigDecimal minAiConfidence,
      Instant from,
      Instant to,
      UUID assignedToId) {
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

    String normalizedCategory = normalizeNullable(category);
    String normalizedQuery = normalizeNullable(q);
    String lowerQuery = normalizedQuery == null ? null : normalizedQuery.toLowerCase(Locale.ROOT);

    return results.stream()
        .filter(incident -> normalizedCategory == null
            || incident.getCategory().equalsIgnoreCase(normalizedCategory))
        .filter(incident -> severity == null || incident.getSeverity() == severity)
        .filter(incident -> from == null || !incident.getCreatedAt().isBefore(from))
        .filter(incident -> to == null || !incident.getCreatedAt().isAfter(to))
        .filter(incident -> assignedToId == null
            || (incident.getAssignedTo() != null && assignedToId.equals(incident.getAssignedTo().getId())))
        .filter(incident -> lowerQuery == null
            || containsIgnoreCase(incident.getTitle(), lowerQuery)
            || containsIgnoreCase(incident.getDescription(), lowerQuery)
            || containsIgnoreCase(incident.getAddress(), lowerQuery)
            || containsIgnoreCase(incident.getDistrict(), lowerQuery))
        .map(this::toResponse)
        .filter(resp -> minVotes == null || resp.votes() >= minVotes)
        .filter(resp -> minComments == null || resp.comments() >= minComments)
        .filter(resp -> minAiConfidence == null || resp.images().stream()
            .anyMatch(img -> img.aiConfidence() != null && img.aiConfidence().compareTo(minAiConfidence) >= 0))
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
    if (!Double.isFinite(radiusMeters) || radiusMeters <= 0 || radiusMeters > 50_000) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "radiusMeters must be between 1 and 50000");
    }

    return incidents.findNearby(latitude, longitude, radiusMeters).stream()
        .map(this::toResponse)
        .toList();
  }

  @Transactional(readOnly = true)
  public List<IncidentResponse> duplicates(double latitude, double longitude, String category, double radiusMeters) {
    validateCoordinates(latitude, longitude);
    if (!Double.isFinite(radiusMeters) || radiusMeters <= 0 || radiusMeters > 5_000) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "radiusMeters must be between 1 and 5000");
    }
    return incidents.findOpenDuplicates(latitude, longitude, radiusMeters, normalizeNullable(category)).stream()
        .map(this::toResponse)
        .toList();
  }

  @Transactional(readOnly = true)
  public List<HeatmapPointResponse> heatmap(double gridSize) {
    if (!Double.isFinite(gridSize) || gridSize <= 0 || gridSize > 0.1d) {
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
    return create(request, reporterEmail, List.of(), null, null, null, null, null, null, null, null);
  }

  @Transactional
  public IncidentResponse create(
      CreateIncidentRequest request,
      String reporterEmail,
      List<MultipartFile> images,
      String aiCategory,
      Severity aiSeverity,
      BigDecimal aiConfidence) {
    return create(request, reporterEmail, images, aiCategory, aiSeverity, aiConfidence, null, null, null, null, null);
  }

  @Transactional
  public IncidentResponse create(
      CreateIncidentRequest request,
      String reporterEmail,
      List<MultipartFile> images,
      String aiCategory,
      Severity aiSeverity,
      BigDecimal aiConfidence,
      String aiDetectionsJson,
      Integer imageWidth,
      Integer imageHeight,
      String aiModelVersion,
      Integer aiLatencyMs) {
    User reporter = users.findByEmailIgnoreCase(reporterEmail)
        .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "User not found"));

    Incident incident = new Incident();
    incident.setTitle(request.title().trim());
    incident.setDescription(request.description().trim());
    incident.setCategory(request.category().trim().toLowerCase(Locale.ROOT));
    incident.setSeverity(request.severity());
    incident.setDistrict(request.district().trim());
    incident.setAddress(request.address().trim());
    incident.setLatitude(request.latitude());
    incident.setLongitude(request.longitude());
    incident.setReporter(reporter);
    incident.setSlaDueAt(calculateSlaDueAt(request.severity(), incident.getCreatedAt()));
    incidents.save(incident);

    saveImages(
        incident,
        images,
        "BEFORE_EVIDENCE",
        aiCategory,
        aiSeverity,
        aiConfidence,
        aiDetectionsJson,
        imageWidth,
        imageHeight,
        aiModelVersion,
        aiLatencyMs);
    recordStatusHistory(incident, null, IncidentStatus.REPORTED, "Incident reported by citizen", reporter);
    recordAudit(reporter, incident, "INCIDENT_CREATED", incident.getId(), "Created incident: " + incident.getTitle(), null);
    awardXp(reporter, incident, "REPORT_CREATED", GamificationService.XP_REPORT_CREATED, "Gửi báo cáo sự cố mới");
    notificationService.notifyIncidentCreationRecipients(incident, reporter);
    IncidentResponse response = toResponse(incident);
    realtimeService.publishIncidentChanged(response);
    return response;
  }

  @Transactional
  public IncidentResponse update(UUID id, UpdateIncidentRequest request, String actorEmail) {
    Incident incident = find(id);
    User actor = users.findByEmailIgnoreCase(actorEmail)
        .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "User not found"));

    boolean isAdmin = actor.getRole() == Role.ADMIN;
    boolean isReporter = incident.getReporter() != null
        && incident.getReporter().getEmail() != null
        && incident.getReporter().getEmail().equalsIgnoreCase(actorEmail);
    if (!isAdmin && !isReporter) {
      throw new ApiException(HttpStatus.FORBIDDEN, "Bạn không có quyền chỉnh sửa báo cáo này");
    }
    if (!isAdmin && incident.getStatus() != IncidentStatus.REPORTED) {
      throw new ApiException(HttpStatus.CONFLICT, "Chỉ có thể chỉnh sửa báo cáo khi đang ở trạng thái Chờ tiếp nhận");
    }

    incident.setTitle(request.title().trim());
    incident.setDescription(request.description().trim());
    incident.setCategory(request.category().trim().toLowerCase(Locale.ROOT));
    incident.setSeverity(request.severity());
    incident.setDistrict(request.district().trim());
    incident.setAddress(request.address().trim());
    incident.setLatitude(request.latitude());
    incident.setLongitude(request.longitude());
    incident.setSlaDueAt(calculateSlaDueAt(request.severity(), incident.getCreatedAt()));
    incident.setUpdatedAt(Instant.now());
    incidents.save(incident);

    recordAudit(actor, incident, "INCIDENT_UPDATED", incident.getId(), "Updated incident details", null);
    IncidentResponse response = toResponse(incident);
    realtimeService.publishIncidentChanged(response);
    return response;
  }

  @Transactional
  public void delete(UUID id, String actorEmail) {
    Incident incident = find(id);
    User actor = users.findByEmailIgnoreCase(actorEmail)
        .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "User not found"));

    boolean isAdmin = actor.getRole() == Role.ADMIN;
    boolean isReporter = incident.getReporter() != null
        && incident.getReporter().getEmail() != null
        && incident.getReporter().getEmail().equalsIgnoreCase(actorEmail);
    if (!isAdmin && !isReporter) {
      throw new ApiException(HttpStatus.FORBIDDEN, "Bạn không có quyền xóa báo cáo này");
    }
    if (!isAdmin && incident.getStatus() != IncidentStatus.REPORTED) {
      throw new ApiException(HttpStatus.CONFLICT, "Chỉ có thể xóa báo cáo khi đang ở trạng thái Chờ tiếp nhận");
    }

    String title = incident.getTitle();
    incidents.delete(incident);
    recordAudit(actor, null, "INCIDENT_DELETED", id, "Deleted incident: " + title, Map.of("incidentId", id.toString()));
    realtimeService.publishIncidentDeleted(id);
  }

  @Transactional
  public IncidentResponse updateStatus(UUID id, IncidentStatus status, String note, String actorEmail) {
    Incident incident = find(id);
    User actor = users.findByEmailIgnoreCase(actorEmail)
        .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "User not found"));
    validateStatusUpdatePermission(incident, status, actor);
    IncidentStatus oldStatus = incident.getStatus();
    incident.setStatus(status);
    incident.setUpdatedAt(Instant.now());
    if (status == IncidentStatus.RESOLVED) {
      incident.setResolvedAt(Instant.now());
      if (note != null && !note.isBlank()) {
        incident.setResolutionNote(note.trim());
      }
      if (oldStatus != IncidentStatus.RESOLVED) {
        awardXp(incident.getReporter(), incident, "REPORT_RESOLVED", GamificationService.XP_REPORT_RESOLVED,
            "Sự cố đã được xử lý hoàn tất");
      }
    } else {
      incident.setResolvedAt(null);
      if (status != IncidentStatus.IN_PROGRESS) {
        incident.setResolutionNote(null);
      }
      if (status == IncidentStatus.CONFIRMED && oldStatus == IncidentStatus.REPORTED) {
        awardXp(incident.getReporter(), incident, "REPORT_CONFIRMED", GamificationService.XP_REPORT_CONFIRMED,
            "Báo cáo được xác nhận");
      }
    }
    recordStatusHistory(incident, oldStatus, status, normalizeNote(note), actor);
    recordAudit(
        actor,
        incident,
        "INCIDENT_STATUS_UPDATED",
        incident.getId(),
        "Status changed from " + oldStatus + " to " + status,
        Map.of("oldStatus", oldStatus.name(), "newStatus", status.name()));
    String statusMessage = "Your report \"" + incident.getTitle() + "\" is now " + status.name().replace("_", " ").toLowerCase();
    notificationService.notifyIncidentChangeRecipients(
        incident,
        NotificationType.INCIDENT_STATUS_CHANGED,
        "Incident status updated",
        statusMessage,
        "Sự cố đang theo dõi đổi trạng thái",
        "Sự cố \"" + incident.getTitle() + "\" đã chuyển sang trạng thái " + status.name().replace("_", " ").toLowerCase(),
        actorEmail,
        null,
        null,
        null);
    IncidentResponse response = toResponse(incident);
    realtimeService.publishIncidentChanged(response);
    return response;
  }

  @Transactional
  public IncidentResponse uploadResolutionProof(
      UUID id,
      List<MultipartFile> images,
      String note,
      boolean markResolved,
      String actorEmail) {
    Incident incident = find(id);
    User actor = users.findByEmailIgnoreCase(actorEmail)
        .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "User not found"));
    validateResolutionHandlerPermission(incident, actor);

    List<MultipartFile> validImages = images == null ? List.of() : images.stream()
        .filter(img -> img != null && !img.isEmpty())
        .toList();
    if (validImages.isEmpty()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Cần tải lên ít nhất 1 ảnh minh chứng hoàn thành");
    }

    saveImages(incident, validImages, "AFTER_PROOF", null, null, null, null, null, null, null, null);
    if (normalizeNote(note) != null) {
      incident.setResolutionNote(normalizeNote(note));
    }
    incident.setUpdatedAt(Instant.now());

    if (markResolved && incident.getStatus() != IncidentStatus.RESOLVED) {
      IncidentStatus oldStatus = incident.getStatus();
      incident.setStatus(IncidentStatus.RESOLVED);
      incident.setResolvedAt(Instant.now());
      recordStatusHistory(
          incident,
          oldStatus,
          IncidentStatus.RESOLVED,
          normalizeNote(note) == null ? "Đã tải lên ảnh minh chứng xử lý" : normalizeNote(note),
          actor);
      awardXp(incident.getReporter(), incident, "REPORT_RESOLVED", GamificationService.XP_REPORT_RESOLVED,
          "Sự cố đã được xử lý kèm ảnh minh chứng");
      notificationService.notifyIncidentChangeRecipients(
          incident,
          NotificationType.INCIDENT_STATUS_CHANGED,
          "Incident status updated",
          "Your report \"" + incident.getTitle() + "\" is now resolved",
          "Sự cố đang theo dõi đã xử lý",
          "Sự cố \"" + incident.getTitle() + "\" đã được cập nhật ảnh minh chứng hoàn thành",
          actorEmail,
          null,
          null,
          null);
    }

    recordAudit(
        actor,
        incident,
        "RESOLUTION_PROOF_UPLOADED",
        incident.getId(),
        "Uploaded " + validImages.size() + " resolution proof image(s)",
        Map.of("markResolved", markResolved));
    IncidentResponse response = toResponse(incident);
    realtimeService.publishIncidentChanged(response);
    return response;
  }

  @Transactional
  public IncidentResponse verifyResolution(UUID id, boolean confirmed, String note, String actorEmail) {
    Incident incident = find(id);
    User actor = users.findByEmailIgnoreCase(actorEmail)
        .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "User not found"));

    boolean isAdmin = actor.getRole() == Role.ADMIN;
    boolean isReporter = incident.getReporter() != null
        && incident.getReporter().getEmail() != null
        && incident.getReporter().getEmail().equalsIgnoreCase(actorEmail);
    if (!isAdmin && !isReporter) {
      throw new ApiException(HttpStatus.FORBIDDEN, "Chỉ người báo cáo ban đầu hoặc quản trị viên mới có thể xác minh sửa chữa");
    }

    if (incident.getStatus() != IncidentStatus.RESOLVED) {
      throw new ApiException(HttpStatus.CONFLICT, "Chỉ có thể xác minh sự cố đang ở trạng thái Đã xử lý");
    }

    String cleanNote = normalizeNote(note);
    Instant now = Instant.now();
    if (confirmed) {
      if (Boolean.TRUE.equals(incident.getCitizenVerified())) {
        return toResponse(incident);
      }
      incident.setCitizenVerified(true);
      incident.setCitizenVerifiedAt(now);
      incident.setCitizenVerificationNote(cleanNote);
      incident.setUpdatedAt(now);
      incidents.save(incident);

      awardXp(actor, incident, "RESOLUTION_VERIFIED", GamificationService.XP_RESOLUTION_VERIFIED,
          "Xác minh kết quả sửa chữa");
      recordAudit(
          actor,
          incident,
          "RESOLUTION_VERIFIED",
          incident.getId(),
          "Citizen verified incident resolution",
          cleanNote == null ? null : Map.of("note", cleanNote));
      notificationService.notifyIncidentChangeRecipients(
          incident,
          NotificationType.INCIDENT_STATUS_CHANGED,
          "Người dân đã xác nhận hoàn thành",
          "Báo cáo \"" + incident.getTitle() + "\" đã được người dân xác nhận xử lý đạt yêu cầu.",
          "Sự cố đang theo dõi đã được xác minh",
          "Sự cố \"" + incident.getTitle() + "\" đã được người dân xác nhận hoàn thành.",
          actor.getEmail(),
          incident.getAssignedTo(),
          "Người dân đã xác nhận hoàn thành",
          "Báo cáo \"" + incident.getTitle() + "\" đã được người dân xác nhận xử lý đạt yêu cầu.");
    } else {
      if (incident.getReopenCount() >= 3) {
        throw new ApiException(
            HttpStatus.CONFLICT,
            "Sự cố đã được mở lại tối đa 3 lần; cần điều phối viên hoặc quản trị viên kiểm tra trực tiếp");
      }

      IncidentStatus oldStatus = incident.getStatus();
      IncidentStatus reopenedStatus = incident.getAssignedTo() != null
          ? IncidentStatus.IN_PROGRESS
          : IncidentStatus.CONFIRMED;
      incident.setReopenCount(incident.getReopenCount() + 1);
      incident.setCitizenVerified(false);
      incident.setCitizenVerifiedAt(now);
      incident.setCitizenVerificationNote(cleanNote);
      incident.setResolvedAt(null);
      incident.setStatus(reopenedStatus);
      incident.setUpdatedAt(now);
      incidents.save(incident);

      String historyNote = cleanNote == null
          ? "Người dân yêu cầu kiểm tra lại lần #" + incident.getReopenCount()
          : cleanNote;
      recordStatusHistory(incident, oldStatus, reopenedStatus, historyNote, actor);
      recordAudit(
          actor,
          incident,
          "INCIDENT_REOPENED",
          incident.getId(),
          "Incident reopened (#" + incident.getReopenCount() + ")",
          Map.of("reopenCount", incident.getReopenCount()));

      notificationService.notifyOperations(
          incident,
          NotificationType.INCIDENT_REOPENED,
          "Sự cố được mở lại sau xác minh",
          actor.getFullName() + " báo cáo sự cố \"" + incident.getTitle() + "\" chưa được xử lý triệt để.");
    }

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
    if (assignee.getRole() != Role.OFFICIAL && assignee.getRole() != Role.ADMIN) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Assigned user must be an official or admin");
    }

    incident.setAssignedTo(assignee);
    incident.setUpdatedAt(Instant.now());
    if (normalizeNote(note) != null) {
      incident.setResolutionNote(normalizeNote(note));
    }
    if (incident.getStatus() == IncidentStatus.CONFIRMED || incident.getStatus() == IncidentStatus.REPORTED) {
      IncidentStatus oldStatus = incident.getStatus();
      incident.setStatus(IncidentStatus.IN_PROGRESS);
      recordStatusHistory(
          incident,
          oldStatus,
          IncidentStatus.IN_PROGRESS,
          normalizeNote(note) == null ? "Incident assigned to " + assignee.getFullName() : normalizeNote(note),
          actor);
    }

    recordAudit(
        actor,
        incident,
        "INCIDENT_ASSIGNED",
        incident.getId(),
        "Assigned incident to " + assignee.getFullName(),
        Map.of("assignedToId", assignee.getId().toString(), "assignedToEmail", assignee.getEmail()));

    notificationService.notifyIncidentChangeRecipients(
        incident,
        NotificationType.INCIDENT_ASSIGNED,
        "Incident assigned",
        "Your report \"" + incident.getTitle() + "\" was assigned to " + assignee.getFullName(),
        "Sự cố đang theo dõi đã được phân công",
        "Sự cố \"" + incident.getTitle() + "\" đã được giao cho " + assignee.getFullName(),
        actorEmail,
        assignee,
        "Incident assigned to you",
        "You were assigned to handle: " + incident.getTitle());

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
    incident.setUpdatedAt(Instant.now());
    recordStatusHistory(incident, IncidentStatus.REPORTED, IncidentStatus.CONFIRMED, "Community vote threshold reached", actor);
    awardXp(incident.getReporter(), incident, "REPORT_CONFIRMED", GamificationService.XP_REPORT_CONFIRMED,
        "Báo cáo đạt ngưỡng xác nhận cộng đồng");
    notificationService.notifyIncidentChangeRecipients(
        incident,
        NotificationType.INCIDENT_CONFIRMED,
        "Incident confirmed",
        "Your report \"" + incident.getTitle() + "\" reached the community confirmation threshold.",
        "Sự cố đang theo dõi đã được xác nhận",
        "Sự cố \"" + incident.getTitle() + "\" đã đạt ngưỡng xác nhận cộng đồng.",
        actorEmail,
        null,
        null,
        null);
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

  @Transactional(readOnly = true)
  public CivicInsightsResponse civicInsights() {
    List<Object[]> summaryRows = incidents.fetchCivicInsightsSummary();
    long total = 0L;
    long open = 0L;
    long resolved = 0L;
    double avgResolutionHours = 0.0;
    long resolvedWithinSla = 0L;
    long recentVerifiedCount = 0L;

    if (summaryRows != null && !summaryRows.isEmpty() && summaryRows.getFirst() != null) {
      Object[] row = summaryRows.getFirst();
      total = toLong(row[0]);
      open = toLong(row[1]);
      resolved = toLong(row[2]);
      avgResolutionHours = Math.round(toDouble(row[3]) * 10.0) / 10.0;
      resolvedWithinSla = toLong(row[4]);
      recentVerifiedCount = toLong(row[5]);
    }

    double resolutionRate = total == 0 ? 0.0 : Math.round((resolved * 1000.0) / total) / 10.0;
    double slaCompliancePercent = resolved == 0
        ? 100.0
        : Math.round((resolvedWithinSla * 1000.0) / resolved) / 10.0;

    List<Object[]> hotspotRows = incidents.fetchTopOpenDistrictHotspots();
    List<CivicInsightsResponse.DistrictHotspot> hotspots = hotspotRows == null
        ? List.of()
        : hotspotRows.stream()
            .filter(row -> row != null && row.length >= 4)
            .map(row -> new CivicInsightsResponse.DistrictHotspot(
                row[0] == null ? "Khác" : String.valueOf(row[0]),
                toLong(row[1]),
                toLong(row[2]),
                row[3] == null ? "other" : String.valueOf(row[3])))
            .toList();

    return new CivicInsightsResponse(
        total,
        open,
        resolved,
        resolutionRate,
        avgResolutionHours,
        slaCompliancePercent,
        hotspots,
        recentVerifiedCount);
  }

  private long toLong(Object value) {
    return value instanceof Number number ? number.longValue() : 0L;
  }

  private double toDouble(Object value) {
    return value instanceof Number number ? number.doubleValue() : 0.0;
  }

  public void publishIncidentChanged(UUID id) {
    realtimeService.publishIncidentChanged(toResponse(find(id)));
  }

  private void validateCoordinates(double latitude, double longitude) {
    if (!Double.isFinite(latitude) || latitude < -90 || latitude > 90) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "latitude must be between -90 and 90");
    }
    if (!Double.isFinite(longitude) || longitude < -180 || longitude > 180) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "longitude must be between -180 and 180");
    }
  }

  public IncidentResponse toResponse(Incident incident) {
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
      List<MultipartFile> images,
      String imageRole,
      String aiCategory,
      Severity aiSeverity,
      BigDecimal aiConfidence,
      String aiDetectionsJson,
      Integer imageWidth,
      Integer imageHeight,
      String aiModelVersion,
      Integer aiLatencyMs) {
    if (images == null || images.isEmpty()) {
      return;
    }

    int startOrder = incidentImages.findByIncidentIdOrderByDisplayOrderAscCreatedAtAsc(incident.getId()).size();
    List<IncidentImage> records = new ArrayList<>();
    for (int index = 0; index < images.size(); index++) {
      MultipartFile image = images.get(index);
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
      record.setDisplayOrder(startOrder + index);
      record.setImageRole(imageRole);
      record.setImageWidth(imageWidth != null ? imageWidth : stored.width());
      record.setImageHeight(imageHeight != null ? imageHeight : stored.height());
      record.setAiCategory(normalizeNullable(aiCategory));
      record.setAiSeverity(aiSeverity == null ? null : aiSeverity.name());
      record.setAiConfidence(aiConfidence);
      record.setAiDetectionsJson(normalizeNullable(aiDetectionsJson));
      record.setAiModelVersion(normalizeNullable(aiModelVersion));
      record.setAiLatencyMs(aiLatencyMs);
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
    validateResolutionHandlerPermission(incident, actor);
  }

  private void validateResolutionHandlerPermission(Incident incident, User actor) {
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

  private Instant calculateSlaDueAt(Severity severity, Instant createdAt) {
    Instant base = createdAt == null ? Instant.now() : createdAt;
    if (severity == null) {
      return base.plus(Duration.ofHours(72));
    }
    return switch (severity) {
      case CRITICAL -> base.plus(Duration.ofHours(12));
      case HIGH -> base.plus(Duration.ofHours(24));
      case MEDIUM -> base.plus(Duration.ofHours(72));
      case LOW -> base.plus(Duration.ofHours(168));
    };
  }

  private void recordAudit(
      User actor,
      Incident incident,
      String action,
      UUID entityId,
      String summary,
      Map<String, Object> metadata) {
    if (auditLogService != null) {
      auditLogService.record(actor, incident, action, "INCIDENT", entityId, summary, metadata);
    }
  }

  private void awardXp(User user, Incident incident, String action, int points, String note) {
    if (gamificationService != null && user != null) {
      gamificationService.awardXp(user, incident, action, points, note);
    }
  }

  private boolean containsIgnoreCase(String value, String lowerQuery) {
    return value != null && value.toLowerCase(Locale.ROOT).contains(lowerQuery);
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
