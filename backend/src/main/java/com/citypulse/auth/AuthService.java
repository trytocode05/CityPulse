package com.citypulse.auth;

import com.citypulse.common.ApiException;
import com.citypulse.users.AuthProvider;
import com.citypulse.users.User;
import com.citypulse.users.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {
  private final UserRepository users;
  private final PasswordEncoder passwordEncoder;
  private final JwtService jwtService;
  private final SocialAuthService socialAuthService;

  public AuthService(
      UserRepository users,
      PasswordEncoder passwordEncoder,
      JwtService jwtService,
      SocialAuthService socialAuthService) {
    this.users = users;
    this.passwordEncoder = passwordEncoder;
    this.jwtService = jwtService;
    this.socialAuthService = socialAuthService;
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
    users.save(user);
    return response(user);
  }

  public AuthResponse login(LoginRequest request) {
    String normalizedEmail = normalizeEmail(request.email());
    User user = users.findByEmailIgnoreCase(normalizedEmail)
        .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "Invalid email or password"));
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

    return response(user);
  }

  public AuthResponse me(String email) {
    User user = users.findByEmailIgnoreCase(email)
        .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "User not found"));
    return response(user);
  }

  private AuthResponse response(User user) {
    return new AuthResponse(jwtService.issue(user), user.getId(), user.getFullName(), user.getEmail(), user.getRole());
  }

  private User createSocialUser(SocialProfile profile) {
    User user = new User();
    user.setFullName(profile.fullName().trim());
    user.setEmail(normalizeEmail(profile.email()));
    user.setAuthProvider(profile.provider());
    user.setProviderSubject(profile.subject());
    user.setAvatarUrl(profile.avatarUrl());
    return users.save(user);
  }

  private User linkSocialAccount(User user, SocialProfile profile) {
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
    return users.save(user);
  }

  private String normalizeEmail(String email) {
    return email.trim().toLowerCase();
  }
}
