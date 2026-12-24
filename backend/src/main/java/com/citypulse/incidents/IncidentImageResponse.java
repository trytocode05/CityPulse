package com.citypulse.incidents;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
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
    Instant createdAt,
    String imageRole,
    Integer imageWidth,
    Integer imageHeight,
    String aiDetectionsJson,
    String aiModelVersion,
    Integer aiLatencyMs) {
  public IncidentImageResponse(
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
    this(
        id,
        imageUrl,
        originalFilename,
        contentType,
        sizeBytes,
        aiCategory,
        aiSeverity,
        aiConfidence,
        displayOrder,
        createdAt,
        "BEFORE_EVIDENCE",
        null,
        null,
        null,
        null,
        null);
  }

  public static IncidentImageResponse from(IncidentImage image) {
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
        image.getCreatedAt(),
        image.getImageRole() == null ? "BEFORE_EVIDENCE" : image.getImageRole(),
        image.getImageWidth(),
        image.getImageHeight(),
        image.getAiDetectionsJson(),
        image.getAiModelVersion(),
        image.getAiLatencyMs());
  }
}
