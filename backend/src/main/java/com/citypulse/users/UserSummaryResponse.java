package com.citypulse.users;

import java.time.Instant;
import java.util.UUID;

public record UserSummaryResponse(
    UUID id,
    String fullName,
    String email,
    Role role,
    Instant createdAt) {
  public static UserSummaryResponse from(User user) {
    return new UserSummaryResponse(
        user.getId(),
        user.getFullName(),
        user.getEmail(),
        user.getRole(),
        user.getCreatedAt());
  }
}
