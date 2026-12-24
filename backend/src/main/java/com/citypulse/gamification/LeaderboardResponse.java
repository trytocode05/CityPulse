package com.citypulse.gamification;

import java.util.List;

public record LeaderboardResponse(
    List<LeaderboardUserDto> topCitizens,
    List<DistrictActivityDto> topDistricts) {
}
