package com.citypulse.auth;

import jakarta.validation.constraints.NotBlank;

public record SocialLoginRequest(
    @NotBlank String provider,
    @NotBlank String accessToken) {
}
