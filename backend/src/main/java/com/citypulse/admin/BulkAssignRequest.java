package com.citypulse.admin;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import java.util.UUID;

public record BulkAssignRequest(
    @NotEmpty List<UUID> incidentIds,
    @NotNull UUID assignedToUserId,
    String note) {
}
