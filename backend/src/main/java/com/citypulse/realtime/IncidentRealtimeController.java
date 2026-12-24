package com.citypulse.realtime;

import com.citypulse.config.AppUserPrincipal;
import java.io.IOException;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/api")
public class IncidentRealtimeController {
  private final IncidentRealtimeService realtimeService;

  public IncidentRealtimeController(IncidentRealtimeService realtimeService) {
    this.realtimeService = realtimeService;
  }

  @GetMapping(path = "/realtime/incidents", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
  SseEmitter incidents(Authentication authentication) throws IOException {
    return subscribeFor(authentication);
  }

  @GetMapping(path = "/events/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
  SseEmitter eventsStream(Authentication authentication) throws IOException {
    return subscribeFor(authentication);
  }

  private SseEmitter subscribeFor(Authentication authentication) throws IOException {
    if (authentication != null
        && authentication.isAuthenticated()
        && authentication.getPrincipal() instanceof AppUserPrincipal appPrincipal) {
      return realtimeService.subscribe(appPrincipal.getUser().getId());
    }
    return realtimeService.subscribe();
  }
}
