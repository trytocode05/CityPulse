package com.citypulse.config;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class RateLimitingFilterTest {
  @Test
  void untrustedForwardedForHeadersAreIgnoredAndDoNotBypassAuthRateLimit() throws Exception {
    ObjectMapper mapper = new ObjectMapper().registerModule(new JavaTimeModule());
    RateLimitProperties props = new RateLimitProperties(true, 60, 60, false);
    RateLimitingFilter filter = new RateLimitingFilter(props, mapper);
    AtomicInteger passed = new AtomicInteger();

    for (int i = 0; i < 20; i++) {
      MockHttpServletRequest req = new MockHttpServletRequest("POST", "/api/auth/login");
      req.setRemoteAddr("198.51.100.10");
      req.addHeader("X-Forwarded-For", "203.0.113." + i);
      MockHttpServletResponse res = new MockHttpServletResponse();
      filter.doFilter(req, res, (request, response) -> passed.incrementAndGet());
      assertThat(res.getStatus()).isEqualTo(200);
    }

    MockHttpServletRequest blockedReq = new MockHttpServletRequest("POST", "/api/auth/login");
    blockedReq.setRemoteAddr("198.51.100.10");
    blockedReq.addHeader("X-Forwarded-For", "203.0.113.250");
    MockHttpServletResponse blockedRes = new MockHttpServletResponse();
    filter.doFilter(blockedReq, blockedRes, (request, response) -> passed.incrementAndGet());

    assertThat(passed.get()).isEqualTo(20);
    assertThat(blockedRes.getStatus()).isEqualTo(429);
  }

  @Test
  void windowsMapIsStrictlyBoundedToMaxWindowsUnderRotatingRemoteAddrs() throws Exception {
    ObjectMapper mapper = new ObjectMapper().registerModule(new JavaTimeModule());
    RateLimitProperties props = new RateLimitProperties(true, 60, 60, false);
    RateLimitingFilter filter = new RateLimitingFilter(props, mapper);

    for (int i = 0; i < RateLimitingFilter.MAX_WINDOWS + 250; i++) {
      MockHttpServletRequest req = new MockHttpServletRequest("POST", "/api/incidents");
      req.setRemoteAddr("10.0." + (i / 256) + "." + (i % 256));
      MockHttpServletResponse res = new MockHttpServletResponse();
      filter.doFilter(req, res, (request, response) -> {});
    }

    assertThat(filter.activeWindowCount()).isLessThanOrEqualTo(RateLimitingFilter.MAX_WINDOWS);
  }
}
