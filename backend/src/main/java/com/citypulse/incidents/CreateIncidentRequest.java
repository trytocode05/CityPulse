package com.citypulse.incidents;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;

public record CreateIncidentRequest(
    @NotBlank String title,
    @NotBlank String description,
    @NotBlank String category,
    @NotNull Severity severity,
    @NotBlank String district,
    @NotBlank String address,
    @NotNull @DecimalMin("-90") @DecimalMax("90") BigDecimal latitude,
    @NotNull @DecimalMin("-180") @DecimalMax("180") BigDecimal longitude) {
}
