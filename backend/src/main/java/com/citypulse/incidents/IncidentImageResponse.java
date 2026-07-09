package com.citypulse.incidents;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record IncidentImageResponse(
    UUID id,
    String imageUrl,
    String originalFilename,
    String contentType,
    long sizeBytes,
    String aiCategory,
    String aiSeverity,
    BigDecimal aiConfidence,
    int displayOrder,
    Instant createdAt) {
  static IncidentImageResponse from(IncidentImage image) {
    return new IncidentImageResponse(
        image.getId(),
        image.getImageUrl(),
        image.getOriginalFilename(),
        image.getContentType(),
        image.getSizeBytes(),
        image.getAiCategory(),
        image.getAiSeverity(),
        image.getAiConfidence(),
        image.getDisplayOrder(),
        image.getCreatedAt());
  }
}
