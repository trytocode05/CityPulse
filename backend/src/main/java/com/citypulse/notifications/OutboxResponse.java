package com.citypulse.notifications;

import java.time.Instant;
import java.util.Locale;
import java.util.UUID;
import java.util.regex.Pattern;

public record OutboxResponse(
    UUID id,
    UUID userId,
    String channel,
    String recipient,
    String subject,
    String body,
    String status,
    String errorMessage,
    Instant createdAt) {
  private static final Pattern TOKEN_PARAM_PATTERN = Pattern.compile(
      "(?i)(token|resetToken|secret|code|otp)\\s*[:=]\\s*[A-Za-z0-9._\\-]{8,}");
  private static final Pattern LONG_SECRET_PATTERN = Pattern.compile("\\b[A-Za-z0-9_\\-]{20,}\\b");

  public static OutboxResponse from(NotificationOutbox entry) {
    return new OutboxResponse(
        entry.getId(),
        entry.getUser() == null ? null : entry.getUser().getId(),
        entry.getChannel(),
        entry.getRecipient(),
        redact(entry.getSubject(), entry.getSubject()),
        redact(entry.getSubject(), entry.getBody()),
        entry.getStatus(),
        entry.getErrorMessage(),
        entry.getCreatedAt());
  }

  static String redact(String subject, String text) {
    if (text == null) {
      return null;
    }
    String scrubbed = TOKEN_PARAM_PATTERN.matcher(text).replaceAll("$1=[REDACTED]");
    String lowerSubject = subject == null ? "" : subject.toLowerCase(Locale.ROOT);
    String lowerText = scrubbed.toLowerCase(Locale.ROOT);
    if (lowerSubject.contains("reset")
        || lowerSubject.contains("mật khẩu")
        || lowerSubject.contains("password")
        || lowerText.contains("reset")
        || lowerText.contains("mật khẩu")
        || lowerText.contains("password")) {
      scrubbed = LONG_SECRET_PATTERN.matcher(scrubbed).replaceAll("[REDACTED]");
    }
    return scrubbed;
  }
}
