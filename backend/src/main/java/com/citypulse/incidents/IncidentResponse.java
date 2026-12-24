package com.citypulse.incidents;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record IncidentResponse(
    UUID id,
    String title,
    String description,
    String category,
    Severity severity,
    IncidentStatus status,
    String district,
    String address,
    BigDecimal latitude,
    BigDecimal longitude,
    Instant createdAt,
    UUID reporterId,
    String reporterName,
    UUID assignedToId,
    String assignedToName,
    String resolutionNote,
    Instant resolvedAt,
    List<IncidentImageResponse> images,
    long votes,
    long comments,
    Instant slaDueAt,
    String slaStatus,
    int reopenCount,
    Boolean citizenVerified,
    Instant citizenVerifiedAt,
    String citizenVerificationNote,
    Instant updatedAt) {
  public IncidentResponse(
      UUID id,
      String title,
      String description,
      String category,
      Severity severity,
      IncidentStatus status,
      String district,
      String address,
      BigDecimal latitude,
      BigDecimal longitude,
      Instant createdAt,
      UUID reporterId,
      String reporterName,
      UUID assignedToId,
      String assignedToName,
      String resolutionNote,
      Instant resolvedAt,
      List<IncidentImageResponse> images,
      long votes,
      long comments) {
    this(
        id,
        title,
        description,
        category,
        severity,
        status,
        district,
        address,
        latitude,
        longitude,
        createdAt,
        reporterId,
        reporterName,
        assignedToId,
        assignedToName,
        resolutionNote,
        resolvedAt,
        images,
        votes,
        comments,
        null,
        "ON_TRACK",
        0,
        null,
        null,
        null,
        null);
  }

  public static IncidentResponse from(
      Incident incident,
      List<IncidentImageResponse> images,
      long votes,
      long comments) {
    return new IncidentResponse(
        incident.getId(),
        incident.getTitle(),
        incident.getDescription(),
        incident.getCategory(),
        incident.getSeverity(),
        incident.getStatus(),
        incident.getDistrict(),
        incident.getAddress(),
        incident.getLatitude(),
        incident.getLongitude(),
        incident.getCreatedAt(),
        incident.getReporter().getId(),
        incident.getReporter().getFullName(),
        incident.getAssignedTo() == null ? null : incident.getAssignedTo().getId(),
        incident.getAssignedTo() == null ? null : incident.getAssignedTo().getFullName(),
        incident.getResolutionNote(),
        incident.getResolvedAt(),
        images,
        votes,
        comments,
        incident.getSlaDueAt(),
        computeSlaStatus(incident),
        incident.getReopenCount(),
        incident.getCitizenVerified(),
        incident.getCitizenVerifiedAt(),
        incident.getCitizenVerificationNote(),
        incident.getUpdatedAt());
  }

  public static String computeSlaStatus(Incident incident) {
    IncidentStatus status = incident.getStatus();
    Instant dueAt = incident.getSlaDueAt();
    if (status == IncidentStatus.RESOLVED) {
      if (dueAt != null && incident.getResolvedAt() != null && incident.getResolvedAt().isAfter(dueAt)) {
        return "BREACHED";
      }
      return "MET";
    }
    if (status == IncidentStatus.REJECTED) {
      return "MET";
    }
    if (dueAt == null) {
      return "ON_TRACK";
    }
    Instant now = Instant.now();
    if (now.isAfter(dueAt)) {
      return "BREACHED";
    }
    if (now.plusSeconds(6L * 3600L).isAfter(dueAt)) {
      return "AT_RISK";
    }
    return "ON_TRACK";
  }
}
