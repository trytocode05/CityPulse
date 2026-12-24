package com.citypulse.incidents;

import jakarta.validation.constraints.NotNull;

public record VerifyResolutionRequest(
    @NotNull Boolean confirmed,
    String note) {
}
