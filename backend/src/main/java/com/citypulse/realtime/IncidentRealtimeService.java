package com.citypulse.realtime;

import com.citypulse.incidents.IncidentResponse;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@Service
public class IncidentRealtimeService {
  private static final long TIMEOUT_MILLIS = 30L * 60L * 1000L;
  private static final long HEARTBEAT_SECONDS = 25L;

  private final List<SseEmitter> emitters = new CopyOnWriteArrayList<>();
  private final Map<UUID, CopyOnWriteArrayList<SseEmitter>> userEmitters = new ConcurrentHashMap<>();
  private final ScheduledExecutorService heartbeatScheduler = Executors.newSingleThreadScheduledExecutor(runnable -> {
    Thread thread = new Thread(runnable, "citypulse-sse-heartbeat");
    thread.setDaemon(true);
    return thread;
  });

  public IncidentRealtimeService() {
    heartbeatScheduler.scheduleAtFixedRate(
        this::sendHeartbeat,
        HEARTBEAT_SECONDS,
        HEARTBEAT_SECONDS,
        TimeUnit.SECONDS);
  }

  @PreDestroy
  void shutdown() {
    heartbeatScheduler.shutdownNow();
  }

  public SseEmitter subscribe() throws IOException {
    return registerEmitter(null);
  }

  public SseEmitter subscribe(UUID userId) throws IOException {
    return registerEmitter(userId);
  }

  private SseEmitter registerEmitter(UUID userId) throws IOException {
    SseEmitter emitter = new SseEmitter(TIMEOUT_MILLIS);
    emitters.add(emitter);
    if (userId != null) {
      userEmitters.computeIfAbsent(userId, ignored -> new CopyOnWriteArrayList<>()).add(emitter);
    }

    Runnable cleanup = () -> removeEmitter(userId, emitter);
    emitter.onCompletion(cleanup);
    emitter.onTimeout(cleanup);
    emitter.onError(error -> cleanup.run());

    emitter.send(SseEmitter.event()
        .name("connected")
        .data(new RealtimeConnectedEvent(Instant.now().toString())));
    return emitter;
  }

  private void removeEmitter(UUID userId, SseEmitter emitter) {
    emitters.remove(emitter);
    if (userId != null) {
      userEmitters.computeIfPresent(userId, (ignored, list) -> {
        list.remove(emitter);
        return list.isEmpty() ? null : list;
      });
    }
  }

  public void publishIncidentChanged(IncidentResponse incident) {
    sendToAll("incident.changed", incident);
  }

  public void publishIncidentDeleted(UUID incidentId) {
    sendToAll("incident.deleted", Map.of("id", incidentId, "deletedAt", Instant.now().toString()));
  }

  public void publishCommentCreated(UUID incidentId, Object comment) {
    sendToAll("comment.created", Map.of("incidentId", incidentId, "comment", comment));
  }

  public void publishVoteUpdated(UUID incidentId, long votes, String status) {
    sendToAll("vote.updated", Map.of("incidentId", incidentId, "votes", votes, "status", status));
  }

  public void publishSlaAlert(IncidentResponse incident) {
    sendToAll("sla.alert", incident);
  }

  public void publishNotificationCreated(UUID userId, Object notification) {
    if (userId == null) {
      return;
    }
    CopyOnWriteArrayList<SseEmitter> targets = userEmitters.get(userId);
    if (targets == null || targets.isEmpty()) {
      return;
    }
    Object payload = Map.of("userId", userId, "notification", notification);
    for (SseEmitter emitter : targets) {
      try {
        emitter.send(SseEmitter.event().name("notification.created").data(payload));
      } catch (IOException | IllegalStateException error) {
        removeEmitter(userId, emitter);
      }
    }
  }

  private void sendHeartbeat() {
    if (emitters.isEmpty()) {
      return;
    }
    sendToAll("ping", Map.of("ts", Instant.now().toString()));
  }

  private void sendToAll(String eventName, Object payload) {
    for (SseEmitter emitter : emitters) {
      try {
        emitter.send(SseEmitter.event().name(eventName).data(payload));
      } catch (IOException | IllegalStateException error) {
        emitters.remove(emitter);
      }
    }
  }

  private record RealtimeConnectedEvent(String connectedAt) {
  }
}
