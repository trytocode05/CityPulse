package com.citypulse.watchlist;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;

public record CreateWatchedAreaRequest(
    @NotBlank @Size(max = 120) String label,
    @NotBlank @Size(max = 120) String district,
    BigDecimal latitude,
    BigDecimal longitude,
    Integer radiusMeters) {
}
