package com.citypulse.regression;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.citypulse.config.JwtAuthenticationFilter;
import com.citypulse.config.RateLimitingFilter;
import com.citypulse.config.SecurityConfig;
import com.citypulse.auth.JwtService;
import com.citypulse.auth.RevokedTokenRepository;
import com.citypulse.common.GlobalExceptionHandler;
import com.citypulse.incidents.IncidentController;
import com.citypulse.incidents.IncidentService;
import com.citypulse.realtime.IncidentRealtimeController;
import com.citypulse.realtime.IncidentRealtimeService;
import com.citypulse.users.Role;
import com.citypulse.users.User;
import com.citypulse.users.UserRepository;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

@WebMvcTest(controllers = {IncidentController.class, IncidentRealtimeController.class})
@Import({
    SecurityConfig.class,
    JwtAuthenticationFilter.class,
    RateLimitingFilter.class,
    JwtService.class,
    GlobalExceptionHandler.class,
    IncidentRealtimeService.class
})
@TestPropertySource(properties = {
    "app.rate-limit.enabled=false",
    "app.jwt.secret=test-jwt-secret-key-at-least-32-bytes-long-for-hmac",
    "app.jwt.expiration-minutes=60"
})
class ControllerBoundaryRegressionWebMvcTest {
  @Autowired
  private MockMvc mockMvc;

  @Autowired
  private JwtService jwtService;

  @Autowired
  private IncidentRealtimeService realtimeService;

  @MockBean
  private UserRepository users;

  @MockBean
  private RevokedTokenRepository revokedTokens;

  @MockBean
  private IncidentService incidentService;

  private String citizenJwt;

  @BeforeEach
  void setUp() {
    User citizen = new User();
    ReflectionTestUtils.setField(citizen, "id", UUID.randomUUID());
    citizen.setEmail("citizen@citypulse.vn");
    citizen.setFullName("Citizen");
    citizen.setRole(Role.CITIZEN);
    citizen.setActive(true);
    when(users.findByEmailIgnoreCase("citizen@citypulse.vn")).thenReturn(Optional.of(citizen));
    citizenJwt = jwtService.issue(citizen);
  }

  @Test
  void multipartCreateRejectsBlankTitleAndOutOfRangeCoordinates() throws Exception {
    MockMultipartFile image = new MockMultipartFile("images", "photo.jpg", "image/jpeg", new byte[] {1, 2, 3});

    // Blank title should be rejected with 400 BAD_REQUEST just like JSON POST /api/incidents
    mockMvc.perform(multipart("/api/incidents")
            .file(image)
            .param("title", "   ")
            .param("description", "Mô tả hợp lệ")
            .param("category", "pothole")
            .param("severity", "HIGH")
            .param("district", "Quận 1")
            .param("address", "12 Nguyễn Huệ")
            .param("latitude", "10.774")
            .param("longitude", "106.703")
            .header("Authorization", "Bearer " + citizenJwt))
        .andExpect(status().isBadRequest());

    // Latitude > 90 should be rejected with 400 BAD_REQUEST
    mockMvc.perform(multipart("/api/incidents")
            .file(image)
            .param("title", "Ổ gà")
            .param("description", "Mô tả hợp lệ")
            .param("category", "pothole")
            .param("severity", "HIGH")
            .param("district", "Quận 1")
            .param("address", "12 Nguyễn Huệ")
            .param("latitude", "91.0")
            .param("longitude", "106.703")
            .header("Authorization", "Bearer " + citizenJwt))
        .andExpect(status().isBadRequest());

    verify(incidentService, never()).create(any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any());
  }

  @Test
  void publicSseStreamDoesNotLeakPrivateNotificationMessagesToAnonymousListeners() throws Exception {
    MvcResult sseResult = mockMvc.perform(get("/api/events/stream"))
        .andExpect(status().isOk())
        .andReturn();

    realtimeService.publishNotificationCreated(
        UUID.randomUUID(),
        Map.of("title", "Confidential Admin Alert", "message", "Assigned secret ticket to official@citypulse.vn"));

    String streamedBody = sseResult.getResponse().getContentAsString();
    assertThat(streamedBody).contains("event:connected");
    assertThat(streamedBody).doesNotContain("Confidential Admin Alert");
    assertThat(streamedBody).doesNotContain("Assigned secret ticket");
  }
}
