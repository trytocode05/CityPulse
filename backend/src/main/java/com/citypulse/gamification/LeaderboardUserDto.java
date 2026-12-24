package com.citypulse.gamification;

import java.util.UUID;

public record LeaderboardUserDto(
    UUID userId,
    String fullName,
    int civicXp,
    int rank,
    String topBadge) {
}
