package com.citypulse.notifications;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.push.expo")
public record ExpoPushProperties(
    boolean enabled,
    String apiUrl) {
}
