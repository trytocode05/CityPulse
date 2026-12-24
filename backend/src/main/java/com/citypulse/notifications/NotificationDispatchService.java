package com.citypulse.notifications;

import com.citypulse.users.User;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.data.domain.PageRequest;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

@Service
public class NotificationDispatchService {
  private static final Logger log = LoggerFactory.getLogger(NotificationDispatchService.class);

  private final NotificationOutboxRepository outboxRepository;
  private final NotificationDeviceRepository deviceRepository;
  private final MailProperties mailProperties;
  private final ExpoPushProperties expoPushProperties;
  private final ObjectProvider<JavaMailSender> mailSenderProvider;
  private final ObjectMapper objectMapper;
  private final HttpClient httpClient = HttpClient.newBuilder()
      .connectTimeout(Duration.ofSeconds(8))
      .build();

  public NotificationDispatchService(
      NotificationOutboxRepository outboxRepository,
      NotificationDeviceRepository deviceRepository,
      MailProperties mailProperties,
      ExpoPushProperties expoPushProperties,
      ObjectProvider<JavaMailSender> mailSenderProvider,
      ObjectMapper objectMapper) {
    this.outboxRepository = outboxRepository;
    this.deviceRepository = deviceRepository;
    this.mailProperties = mailProperties;
    this.expoPushProperties = expoPushProperties;
    this.mailSenderProvider = mailSenderProvider;
    this.objectMapper = objectMapper;
  }

  @Transactional
  public void sendEmail(User user, String recipientEmail, String subject, String body) {
    if (!StringUtils.hasText(recipientEmail)) {
      return;
    }

    NotificationOutbox entry = new NotificationOutbox();
    entry.setUser(user);
    entry.setChannel("EMAIL");
    entry.setRecipient(recipientEmail.trim());
    entry.setSubject(truncate(subject, 255));
    entry.setBody(truncate(body, 2000));

    JavaMailSender mailSender = mailSenderProvider == null ? null : mailSenderProvider.getIfAvailable();
    if (mailProperties != null && mailProperties.enabled() && mailSender != null) {
      try {
        SimpleMailMessage message = new SimpleMailMessage();
        if (StringUtils.hasText(mailProperties.from())) {
          message.setFrom(mailProperties.from());
        }
        message.setTo(recipientEmail.trim());
        message.setSubject(subject);
        message.setText(body);
        mailSender.send(message);
        entry.setStatus("SENT");
      } catch (Exception ex) {
        log.warn("Failed to send SMTP email to {}: {}", recipientEmail, ex.getMessage());
        entry.setStatus("FAILED");
        entry.setErrorMessage(truncate(ex.getMessage(), 1000));
      }
    } else {
      entry.setStatus("SIMULATED");
      log.info("[DEV EMAIL OUTBOX] to={} subject={}", recipientEmail, subject);
    }

    outboxRepository.save(entry);
  }

  @Transactional
  public void sendPush(User user, String title, String message) {
    if (user == null || user.getId() == null) {
      return;
    }
    List<NotificationDevice> devices = deviceRepository.findByUserId(user.getId());
    if (devices.isEmpty()) {
      return;
    }

    for (NotificationDevice device : devices) {
      NotificationOutbox entry = new NotificationOutbox();
      entry.setUser(user);
      entry.setChannel("PUSH");
      entry.setRecipient(device.getPlatform() + ":" + truncate(device.getPushToken(), 200));
      entry.setSubject(truncate(title, 255));
      entry.setBody(truncate(message, 2000));

      if (expoPushProperties != null
          && expoPushProperties.enabled()
          && "EXPO".equalsIgnoreCase(device.getPlatform())
          && StringUtils.hasText(expoPushProperties.apiUrl())) {
        try {
          String payload = objectMapper.writeValueAsString(Map.of(
              "to", device.getPushToken(),
              "sound", "default",
              "title", title,
              "body", message));
          HttpRequest request = HttpRequest.newBuilder()
              .uri(URI.create(expoPushProperties.apiUrl()))
              .timeout(Duration.ofSeconds(10))
              .header("Content-Type", "application/json")
              .POST(HttpRequest.BodyPublishers.ofString(payload))
              .build();
          HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
          if (response.statusCode() >= 200 && response.statusCode() < 300) {
            entry.setStatus("SENT");
          } else {
            entry.setStatus("FAILED");
            entry.setErrorMessage(truncate("Expo push HTTP " + response.statusCode(), 1000));
          }
        } catch (InterruptedException ex) {
          Thread.currentThread().interrupt();
          entry.setStatus("FAILED");
          entry.setErrorMessage("Expo push interrupted");
        } catch (Exception ex) {
          entry.setStatus("FAILED");
          entry.setErrorMessage(truncate(ex.getMessage(), 1000));
        }
      } else {
        entry.setStatus("SIMULATED");
        log.info("[DEV PUSH OUTBOX] platform={} user={} title={}", device.getPlatform(), user.getEmail(), title);
      }

      outboxRepository.save(entry);
    }
  }

  @Transactional(readOnly = true)
  public List<OutboxResponse> listOutbox(int limit) {
    int safeLimit = Math.max(1, Math.min(limit, 100));
    return outboxRepository.findByOrderByCreatedAtDesc(PageRequest.of(0, safeLimit)).stream()
        .map(OutboxResponse::from)
        .toList();
  }

  private String truncate(String value, int maxLength) {
    if (value == null) {
      return "";
    }
    return value.length() <= maxLength ? value : value.substring(0, maxLength);
  }
}
