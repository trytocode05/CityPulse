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
    long comments) {
  static IncidentResponse from(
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
        comments);
  }
}
