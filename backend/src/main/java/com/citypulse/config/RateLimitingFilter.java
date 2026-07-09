package com.citypulse.config;

import com.citypulse.common.ErrorResponse;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
public class RateLimitingFilter extends OncePerRequestFilter {
  private final RateLimitProperties properties;
  private final ObjectMapper objectMapper;
  private final Map<String, RequestWindow> windows = new ConcurrentHashMap<>();

  public RateLimitingFilter(RateLimitProperties properties, ObjectMapper objectMapper) {
    this.properties = properties;
    this.objectMapper = objectMapper;
  }

  @Override
  protected boolean shouldNotFilter(HttpServletRequest request) {
    return !properties.enabled()
        || HttpMethod.GET.matches(request.getMethod())
        || request.getRequestURI().startsWith("/actuator");
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request,
      HttpServletResponse response,
      FilterChain filterChain) throws ServletException, IOException {
    String key = clientKey(request);
    RequestWindow window = windows.compute(key, (ignored, current) -> refreshWindowIfNeeded(current));
    int currentCount = window.count().incrementAndGet();

    if (currentCount > properties.requestsPerWindow()) {
      writeRateLimitedResponse(request, response);
      return;
    }

    filterChain.doFilter(request, response);
  }

  private RequestWindow refreshWindowIfNeeded(RequestWindow current) {
    Instant now = Instant.now();
    if (current == null || now.isAfter(current.windowEndsAt())) {
      return new RequestWindow(new AtomicInteger(0), now.plusSeconds(properties.windowSeconds()));
    }
    return current;
  }

  private String clientKey(HttpServletRequest request) {
    String forwardedFor = request.getHeader("X-Forwarded-For");
    if (forwardedFor != null && !forwardedFor.isBlank()) {
      return forwardedFor.split(",")[0].trim();
    }
    String remoteAddress = request.getRemoteAddr();
    return remoteAddress == null || remoteAddress.isBlank() ? "unknown-client" : remoteAddress;
  }

  private void writeRateLimitedResponse(HttpServletRequest request, HttpServletResponse response) throws IOException {
    ErrorResponse payload = new ErrorResponse(
        Instant.now(),
        HttpStatus.TOO_MANY_REQUESTS.value(),
        HttpStatus.TOO_MANY_REQUESTS.getReasonPhrase(),
        "Too many requests. Please try again later.",
        request.getRequestURI());
    response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
    objectMapper.writeValue(response.getWriter(), payload);
  }

  private record RequestWindow(AtomicInteger count, Instant windowEndsAt) {
  }
}
