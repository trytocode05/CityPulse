package com.citypulse.admin;

import java.util.UUID;

public record PriorityAreaResponse(
    String district,
    double score,
    long totalIncidents,
    long openIncidents,
    long criticalCount,
    long highCount,
    long breachedSlaCount,
    long totalVotes,
    long oldestOpenDays,
    String priorityLevel,
    String reason,
    UUID topIncidentId,
    String topIncidentTitle) {
}
