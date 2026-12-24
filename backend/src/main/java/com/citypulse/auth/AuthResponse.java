package com.citypulse.auth;

import com.citypulse.users.Role;
import java.util.UUID;

public record AuthResponse(
    String token,
    UUID userId,
    String fullName,
    String email,
    Role role,
    String phone,
    String avatarUrl,
    int civicXp) {
  public AuthResponse(String token, UUID userId, String fullName, String email, Role role) {
    this(token, userId, fullName, email, role, null, null, 0);
  }
}
