package com.citypulse.watchlist;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record WatchedAreaResponse(
    UUID id,
    String label,
    String district,
    BigDecimal latitude,
    BigDecimal longitude,
    int radiusMeters,
    long matchingOpenCount,
    Instant createdAt) {
}
