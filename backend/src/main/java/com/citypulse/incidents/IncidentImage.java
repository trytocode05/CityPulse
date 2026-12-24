package com.citypulse.incidents;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "incident_images")
public class IncidentImage {
  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private UUID id;

  @ManyToOne(fetch = FetchType.LAZY)
  @JoinColumn(name = "incident_id", nullable = false)
  private Incident incident;

  @Column(nullable = false, length = 1000)
  private String imageUrl;

  private String originalFilename;

  private String contentType;

  @Column(nullable = false)
  private long sizeBytes;

  private String aiCategory;

  private String aiSeverity;

  @Column(precision = 5, scale = 4)
  private BigDecimal aiConfidence;

  @Column(nullable = false)
  private int displayOrder;

  @Column(name = "image_role", nullable = false, length = 32)
  private String imageRole = "BEFORE_EVIDENCE";

  @Column(name = "image_width")
  private Integer imageWidth;

  @Column(name = "image_height")
  private Integer imageHeight;

  @Column(name = "ai_detections_json", columnDefinition = "text")
  private String aiDetectionsJson;

  @Column(name = "ai_model_version", length = 64)
  private String aiModelVersion;

  @Column(name = "ai_latency_ms")
  private Integer aiLatencyMs;

  @Column(nullable = false)
  private Instant createdAt = Instant.now();

  public UUID getId() {
    return id;
  }

  public Incident getIncident() {
    return incident;
  }

  public void setIncident(Incident incident) {
    this.incident = incident;
  }

  public String getImageUrl() {
    return imageUrl;
  }

  public void setImageUrl(String imageUrl) {
    this.imageUrl = imageUrl;
  }

  public String getOriginalFilename() {
    return originalFilename;
  }

  public void setOriginalFilename(String originalFilename) {
    this.originalFilename = originalFilename;
  }

  public String getContentType() {
    return contentType;
  }

  public void setContentType(String contentType) {
    this.contentType = contentType;
  }

  public long getSizeBytes() {
    return sizeBytes;
  }

  public void setSizeBytes(long sizeBytes) {
    this.sizeBytes = sizeBytes;
  }

  public String getAiCategory() {
    return aiCategory;
  }

  public void setAiCategory(String aiCategory) {
    this.aiCategory = aiCategory;
  }

  public String getAiSeverity() {
    return aiSeverity;
  }

  public void setAiSeverity(String aiSeverity) {
    this.aiSeverity = aiSeverity;
  }

  public BigDecimal getAiConfidence() {
    return aiConfidence;
  }

  public void setAiConfidence(BigDecimal aiConfidence) {
    this.aiConfidence = aiConfidence;
  }

  public int getDisplayOrder() {
    return displayOrder;
  }

  public void setDisplayOrder(int displayOrder) {
    this.displayOrder = displayOrder;
  }

  public String getImageRole() {
    return imageRole;
  }

  public void setImageRole(String imageRole) {
    this.imageRole = imageRole;
  }

  public Integer getImageWidth() {
    return imageWidth;
  }

  public void setImageWidth(Integer imageWidth) {
    this.imageWidth = imageWidth;
  }

  public Integer getImageHeight() {
    return imageHeight;
  }

  public void setImageHeight(Integer imageHeight) {
    this.imageHeight = imageHeight;
  }

  public String getAiDetectionsJson() {
    return aiDetectionsJson;
  }

  public void setAiDetectionsJson(String aiDetectionsJson) {
    this.aiDetectionsJson = aiDetectionsJson;
  }

  public String getAiModelVersion() {
    return aiModelVersion;
  }

  public void setAiModelVersion(String aiModelVersion) {
    this.aiModelVersion = aiModelVersion;
  }

  public Integer getAiLatencyMs() {
    return aiLatencyMs;
  }

  public void setAiLatencyMs(Integer aiLatencyMs) {
    this.aiLatencyMs = aiLatencyMs;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }
}
