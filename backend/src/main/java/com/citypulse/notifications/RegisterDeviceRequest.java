package com.citypulse.notifications;

import jakarta.validation.constraints.NotBlank;

public record RegisterDeviceRequest(
    @NotBlank String platform,
    @NotBlank String pushToken) {
}
