package com.citypulse.dashboard;

import java.time.LocalDate;

public record DailyTrendResponse(LocalDate day, long total) {
}
