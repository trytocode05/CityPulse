package com.citypulse.config;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.citypulse.admin.AdminController;
import com.citypulse.admin.AdminOpsService;
import com.citypulse.audit.AuditLogService;
import com.citypulse.auth.AuthController;
import com.citypulse.auth.AuthResponse;
import com.citypulse.auth.AuthService;
import com.citypulse.auth.JwtService;
import com.citypulse.auth.RevokedTokenRepository;
import com.citypulse.common.GlobalExceptionHandler;
import com.citypulse.dashboard.DashboardController;
import com.citypulse.dashboard.DashboardService;
import com.citypulse.dashboard.DashboardStatsResponse;
import com.citypulse.dashboard.SlaDashboardResponse;
import com.citypulse.gamification.GamificationController;
import com.citypulse.gamification.GamificationService;
import com.citypulse.gamification.LeaderboardResponse;
import com.citypulse.geocoding.GeocodingController;
import com.citypulse.geocoding.GeocodingService;
import com.citypulse.geocoding.RouteResponse;
import com.citypulse.incidents.CivicInsightsResponse;
import com.citypulse.incidents.IncidentController;
import com.citypulse.incidents.IncidentResponse;
import com.citypulse.incidents.IncidentService;
import com.citypulse.incidents.IncidentStatus;
import com.citypulse.incidents.Severity;
import com.citypulse.notifications.NotificationDispatchService;
import com.citypulse.users.Role;
import com.citypulse.users.User;
import com.citypulse.users.UserRepository;
import com.citypulse.users.UserService;
import com.citypulse.users.UserSummaryResponse;
import com.citypulse.watchlist.WatchStatusResponse;
import com.citypulse.watchlist.WatchedAreaController;
import com.citypulse.watchlist.WatchedAreaResponse;
import com.citypulse.watchlist.WatchlistService;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(controllers = {
    AuthController.class,
    IncidentController.class,
    AdminController.class,
    DashboardController.class,
    GamificationController.class,
    GeocodingController.class,
    WatchedAreaController.class
})
@Import({
    SecurityConfig.class,
    JwtAuthenticationFilter.class,
    RateLimitingFilter.class,
    JwtService.class,
    GlobalExceptionHandler.class
})
@TestPropertySource(properties = {
    "app.rate-limit.enabled=false",
    "app.jwt.secret=test-jwt-secret-key-at-least-32-bytes-long-for-hmac",
    "app.jwt.expiration-minutes=60"
})
class SecurityRbacWebMvcTest {
  @Autowired
  private MockMvc mockMvc;

  @Autowired
  private JwtService jwtService;

  @MockBean
  private UserRepository users;

  @MockBean
  private RevokedTokenRepository revokedTokens;

  @MockBean
  private AuthService authService;

  @MockBean
  private IncidentService incidentService;

  @MockBean
  private WatchlistService watchlistService;

  @MockBean
  private GeocodingService geocodingService;

  @MockBean
  private UserService userService;

  @MockBean
  private AdminOpsService adminOpsService;

  @MockBean
  private AuditLogService auditLogService;

  @MockBean
  private NotificationDispatchService notificationDispatchService;

  @MockBean
  private DashboardService dashboardService;

  @MockBean
  private GamificationService gamificationService;

  private String citizenJwt;
  private String moderatorJwt;
  private String officialJwt;
  private String adminJwt;
  private String bannedJwt;
  private UUID sampleId;

  @BeforeEach
  void setUp() {
    sampleId = UUID.randomUUID();
    citizenJwt = registerMockUser("citizen@citypulse.vn", Role.CITIZEN, true);
    moderatorJwt = registerMockUser("mod@citypulse.vn", Role.MODERATOR, true);
    officialJwt = registerMockUser("official@citypulse.vn", Role.OFFICIAL, true);
    adminJwt = registerMockUser("admin@citypulse.vn", Role.ADMIN, true);
    bannedJwt = registerMockUser("banned@citypulse.vn", Role.CITIZEN, false);
  }

