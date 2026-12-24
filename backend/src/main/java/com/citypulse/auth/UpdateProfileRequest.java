package com.citypulse.auth;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record UpdateProfileRequest(
    @NotBlank @Size(max = 255) String fullName,
    @Size(max = 32) String phone,
    @Size(max = 1000) String avatarUrl) {
}
