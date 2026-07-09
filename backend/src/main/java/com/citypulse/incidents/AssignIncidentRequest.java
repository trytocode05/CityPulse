package com.citypulse.incidents;

import jakarta.validation.constraints.NotNull;
import java.util.UUID;

public record AssignIncidentRequest(
    @NotNull UUID assignedToUserId,
    String note) {
}
