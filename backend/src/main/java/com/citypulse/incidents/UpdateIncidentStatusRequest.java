package com.citypulse.incidents;

import jakarta.validation.constraints.NotNull;

public record UpdateIncidentStatusRequest(
    @NotNull IncidentStatus status,
    String note) {
}
