package com.citypulse.geocoding;

import java.util.List;

public record RouteResponse(
    double distanceMeters,
    double durationSeconds,
    String mode,
    List<RoutePoint> geometry,
    List<RouteStep> steps) {
  public record RoutePoint(double latitude, double longitude) {}

  public record RouteStep(String instruction, double distanceMeters, double durationSeconds) {}
}
