package com.citypulse.ai;

import java.util.List;

public record AiDetectionResponse(
    String category,
    String severity,
    double confidence,
    String summary,
    List<AiDetection> detections,
    Integer imageWidth,
    Integer imageHeight,
    String modelVersion,
    Integer inferenceMs,
    Boolean mockMode) {
  public AiDetectionResponse(
      String category,
      String severity,
      double confidence,
      String summary,
      List<AiDetection> detections) {
    this(category, severity, confidence, summary, detections, null, null, null, null, null);
  }
}
