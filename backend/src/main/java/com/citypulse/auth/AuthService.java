package com.citypulse.auth;

import com.citypulse.common.ApiException;
import com.citypulse.media.MediaStorageService;
import com.citypulse.media.StoredMedia;
import com.citypulse.notifications.MailProperties;
import com.citypulse.notifications.NotificationDispatchService;
import com.citypulse.users.AuthProvider;
import com.citypulse.users.User;
import com.citypulse.users.UserRepository;
import io.jsonwebtoken.Claims;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

@Service
public class AuthService {
  private static final SecureRandom SECURE_RANDOM = new SecureRandom();

  private final UserRepository users;
  private final PasswordEncoder passwordEncoder;
  private final JwtService jwtService;
  private final SocialAuthService socialAuthService;
  private final PasswordResetTokenRepository resetTokens;
  private final MediaStorageService mediaStorage;
  private final NotificationDispatchService notificationDispatch;
  private final AuthProperties authProperties;
  private final MailProperties mailProperties;
  private final RevokedTokenRepository revokedTokens;

  public AuthService(
      UserRepository users,
      PasswordEncoder passwordEncoder,
      JwtService jwtService,
      SocialAuthService socialAuthService) {
    this(users, passwordEncoder, jwtService, socialAuthService, null, null, null, null, null, null);
  }

  public AuthService(
      UserRepository users,
      PasswordEncoder passwordEncoder,
      JwtService jwtService,
      SocialAuthService socialAuthService,
      PasswordResetTokenRepository resetTokens,
      MediaStorageService mediaStorage,
      NotificationDispatchService notificationDispatch,
      AuthProperties authProperties,
      MailProperties mailProperties) {
    this(
        users,
        passwordEncoder,
        jwtService,
        socialAuthService,
        resetTokens,
        mediaStorage,
        notificationDispatch,
        authProperties,
        mailProperties,
        null);
  }

  @Autowired
  public AuthService(
      UserRepository users,
      PasswordEncoder passwordEncoder,
      JwtService jwtService,
      SocialAuthService socialAuthService,
      PasswordResetTokenRepository resetTokens,
      MediaStorageService mediaStorage,
      NotificationDispatchService notificationDispatch,
      AuthProperties authProperties,
      MailProperties mailProperties,
      RevokedTokenRepository revokedTokens) {
    this.users = users;
    this.passwordEncoder = passwordEncoder;
    this.jwtService = jwtService;
    this.socialAuthService = socialAuthService;
    this.resetTokens = resetTokens;
    this.mediaStorage = mediaStorage;
    this.notificationDispatch = notificationDispatch;
    this.authProperties = authProperties;
    this.mailProperties = mailProperties;
    this.revokedTokens = revokedTokens;
  }

  @Transactional
  public AuthResponse register(RegisterRequest request) {
    String normalizedEmail = normalizeEmail(request.email());
    if (users.existsByEmailIgnoreCase(normalizedEmail)) {
      throw new ApiException(HttpStatus.CONFLICT, "Email is already registered");
    }

    User user = new User();
    user.setFullName(request.fullName().trim());
    user.setEmail(normalizedEmail);
    user.setPasswordHash(passwordEncoder.encode(request.password()));
    user.setActive(true);
    users.save(user);
    return response(user);
  }

