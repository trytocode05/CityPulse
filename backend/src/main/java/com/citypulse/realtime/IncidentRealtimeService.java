package com.citypulse.realtime;

import com.citypulse.incidents.IncidentResponse;
import java.io.IOException;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@Service
public class IncidentRealtimeService {
  private static final long TIMEOUT_MILLIS = 30L * 60L * 1000L;
  private final List<SseEmitter> emitters = new CopyOnWriteArrayList<>();

  public SseEmitter subscribe() throws IOException {
    SseEmitter emitter = new SseEmitter(TIMEOUT_MILLIS);
    emitters.add(emitter);
    emitter.onCompletion(() -> emitters.remove(emitter));
    emitter.onTimeout(() -> emitters.remove(emitter));
    emitter.onError(error -> emitters.remove(emitter));

    emitter.send(SseEmitter.event()
        .name("connected")
        .data(new RealtimeConnectedEvent(Instant.now().toString())));
    return emitter;
  }

  public void publishIncidentChanged(IncidentResponse incident) {
    sendToAll("incident.changed", incident);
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
