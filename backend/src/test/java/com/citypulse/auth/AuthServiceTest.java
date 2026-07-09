package com.citypulse.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.citypulse.common.ApiException;
import com.citypulse.users.Role;
import com.citypulse.users.User;
import com.citypulse.users.UserRepository;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {
  @Mock
  private UserRepository users;

  @Mock
  private PasswordEncoder passwordEncoder;

  @Mock
  private JwtService jwtService;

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

  private User user(String email) {
    User user = new User();
    user.setFullName("City User");
    user.setEmail(email);
    user.setPasswordHash("hashed-password");
    user.setRole(Role.CITIZEN);
    return user;
  }
}
