package com.citypulse.realtime;

import java.io.IOException;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/api/realtime")
public class IncidentRealtimeController {
  private final IncidentRealtimeService realtimeService;

  public IncidentRealtimeController(IncidentRealtimeService realtimeService) {
    this.realtimeService = realtimeService;
  }

  @GetMapping(path = "/incidents", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
  SseEmitter incidents() throws IOException {
    return realtimeService.subscribe();
  }
}