  public AuthResponse login(LoginRequest request) {
    String normalizedEmail = normalizeEmail(request.email());
    User user = users.findByEmailIgnoreCase(normalizedEmail)
        .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "Invalid email or password"));
    if (!user.isActive()) {
      throw new ApiException(HttpStatus.FORBIDDEN, "Account has been disabled");
    }
    if (user.getPasswordHash() == null || user.getPasswordHash().isBlank()) {
      String providerName = user.getAuthProvider() == null
          ? "social account"
          : user.getAuthProvider().name().toLowerCase();
      throw new ApiException(
          HttpStatus.UNAUTHORIZED,
          "This account uses " + providerName + " sign-in. Please continue with that provider.");
    }
    if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, "Invalid email or password");
    }
    return response(user);
  }

  @Transactional
  public AuthResponse socialLogin(SocialLoginRequest request) {
    SocialProfile profile = socialAuthService.fetchProfile(request.provider(), request.accessToken());
    User user = users.findByAuthProviderAndProviderSubject(profile.provider(), profile.subject())
        .orElseGet(() -> users.findByEmailIgnoreCase(normalizeEmail(profile.email()))
            .map(existing -> linkSocialAccount(existing, profile))
            .orElseGet(() -> createSocialUser(profile)));
    if (!user.isActive()) {
      throw new ApiException(HttpStatus.FORBIDDEN, "Account has been disabled");
    }

    return response(user);
  }

  public AuthResponse me(String email) {
    User user = users.findByEmailIgnoreCase(email)
        .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "User not found"));
    if (!user.isActive()) {
      throw new ApiException(HttpStatus.FORBIDDEN, "Account has been disabled");
    }
    return response(user);
  }

  @Transactional
  public AuthResponse updateProfile(String email, UpdateProfileRequest request) {
    User user = users.findByEmailIgnoreCase(email)
        .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "User not found"));
    if (!user.isActive()) {
      throw new ApiException(HttpStatus.FORBIDDEN, "Account has been disabled");
    }
    user.setFullName(request.fullName().trim());
    user.setPhone(normalizeNullable(request.phone()));
    if (request.avatarUrl() != null) {
      user.setAvatarUrl(normalizeNullable(request.avatarUrl()));
    }
    user.setUpdatedAt(Instant.now());
    users.save(user);
    return response(user);
  }

  @Transactional
  public AuthResponse updateAvatar(String email, MultipartFile file) {
    if (mediaStorage == null) {
      throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "Media storage is unavailable");
    }
    User user = users.findByEmailIgnoreCase(email)
        .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "User not found"));
    if (!user.isActive()) {
      throw new ApiException(HttpStatus.FORBIDDEN, "Account has been disabled");
    }
    StoredMedia stored = mediaStorage.storeAvatarImage(user.getId(), file);
    user.setAvatarUrl(stored.imageUrl());
    user.setUpdatedAt(Instant.now());
    users.save(user);
    return response(user);
  }

  @Transactional
  public Map<String, String> changePassword(String email, ChangePasswordRequest request) {
    User user = users.findByEmailIgnoreCase(email)
        .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "User not found"));
    if (!user.isActive()) {
      throw new ApiException(HttpStatus.FORBIDDEN, "Account has been disabled");
    }
    if (StringUtils.hasText(user.getPasswordHash())
        && !passwordEncoder.matches(request.currentPassword(), user.getPasswordHash())) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Mật khẩu hiện tại không chính xác");
    }
    user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
    user.setTokenVersion(user.getTokenVersion() + 1);
    user.setUpdatedAt(Instant.now());
    users.save(user);
    return Map.of("message", "Đã cập nhật mật khẩu thành công");
  }

  public Map<String, String> logout(String email, String authorizationHeader) {
    User user = users.findByEmailIgnoreCase(email)
        .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "User not found"));
    if (authorizationHeader != null && authorizationHeader.startsWith("Bearer ")) {
      String token = authorizationHeader.substring(7).trim();
      Claims claims = jwtService.parseSafely(token).orElse(null);
      String jti = jwtService.extractJti(claims);
      if (revokedTokens != null && jti != null && !revokedTokens.existsById(jti)) {
        Instant expiresAt = jwtService.extractExpiration(claims);
        RevokedToken revoked = new RevokedToken();
        revoked.setJti(jti);
        revoked.setUser(user);
        revoked.setExpiresAt(expiresAt == null ? Instant.now().plusSeconds(3600) : expiresAt);
        try {
          revokedTokens.save(revoked);
        } catch (DataIntegrityViolationException ignored) {
          // Concurrent logout with the same token JTI is idempotent.
        }
      }
    }
    SecurityContextHolder.clearContext();
    return Map.of("message", "Đã đăng xuất thành công");
  }

  @Scheduled(fixedDelayString = "${app.auth.revoked-cleanup-interval-ms:3600000}")
  @Transactional
  public long purgeExpiredRevokedTokens() {
    if (revokedTokens == null) {
      return 0L;
    }
    return revokedTokens.deleteByExpiresAtBefore(Instant.now());
  }

  @Transactional
  public Map<String, String> logoutAll(String email) {
    User user = users.findByEmailIgnoreCase(email)
        .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "User not found"));
    user.setTokenVersion(user.getTokenVersion() + 1);
    user.setUpdatedAt(Instant.now());
    users.save(user);
    SecurityContextHolder.clearContext();
    return Map.of("message", "Đã đăng xuất khỏi tất cả thiết bị");
  }

  @Transactional
  public ForgotPasswordResponse forgotPassword(ForgotPasswordRequest request) {
    String normalizedEmail = normalizeEmail(request.email());
    User user = users.findByEmailIgnoreCase(normalizedEmail).orElse(null);
    String genericMessage = "Nếu email tồn tại trong hệ thống, mã đặt lại mật khẩu đã được gửi.";

    if (user == null || !user.isActive() || resetTokens == null) {
      return new ForgotPasswordResponse(genericMessage, null);
    }

    byte[] randomBytes = new byte[24];
    SECURE_RANDOM.nextBytes(randomBytes);
    String rawToken = Base64.getUrlEncoder().withoutPadding().encodeToString(randomBytes);

    long ttlMinutes = authProperties != null && authProperties.resetTokenTtlMinutes() > 0
        ? authProperties.resetTokenTtlMinutes()
        : 30L;

    PasswordResetToken tokenEntity = new PasswordResetToken();
    tokenEntity.setUser(user);
    tokenEntity.setTokenHash(sha256Hex(rawToken));
    tokenEntity.setExpiresAt(Instant.now().plusSeconds(ttlMinutes * 60L));
    resetTokens.save(tokenEntity);

    if (notificationDispatch != null) {
      notificationDispatch.sendEmail(
          user,
          user.getEmail(),
          "Đặt lại mật khẩu CityPulse",
          "Mã đặt lại mật khẩu của bạn là: token=" + rawToken
              + " (hiệu lực trong " + ttlMinutes + " phút).");
    }

    boolean mailEnabled = mailProperties != null && mailProperties.enabled();
    boolean exposeDev = authProperties != null && authProperties.exposeDevResetToken();
    String devToken = (!mailEnabled && exposeDev) ? rawToken : null;
    return new ForgotPasswordResponse(genericMessage, devToken);
  }

  @Transactional
  public Map<String, String> resetPassword(ResetPasswordRequest request) {
    if (resetTokens == null) {
      throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "Password reset is unavailable");
    }
    String tokenHash = sha256Hex(request.token().trim());
    PasswordResetToken token = resetTokens.findByTokenHash(tokenHash)
        .orElseThrow(() -> new ApiException(HttpStatus.BAD_REQUEST, "Mã đặt lại mật khẩu không hợp lệ"));
    if (token.getUsedAt() != null || Instant.now().isAfter(token.getExpiresAt())) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Mã đặt lại mật khẩu đã hết hạn hoặc đã được sử dụng");
    }
    User user = token.getUser();
    if (!user.isActive()) {
      throw new ApiException(HttpStatus.FORBIDDEN, "Account has been disabled");
    }
    user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
    user.setTokenVersion(user.getTokenVersion() + 1);
    user.setUpdatedAt(Instant.now());
    users.save(user);

    token.setUsedAt(Instant.now());
    resetTokens.save(token);
    return Map.of("message", "Đặt lại mật khẩu thành công");
  }

  private AuthResponse response(User user) {
    return new AuthResponse(
        jwtService.issue(user),
        user.getId(),
        user.getFullName(),
        user.getEmail(),
        user.getRole(),
        user.getPhone(),
        user.getAvatarUrl(),
        user.getCivicXp());
  }

  private User createSocialUser(SocialProfile profile) {
    User user = new User();
    user.setFullName(profile.fullName().trim());
    user.setEmail(normalizeEmail(profile.email()));
    user.setAuthProvider(profile.provider());
    user.setProviderSubject(profile.subject());
    user.setAvatarUrl(profile.avatarUrl());
    user.setActive(true);
    return users.save(user);
  }

  private User linkSocialAccount(User user, SocialProfile profile) {
    if (!user.isActive()) {
      throw new ApiException(HttpStatus.FORBIDDEN, "Account has been disabled");
    }
    AuthProvider existingProvider = user.getAuthProvider();
    if (existingProvider != null
        && (existingProvider != profile.provider() || !profile.subject().equals(user.getProviderSubject()))) {
      throw new ApiException(
          HttpStatus.CONFLICT,
          "This email is already linked to another social sign-in method");
    }

    user.setFullName(profile.fullName().trim());
    user.setAuthProvider(profile.provider());
    user.setProviderSubject(profile.subject());
    user.setAvatarUrl(profile.avatarUrl());
    user.setUpdatedAt(Instant.now());
    return users.save(user);
  }

  private String normalizeEmail(String email) {
    return email.trim().toLowerCase();
  }

  private String normalizeNullable(String value) {
    if (value == null) {
      return null;
    }
    String trimmed = value.trim();
    return trimmed.isEmpty() ? null : trimmed;
  }

  private String sha256Hex(String value) {
    try {
      MessageDigest digest = MessageDigest.getInstance("SHA-256");
      byte[] hash = digest.digest(value.getBytes(StandardCharsets.UTF_8));
      return HexFormat.of().formatHex(hash);
    } catch (NoSuchAlgorithmException ex) {
      throw new IllegalStateException("SHA-256 unavailable", ex);
    }
  }
}
