package com.citypulse.incidents;

import java.time.Instant;
import java.util.UUID;

public record StatusHistoryResponse(
    UUID id,
    IncidentStatus oldStatus,
    IncidentStatus newStatus,
    String note,
    Instant createdAt,
    UUID changedById,
    String changedByName) {
  static StatusHistoryResponse from(StatusHistory entry) {
    return new StatusHistoryResponse(
        entry.getId(),
        entry.getOldStatus(),
        entry.getNewStatus(),
        entry.getNote(),
        entry.getCreatedAt(),
        entry.getChangedBy() == null ? null : entry.getChangedBy().getId(),
        entry.getChangedBy() == null ? null : entry.getChangedBy().getFullName());
  }
}
