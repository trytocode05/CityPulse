package com.citypulse.gamification;

public record BadgeDto(
    String code,
    String name,
    String description,
    boolean earned) {
}
