package com.citypulse.users;

import java.time.Instant;
import java.util.UUID;

public record UserSummaryResponse(
    UUID id,
    String fullName,
    String email,
    Role role,
    Instant createdAt,
    String phone,
    boolean active,
    int civicXp,
    String avatarUrl) {
  public UserSummaryResponse(UUID id, String fullName, String email, Role role, Instant createdAt) {
    this(id, fullName, email, role, createdAt, null, true, 0, null);
  }

  public static UserSummaryResponse from(User user) {
    return new UserSummaryResponse(
        user.getId(),
        user.getFullName(),
        user.getEmail(),
        user.getRole(),
        user.getCreatedAt(),
        user.getPhone(),
        user.isActive(),
        user.getCivicXp(),
        user.getAvatarUrl());
  }
}
