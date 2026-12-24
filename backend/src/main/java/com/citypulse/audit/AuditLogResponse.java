package com.citypulse.audit;

import java.time.Instant;
import java.util.UUID;

public record AuditLogResponse(
    UUID id,
    UUID incidentId,
    String incidentTitle,
    UUID actorId,
    String actorName,
    String actorEmail,
    String action,
    String entityType,
    UUID entityId,
    String summary,
    String metadataJson,
    Instant createdAt) {
  public static AuditLogResponse from(AuditLog entry) {
    return new AuditLogResponse(
        entry.getId(),
        entry.getIncident() == null ? null : entry.getIncident().getId(),
        entry.getIncident() == null ? null : entry.getIncident().getTitle(),
        entry.getActor() == null ? null : entry.getActor().getId(),
        entry.getActor() == null ? null : entry.getActor().getFullName(),
        entry.getActor() == null ? null : entry.getActor().getEmail(),
        entry.getAction(),
        entry.getEntityType(),
        entry.getEntityId(),
        entry.getSummary(),
        entry.getMetadataJson(),
        entry.getCreatedAt());
  }
}
