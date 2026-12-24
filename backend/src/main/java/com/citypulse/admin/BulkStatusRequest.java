package com.citypulse.admin;

import com.citypulse.incidents.IncidentStatus;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import java.util.UUID;

public record BulkStatusRequest(
    @NotEmpty List<UUID> incidentIds,
    @NotNull IncidentStatus status,
    String note) {
}
