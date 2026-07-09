package com.citypulse.ai;

public record AiDetection(
    String label,
    String category,
    String severity,
    double confidence,
    BoundingBox box) {
}
