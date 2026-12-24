package com.citypulse.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.citypulse.common.ApiException;
import com.citypulse.media.MediaStorageService;
import com.citypulse.media.StoredMedia;
import com.citypulse.notifications.MailProperties;
import com.citypulse.notifications.NotificationDispatchService;
import com.citypulse.users.AuthProvider;
import com.citypulse.users.Role;
import com.citypulse.users.User;
import com.citypulse.users.UserRepository;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {
  @Mock
  private UserRepository users;

  @Mock
  private PasswordEncoder passwordEncoder;

  @Mock
  private JwtService jwtService;

  @Mock
  private SocialAuthService socialAuthService;

  @Mock
  private PasswordResetTokenRepository resetTokens;

  @Mock
  private MediaStorageService mediaStorage;

  @Mock
  private NotificationDispatchService notificationDispatch;

  @Mock
  private RevokedTokenRepository revokedTokens;

  @InjectMocks
  private AuthService authService;

  @Test
  void registerNormalizesEmailAndReturnsToken() {
    RegisterRequest request = new RegisterRequest("Nguyen Van A", "  USER@Example.COM ", "password123");
    when(users.existsByEmailIgnoreCase("user@example.com")).thenReturn(false);
    when(passwordEncoder.encode("password123")).thenReturn("hashed-password");
    when(jwtService.issue(any(User.class))).thenReturn("jwt-token");

    AuthResponse response = authService.register(request);

    assertThat(response.email()).isEqualTo("user@example.com");
    assertThat(response.token()).isEqualTo("jwt-token");
    verify(users).save(any(User.class));
  }

  @Test
  void registerRejectsDuplicateEmail() {
    RegisterRequest request = new RegisterRequest("Nguyen Van A", "user@example.com", "password123");
    when(users.existsByEmailIgnoreCase("user@example.com")).thenReturn(true);

    assertThatThrownBy(() -> authService.register(request))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.CONFLICT);
  }

  @Test
  void loginRejectsInvalidPassword() {
    User user = user("user@example.com");
    when(users.findByEmailIgnoreCase("user@example.com")).thenReturn(Optional.of(user));
    when(passwordEncoder.matches("wrong-password", "hashed-password")).thenReturn(false);

    assertThatThrownBy(() -> authService.login(new LoginRequest("user@example.com", "wrong-password")))
        .isInstanceOf(ApiException.class)
        .hasMessage("Invalid email or password");
  }

  @Test
  void meReturnsCurrentUserPayload() {
    User user = user("user@example.com");
    when(users.findByEmailIgnoreCase("user@example.com")).thenReturn(Optional.of(user));
    when(jwtService.issue(user)).thenReturn("fresh-token");

    AuthResponse response = authService.me("user@example.com");

    assertThat(response.fullName()).isEqualTo("City User");
    assertThat(response.role()).isEqualTo(Role.CITIZEN);
    assertThat(response.token()).isEqualTo("fresh-token");
  }

  @Test
  void loginRejectsInactiveUser() {
    User user = user("banned@example.com");
    user.setActive(false);
    when(users.findByEmailIgnoreCase("banned@example.com")).thenReturn(Optional.of(user));

    assertThatThrownBy(() -> authService.login(new LoginRequest("banned@example.com", "password123")))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.FORBIDDEN);
  }

  @Test
  void socialLoginRejectsInactiveUser() {
    User user = user("banned-social@example.com");
    user.setActive(false);
    user.setAuthProvider(AuthProvider.GOOGLE);
    user.setProviderSubject("google-sub-1");
    when(socialAuthService.fetchProfile("GOOGLE", "access-token"))
        .thenReturn(new SocialProfile(
            AuthProvider.GOOGLE,
            "google-sub-1",
            "banned-social@example.com",
            "Banned",
            null,
            true));
    when(users.findByAuthProviderAndProviderSubject(AuthProvider.GOOGLE, "google-sub-1"))
        .thenReturn(Optional.of(user));

    assertThatThrownBy(() -> authService.socialLogin(new SocialLoginRequest("GOOGLE", "access-token")))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.FORBIDDEN);
  }

  @Test
  void meRejectsInactiveUser() {
    User user = user("banned@example.com");
    user.setActive(false);
    when(users.findByEmailIgnoreCase("banned@example.com")).thenReturn(Optional.of(user));

    assertThatThrownBy(() -> authService.me("banned@example.com"))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.FORBIDDEN);
  }

  @Test
  void updateProfileUpdatesFieldsAndAvatar() {
    User user = user("user@example.com");
    ReflectionTestUtils.setField(user, "id", UUID.randomUUID());
    when(users.findByEmailIgnoreCase("user@example.com")).thenReturn(Optional.of(user));
    when(jwtService.issue(user)).thenReturn("updated-token");

    AuthResponse updated = authService.updateProfile(
        "user@example.com",
        new UpdateProfileRequest("Nguyen Van B", "0901234567", "https://cdn.example/avatar.png"));

    assertThat(updated.fullName()).isEqualTo("Nguyen Van B");
    assertThat(updated.phone()).isEqualTo("0901234567");
    assertThat(updated.avatarUrl()).isEqualTo("https://cdn.example/avatar.png");

    MockMultipartFile file = new MockMultipartFile("file", "avatar.png", "image/png", new byte[] {1, 2, 3});
    when(mediaStorage.storeAvatarImage(user.getId(), file))
        .thenReturn(new StoredMedia("/uploads/avatars/u.png", "avatar.png", "image/png", 3L, 128, 128));

    AuthResponse avatarUpdated = authService.updateAvatar("user@example.com", file);
    assertThat(avatarUpdated.avatarUrl()).isEqualTo("/uploads/avatars/u.png");
  }

  @Test
  void changePasswordVerifiesCurrentPassword() {
    User user = user("user@example.com");
    when(users.findByEmailIgnoreCase("user@example.com")).thenReturn(Optional.of(user));
    when(passwordEncoder.matches("wrong-old", "hashed-password")).thenReturn(false);

    assertThatThrownBy(() -> authService.changePassword(
        "user@example.com",
        new ChangePasswordRequest("wrong-old", "newPassword123")))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);

    when(passwordEncoder.matches("old-pass", "hashed-password")).thenReturn(true);
    when(passwordEncoder.encode("newPassword123")).thenReturn("new-hashed");

    Map<String, String> res = authService.changePassword(
        "user@example.com",
        new ChangePasswordRequest("old-pass", "newPassword123"));
    assertThat(res.get("message")).isNotBlank();
    assertThat(user.getPasswordHash()).isEqualTo("new-hashed");
    assertThat(user.getTokenVersion()).isEqualTo(1);
  }

  @Test
  void logoutRevokesTokenJtiAndLogoutAllIncrementsTokenVersion() {
    JwtService realJwt = new JwtService("test-jwt-secret-key-at-least-32-bytes-long-for-hmac", 60);
    User user = user("user@example.com");
    ReflectionTestUtils.setField(user, "id", UUID.randomUUID());
    String token = realJwt.issue(user);
    when(users.findByEmailIgnoreCase("user@example.com")).thenReturn(Optional.of(user));
    when(revokedTokens.existsById(any())).thenReturn(false);

    AuthService service = new AuthService(
        users, passwordEncoder, realJwt, socialAuthService,
        resetTokens, mediaStorage, notificationDispatch, null, null, revokedTokens);

    Map<String, String> logoutRes = service.logout("user@example.com", "Bearer " + token);
    assertThat(logoutRes.get("message")).isEqualTo("Đã đăng xuất thành công");
    ArgumentCaptor<RevokedToken> revokedCaptor = ArgumentCaptor.forClass(RevokedToken.class);
    verify(revokedTokens).save(revokedCaptor.capture());
    assertThat(revokedCaptor.getValue().getJti()).isNotBlank();
    assertThat(revokedCaptor.getValue().getUser()).isSameAs(user);

    Map<String, String> logoutAllRes = service.logoutAll("user@example.com");
    assertThat(logoutAllRes.get("message")).isEqualTo("Đã đăng xuất khỏi tất cả thiết bị");
    assertThat(user.getTokenVersion()).isEqualTo(1);
    verify(users).save(user);

    // Concurrent duplicate logout is idempotent
    when(revokedTokens.save(any(RevokedToken.class))).thenThrow(new DataIntegrityViolationException("dup jti"));
    Map<String, String> dupLogoutRes = service.logout("user@example.com", "Bearer " + token);
    assertThat(dupLogoutRes.get("message")).isEqualTo("Đã đăng xuất thành công");

    // Scheduled purge deletes expired revoked tokens
    when(revokedTokens.deleteByExpiresAtBefore(any(Instant.class))).thenReturn(3L);
    assertThat(service.purgeExpiredRevokedTokens()).isEqualTo(3L);
  }

  @Test
  void forgotPasswordExposesDevTokenOnlyWhenMailDisabledAndFlagTrue() {
    User user = user("user@example.com");
    when(users.findByEmailIgnoreCase("user@example.com")).thenReturn(Optional.of(user));

    AuthService devService = authServiceWithProps(true, false);
    ForgotPasswordResponse devResp = devService.forgotPassword(new ForgotPasswordRequest("user@example.com"));
    assertThat(devResp.devResetToken()).isNotBlank();
    verify(resetTokens).save(any(PasswordResetToken.class));
    verify(notificationDispatch).sendEmail(
        eq(user),
        eq("user@example.com"),
        any(String.class),
        contains("token=" + devResp.devResetToken()));

    AuthService mailEnabledService = authServiceWithProps(true, true);
    ForgotPasswordResponse prodResp = mailEnabledService.forgotPassword(new ForgotPasswordRequest("user@example.com"));
    assertThat(prodResp.devResetToken()).isNull();

    AuthService hiddenDevService = authServiceWithProps(false, false);
    ForgotPasswordResponse hiddenResp = hiddenDevService.forgotPassword(new ForgotPasswordRequest("user@example.com"));
    assertThat(hiddenResp.devResetToken()).isNull();
  }

  @Test
  void resetPasswordConsumesValidTokenAndRejectsExpiredOrUsed() throws Exception {
    User user = user("user@example.com");
    String rawToken = "valid-reset-token-12345";
    PasswordResetToken token = new PasswordResetToken();
    token.setUser(user);
    token.setTokenHash(sha256Hex(rawToken));
    token.setExpiresAt(Instant.now().plusSeconds(600));

    when(resetTokens.findByTokenHash(sha256Hex(rawToken))).thenReturn(Optional.of(token));
    when(passwordEncoder.encode("newSecurePass1")).thenReturn("reset-hashed");

    Map<String, String> res = authService.resetPassword(new ResetPasswordRequest(rawToken, "newSecurePass1"));
    assertThat(res.get("message")).isNotBlank();
    assertThat(user.getPasswordHash()).isEqualTo("reset-hashed");
    assertThat(user.getTokenVersion()).isEqualTo(1);
    assertThat(token.getUsedAt()).isNotNull();

    assertThatThrownBy(() -> authService.resetPassword(new ResetPasswordRequest(rawToken, "anotherPass1")))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);

    PasswordResetToken expired = new PasswordResetToken();
    expired.setUser(user);
    expired.setTokenHash(sha256Hex("expired-token"));
    expired.setExpiresAt(Instant.now().minusSeconds(60));
    when(resetTokens.findByTokenHash(sha256Hex("expired-token"))).thenReturn(Optional.of(expired));

    assertThatThrownBy(() -> authService.resetPassword(new ResetPasswordRequest("expired-token", "anotherPass1")))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);
  }

  private AuthService authServiceWithProps(boolean exposeDevResetToken, boolean mailEnabled) {
    return new AuthService(
        users,
        passwordEncoder,
        jwtService,
        socialAuthService,
        resetTokens,
        mediaStorage,
        notificationDispatch,
        new AuthProperties(exposeDevResetToken, 30L),
        new MailProperties(mailEnabled, "no-reply@citypulse.local"));
  }

  private String sha256Hex(String value) throws Exception {
    byte[] hash = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
    return HexFormat.of().formatHex(hash);
  }

  private User user(String email) {
    User user = new User();
    user.setFullName("City User");
    user.setEmail(email);
    user.setPasswordHash("hashed-password");
    user.setRole(Role.CITIZEN);
    return user;
  }
}
