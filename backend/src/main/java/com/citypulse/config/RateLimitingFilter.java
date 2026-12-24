package com.citypulse.config;

import com.citypulse.common.ErrorResponse;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Instant;
import java.util.Iterator;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
public class RateLimitingFilter extends OncePerRequestFilter {
  static final int AUTH_REQUESTS_PER_WINDOW = 20;
  static final int MAX_WINDOWS = 4096;
  private static final int CLEANUP_EVERY_N_REQUESTS = 100;
  private static final Set<String> STRICT_AUTH_PATHS = Set.of(
      "/api/auth/login",
      "/api/auth/register",
      "/api/auth/forgot-password",
      "/api/auth/reset-password");

  private final RateLimitProperties properties;
  private final ObjectMapper objectMapper;
  private final Map<String, RequestWindow> windows = new ConcurrentHashMap<>();
  private final AtomicInteger requestCounter = new AtomicInteger();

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
    Instant now = Instant.now();
    if (requestCounter.incrementAndGet() % CLEANUP_EVERY_N_REQUESTS == 0) {
      cleanupExpiredWindows(now);
    }

    String uri = request.getRequestURI();
    boolean strictAuth = STRICT_AUTH_PATHS.contains(uri);
    String bucketKey = (strictAuth ? "auth:" : "general:") + clientKey(request);
    int limit = strictAuth
        ? Math.min(AUTH_REQUESTS_PER_WINDOW, Math.max(1, properties.requestsPerWindow()))
        : properties.requestsPerWindow();

    if (!windows.containsKey(bucketKey) && windows.size() >= MAX_WINDOWS) {
      enforceCapacityLimit(now);
    }

    RequestWindow window = windows.compute(bucketKey, (ignored, current) -> refreshWindowIfNeeded(current, now));
    int currentCount = window.count().incrementAndGet();

    if (currentCount > limit) {
      writeRateLimitedResponse(request, response);
      return;
    }

    filterChain.doFilter(request, response);
  }

  int activeWindowCount() {
    return windows.size();
  }

  private void cleanupExpiredWindows(Instant now) {
    windows.entrySet().removeIf(entry -> now.isAfter(entry.getValue().windowEndsAt()));
  }

  private synchronized void enforceCapacityLimit(Instant now) {
    cleanupExpiredWindows(now);
    if (windows.size() < MAX_WINDOWS) {
      return;
    }
    int targetSize = MAX_WINDOWS - Math.max(1, MAX_WINDOWS / 16);
    Iterator<Map.Entry<String, RequestWindow>> iterator = windows.entrySet().iterator();
    while (iterator.hasNext() && windows.size() > targetSize) {
      iterator.next();
      iterator.remove();
    }
  }

  private RequestWindow refreshWindowIfNeeded(RequestWindow current, Instant now) {
    if (current == null || now.isAfter(current.windowEndsAt())) {
      return new RequestWindow(new AtomicInteger(0), now.plusSeconds(properties.windowSeconds()));
    }
    return current;
  }

  private String clientKey(HttpServletRequest request) {
    if (properties.trustForwardedHeaders()) {
      String forwardedFor = request.getHeader("X-Forwarded-For");
      if (forwardedFor != null && !forwardedFor.isBlank()) {
        return forwardedFor.split(",")[0].trim();
      }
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
