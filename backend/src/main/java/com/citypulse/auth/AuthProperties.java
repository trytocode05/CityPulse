package com.citypulse.auth;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.auth")
public record AuthProperties(
    boolean exposeDevResetToken,
    long resetTokenTtlMinutes) {
}
