package com.citypulse.auth;

import com.citypulse.users.Role;
import java.util.UUID;

public record AuthResponse(String token, UUID userId, String fullName, String email, Role role) {
}
