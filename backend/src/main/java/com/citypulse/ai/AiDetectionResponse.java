package com.citypulse.ai;

import java.util.List;

public record AiDetectionResponse(
    String category,
    String severity,
    double confidence,
    String summary,
    List<AiDetection> detections) {
}
