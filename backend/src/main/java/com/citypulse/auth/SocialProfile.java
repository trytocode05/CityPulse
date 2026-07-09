package com.citypulse.auth;

import com.citypulse.users.AuthProvider;

public record SocialProfile(
    AuthProvider provider,
    String subject,
    String email,
    String fullName,
    String avatarUrl,
    boolean emailVerified) {
}
