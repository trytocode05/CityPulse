package com.citypulse.gamification;

import java.util.List;
import java.util.UUID;

public record GamificationProfileResponse(
    UUID userId,
    String fullName,
    int civicXp,
    int rank,
    List<BadgeDto> badges,
    long reportsCount,
    long votesCount,
    long verificationsCount) {
}
