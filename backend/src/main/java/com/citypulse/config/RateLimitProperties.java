package com.citypulse.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.ConstructorBinding;

@ConfigurationProperties(prefix = "app.rate-limit")
public record RateLimitProperties(
    boolean enabled,
    int requestsPerWindow,
    long windowSeconds,
    boolean trustForwardedHeaders) {

  @ConstructorBinding
  public RateLimitProperties {
  }

  public RateLimitProperties(boolean enabled, int requestsPerWindow, long windowSeconds) {
    this(enabled, requestsPerWindow, windowSeconds, false);
  }
}
