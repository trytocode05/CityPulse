package com.citypulse.auth;

import jakarta.validation.Valid;
import java.security.Principal;
import java.util.Map;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
  private final AuthService authService;

  public AuthController(AuthService authService) {
    this.authService = authService;
  }

  @PostMapping("/register")
  AuthResponse register(@Valid @RequestBody RegisterRequest request) {
    return authService.register(request);
  }

  @PostMapping("/login")
  AuthResponse login(@Valid @RequestBody LoginRequest request) {
    return authService.login(request);
  }

  @PostMapping("/social")
  AuthResponse socialLogin(@Valid @RequestBody SocialLoginRequest request) {
    return authService.socialLogin(request);
  }

  @GetMapping("/me")
  AuthResponse me(Principal principal) {
    return authService.me(principal.getName());
  }

  @PutMapping("/profile")
  AuthResponse updateProfile(@Valid @RequestBody UpdateProfileRequest request, Principal principal) {
    return authService.updateProfile(principal.getName(), request);
  }

  @PostMapping(path = "/profile/avatar", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  AuthResponse uploadAvatar(@RequestParam("file") MultipartFile file, Principal principal) {
    return authService.updateAvatar(principal.getName(), file);
  }

  @PostMapping("/change-password")
  Map<String, String> changePassword(@Valid @RequestBody ChangePasswordRequest request, Principal principal) {
    return authService.changePassword(principal.getName(), request);
  }

  @PostMapping("/forgot-password")
  ForgotPasswordResponse forgotPassword(@Valid @RequestBody ForgotPasswordRequest request) {
    return authService.forgotPassword(request);
  }

  @PostMapping("/reset-password")
  Map<String, String> resetPassword(@Valid @RequestBody ResetPasswordRequest request) {
    return authService.resetPassword(request);
  }

  @PostMapping("/logout")
  Map<String, String> logout(
      @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorizationHeader,
      Principal principal) {
    return authService.logout(principal.getName(), authorizationHeader);
  }

  @PostMapping("/logout-all")
  Map<String, String> logoutAll(Principal principal) {
    return authService.logoutAll(principal.getName());
  }
}