  @Test
  void unauthenticatedRequestsAreDeniedOnProtectedRoutesAndAllowedOnPublicRoutes() throws Exception {
    when(incidentService.list(any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any()))
        .thenReturn(List.of());
    when(incidentService.duplicates(10.77, 106.70, null, 150.0)).thenReturn(List.of());
    when(gamificationService.leaderboard(10)).thenReturn(new LeaderboardResponse(List.of(), List.of()));

    mockMvc.perform(get("/api/incidents")).andExpect(status().isOk());
    mockMvc.perform(get("/api/incidents/duplicates").param("latitude", "10.77").param("longitude", "106.70"))
        .andExpect(status().isOk());
    mockMvc.perform(get("/api/gamification/leaderboard")).andExpect(status().isOk());
    when(incidentService.civicInsights())
        .thenReturn(new CivicInsightsResponse(10, 6, 4, 40.0, 12.0, 87.5, List.of(), 2));
    mockMvc.perform(get("/api/incidents/civic-insights")).andExpect(status().isOk());

    when(geocodingService.route(21.0285, 105.8542, 21.03, 105.86))
        .thenReturn(new RouteResponse(500.0, 90.0, "fallback", List.of(), List.of()));
    mockMvc.perform(get("/api/geocoding/route")
            .param("fromLat", "21.0285")
            .param("fromLon", "105.8542")
            .param("toLat", "21.03")
            .param("toLon", "105.86"))
        .andExpect(status().isOk());

    mockMvc.perform(get("/api/incidents/mine")).andExpect(status().isUnauthorized());
    mockMvc.perform(get("/api/incidents/watched")).andExpect(status().isUnauthorized());
    mockMvc.perform(get("/api/watch-areas")).andExpect(status().isUnauthorized());
    mockMvc.perform(get("/api/auth/me")).andExpect(status().isUnauthorized());
    mockMvc.perform(post("/api/auth/logout")).andExpect(status().isUnauthorized());
    mockMvc.perform(put("/api/auth/profile")
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"fullName\":\"Test\"}"))
        .andExpect(status().isUnauthorized());
  }

  @Test
  void revokedAndStaleTokenVersionJwtsAreRejectedWith401() throws Exception {
    when(revokedTokens.existsById(any())).thenReturn(true);
    mockMvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + citizenJwt))
        .andExpect(status().isUnauthorized());

    when(revokedTokens.existsById(any())).thenReturn(false);
    User bumpedUser = new User();
    ReflectionTestUtils.setField(bumpedUser, "id", UUID.randomUUID());
    bumpedUser.setEmail("bumped@citypulse.vn");
    bumpedUser.setFullName("Bumped");
    bumpedUser.setRole(Role.CITIZEN);
    bumpedUser.setActive(true);
    bumpedUser.setTokenVersion(0);
    String oldJwt = jwtService.issue(bumpedUser);
    bumpedUser.setTokenVersion(1);
    when(users.findByEmailIgnoreCase("bumped@citypulse.vn")).thenReturn(Optional.of(bumpedUser));

    mockMvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + oldJwt))
        .andExpect(status().isUnauthorized());
  }

  @Test
  void authenticatedCitizenCanAccessWatchlistAndWatchAreasAndLogout() throws Exception {
    when(watchlistService.listWatchedIncidents("citizen@citypulse.vn")).thenReturn(List.of());
    when(watchlistService.watchIncident(sampleId, "citizen@citypulse.vn"))
        .thenReturn(new WatchStatusResponse(true, 1L));
    when(watchlistService.listWatchedAreas("citizen@citypulse.vn"))
        .thenReturn(List.of(new WatchedAreaResponse(
            sampleId, "Nhà riêng", "Hoàn Kiếm", null, null, 2000, 3L, Instant.now())));
    when(authService.logout(eq("citizen@citypulse.vn"), any()))
        .thenReturn(java.util.Map.of("message", "Đã đăng xuất thành công"));

    mockMvc.perform(get("/api/incidents/watched").header("Authorization", "Bearer " + citizenJwt))
        .andExpect(status().isOk());
    mockMvc.perform(post("/api/incidents/" + sampleId + "/watch").header("Authorization", "Bearer " + citizenJwt))
        .andExpect(status().isOk());
    mockMvc.perform(get("/api/watch-areas").header("Authorization", "Bearer " + citizenJwt))
        .andExpect(status().isOk());
    mockMvc.perform(post("/api/auth/logout").header("Authorization", "Bearer " + citizenJwt))
        .andExpect(status().isOk());
  }

  @Test
  void inactiveUserJwtIsRejectedByJwtAuthenticationFilter() throws Exception {
    mockMvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + bannedJwt))
        .andExpect(status().isUnauthorized());
    mockMvc.perform(get("/api/incidents/mine").header("Authorization", "Bearer " + bannedJwt))
        .andExpect(status().isUnauthorized());
  }

  @Test
  void citizenIsForbiddenFromAdminAndDashboardEndpoints() throws Exception {
    mockMvc.perform(get("/api/admin/users").header("Authorization", "Bearer " + citizenJwt))
        .andExpect(status().isForbidden());
    mockMvc.perform(get("/api/admin/users/assignable").header("Authorization", "Bearer " + citizenJwt))
        .andExpect(status().isForbidden());
    mockMvc.perform(get("/api/admin/priority-areas").header("Authorization", "Bearer " + citizenJwt))
        .andExpect(status().isForbidden());
    mockMvc.perform(get("/api/admin/audit-logs").header("Authorization", "Bearer " + citizenJwt))
        .andExpect(status().isForbidden());
    mockMvc.perform(get("/api/admin/outbox").header("Authorization", "Bearer " + citizenJwt))
        .andExpect(status().isForbidden());
    mockMvc.perform(get("/api/dashboard/stats").header("Authorization", "Bearer " + citizenJwt))
        .andExpect(status().isForbidden());
    mockMvc.perform(get("/api/dashboard/categories").header("Authorization", "Bearer " + citizenJwt))
        .andExpect(status().isForbidden());
    mockMvc.perform(get("/api/dashboard/sla").header("Authorization", "Bearer " + citizenJwt))
        .andExpect(status().isForbidden());
    mockMvc.perform(get("/api/dashboard/nonexistent").header("Authorization", "Bearer " + citizenJwt))
        .andExpect(status().isForbidden());
    mockMvc.perform(get("/api/dashboard/nonexistent"))
        .andExpect(status().isUnauthorized());
    mockMvc.perform(get("/api/dashboard/nonexistent").header("Authorization", "Bearer " + adminJwt))
        .andExpect(status().isNotFound());
  }

  @Test
  void moderatorAndOfficialCanAccessOpsEndpointsButNotAdminOnlyUserOrOutboxEndpoints() throws Exception {
    when(userService.listAssignableOfficials()).thenReturn(List.of());
    when(adminOpsService.priorityAreas()).thenReturn(List.of());
    when(auditLogService.list(any(), anyInt())).thenReturn(List.of());
    when(incidentService.assign(eq(sampleId), any(), any(), any())).thenReturn(sampleIncidentResponse());
    when(adminOpsService.exportCsv(any(), any(), any(), any()))
        .thenReturn("\uFEFFID,Title\n".getBytes(StandardCharsets.UTF_8));
    when(dashboardService.stats(any(), any(), any()))
        .thenReturn(new DashboardStatsResponse(0, 0, 0, 0, 0, 0));
    when(dashboardService.categories(any(), any(), any())).thenReturn(List.of());
    when(dashboardService.sla(any(), any(), any()))
        .thenReturn(new SlaDashboardResponse(0, 0, 0, 0, 0, 0, 100.0, List.of()));

    for (String token : List.of(moderatorJwt, officialJwt)) {
      mockMvc.perform(get("/api/admin/users/assignable").header("Authorization", "Bearer " + token))
          .andExpect(status().isOk());
      mockMvc.perform(get("/api/admin/priority-areas").header("Authorization", "Bearer " + token))
          .andExpect(status().isOk());
      mockMvc.perform(get("/api/admin/audit-logs").header("Authorization", "Bearer " + token))
          .andExpect(status().isOk());
      mockMvc.perform(patch("/api/admin/incidents/" + sampleId + "/assign")
              .header("Authorization", "Bearer " + token)
              .contentType(MediaType.APPLICATION_JSON)
              .content("{\"assignedToUserId\":\"" + UUID.randomUUID() + "\",\"note\":\"Assign\"}"))
          .andExpect(status().isOk());
      mockMvc.perform(get("/api/admin/incidents/export").header("Authorization", "Bearer " + token))
          .andExpect(status().isOk())
          .andExpect(content().contentType("text/csv;charset=UTF-8"));
      mockMvc.perform(get("/api/dashboard/stats").header("Authorization", "Bearer " + token))
          .andExpect(status().isOk());
      mockMvc.perform(get("/api/dashboard/categories").header("Authorization", "Bearer " + token))
          .andExpect(status().isOk());
      mockMvc.perform(get("/api/dashboard/sla").header("Authorization", "Bearer " + token))
          .andExpect(status().isOk());

      // Denied on ADMIN-only routes
      mockMvc.perform(get("/api/admin/users").header("Authorization", "Bearer " + token))
          .andExpect(status().isForbidden());
      mockMvc.perform(patch("/api/admin/users/" + sampleId + "/role")
              .header("Authorization", "Bearer " + token)
              .contentType(MediaType.APPLICATION_JSON)
              .content("{\"role\":\"OFFICIAL\"}"))
          .andExpect(status().isForbidden());
      mockMvc.perform(patch("/api/admin/users/" + sampleId + "/active")
              .header("Authorization", "Bearer " + token)
              .contentType(MediaType.APPLICATION_JSON)
              .content("{\"active\":false}"))
          .andExpect(status().isForbidden());
      mockMvc.perform(get("/api/admin/outbox").header("Authorization", "Bearer " + token))
          .andExpect(status().isForbidden());
    }
  }

  @Test
  void adminCanAccessUserManagementAndOutboxEndpoints() throws Exception {
    UserSummaryResponse summary = new UserSummaryResponse(
        sampleId, "User A", "user@citypulse.vn", Role.OFFICIAL, Instant.now());
    when(userService.list()).thenReturn(List.of(summary));
    when(userService.updateRole(eq(sampleId), eq(Role.OFFICIAL), eq("admin@citypulse.vn"))).thenReturn(summary);
    when(userService.updateActive(eq(sampleId), eq(false), eq("admin@citypulse.vn"))).thenReturn(summary);
    when(notificationDispatchService.listOutbox(30)).thenReturn(List.of());

    mockMvc.perform(get("/api/admin/users").header("Authorization", "Bearer " + adminJwt))
        .andExpect(status().isOk());
    mockMvc.perform(patch("/api/admin/users/" + sampleId + "/role")
            .header("Authorization", "Bearer " + adminJwt)
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"role\":\"OFFICIAL\"}"))
        .andExpect(status().isOk());
    mockMvc.perform(patch("/api/admin/users/" + sampleId + "/active")
            .header("Authorization", "Bearer " + adminJwt)
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"active\":false}"))
        .andExpect(status().isOk());
    mockMvc.perform(get("/api/admin/outbox").header("Authorization", "Bearer " + adminJwt))
        .andExpect(status().isOk());
  }

  @Test
  void incidentEndpointsSupportMultipartMetadataUpdateDeleteProofAndVerify() throws Exception {
    IncidentResponse resp = sampleIncidentResponse();
    when(incidentService.create(any(), eq("citizen@citypulse.vn"), any(), any(), any(), any(), any(), any(), any(), any(), any()))
        .thenReturn(resp);
    when(incidentService.update(eq(sampleId), any(), eq("citizen@citypulse.vn"))).thenReturn(resp);
    when(incidentService.verifyResolution(eq(sampleId), eq(true), eq("OK"), eq("citizen@citypulse.vn")))
        .thenReturn(resp);
    when(incidentService.uploadResolutionProof(eq(sampleId), any(), any(), eq(true), eq("official@citypulse.vn")))
        .thenReturn(resp);
    when(authService.me("citizen@citypulse.vn"))
        .thenReturn(new AuthResponse("tok", sampleId, "Citizen", "citizen@citypulse.vn", Role.CITIZEN));

    mockMvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + citizenJwt))
        .andExpect(status().isOk());

    MockMultipartFile image = new MockMultipartFile("images", "photo.jpg", "image/jpeg", new byte[] {1, 2, 3});
    mockMvc.perform(multipart("/api/incidents")
            .file(image)
            .param("title", "Ổ gà")
            .param("description", "Sâu 15cm")
            .param("category", "pothole")
            .param("severity", "HIGH")
            .param("district", "Quận 1")
            .param("address", "12 Nguyễn Huệ")
            .param("latitude", "10.774")
            .param("longitude", "106.703")
            .param("aiCategory", "pothole")
            .param("aiSeverity", "HIGH")
            .param("aiConfidence", "0.85")
            .param("aiDetectionsJson", "[{\"label\":\"pothole\"}]")
            .param("imageWidth", "640")
            .param("imageHeight", "480")
            .param("aiModelVersion", "citypulse-mock-v1")
            .param("aiLatencyMs", "15")
            .header("Authorization", "Bearer " + citizenJwt))
        .andExpect(status().isOk());

    mockMvc.perform(put("/api/incidents/" + sampleId)
            .header("Authorization", "Bearer " + citizenJwt)
            .contentType(MediaType.APPLICATION_JSON)
            .content("""
                {"title":"Updated","description":"Desc","category":"pothole","severity":"HIGH","district":"Quận 1","address":"12 Nguyễn Huệ","latitude":10.774,"longitude":106.703}
                """))
        .andExpect(status().isOk());

    mockMvc.perform(delete("/api/incidents/" + sampleId).header("Authorization", "Bearer " + citizenJwt))
        .andExpect(status().isNoContent());

    mockMvc.perform(multipart("/api/incidents/" + sampleId + "/resolution-proof")
            .file(image)
            .param("note", "Fixed")
            .param("markResolved", "true")
            .header("Authorization", "Bearer " + citizenJwt))
        .andExpect(status().isForbidden());

    mockMvc.perform(multipart("/api/incidents/" + sampleId + "/resolution-proof")
            .file(image)
            .param("note", "Fixed")
            .param("markResolved", "true")
            .header("Authorization", "Bearer " + officialJwt))
        .andExpect(status().isOk());

    mockMvc.perform(post("/api/incidents/" + sampleId + "/verify-resolution")
            .header("Authorization", "Bearer " + citizenJwt)
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"confirmed\":true,\"note\":\"OK\"}"))
        .andExpect(status().isOk());
  }

  private String registerMockUser(String email, Role role, boolean active) {
    User user = new User();
    ReflectionTestUtils.setField(user, "id", UUID.randomUUID());
    user.setEmail(email);
    user.setFullName(role.name());
    user.setRole(role);
    user.setActive(active);
    when(users.findByEmailIgnoreCase(email)).thenReturn(Optional.of(user));
    return jwtService.issue(user);
  }

  private IncidentResponse sampleIncidentResponse() {
    return new IncidentResponse(
        sampleId,
        "Ổ gà",
        "Mô tả",
        "pothole",
        Severity.HIGH,
        IncidentStatus.REPORTED,
        "Quận 1",
        "12 Nguyễn Huệ",
        BigDecimal.valueOf(10.774),
        BigDecimal.valueOf(106.703),
        Instant.now(),
        UUID.randomUUID(),
        "Citizen",
        null,
        null,
        null,
        null,
        List.of(),
        0L,
        0L);
  }
}
