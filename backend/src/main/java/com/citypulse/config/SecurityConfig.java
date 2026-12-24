package com.citypulse.config;

import com.citypulse.common.ErrorResponse;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.util.StringUtils;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

@Configuration
@EnableMethodSecurity
@EnableConfigurationProperties(RateLimitProperties.class)
public class SecurityConfig {
  @Bean
  SecurityFilterChain securityFilterChain(
      HttpSecurity http,
      JwtAuthenticationFilter jwtFilter,
      RateLimitingFilter rateLimitingFilter,
      ObjectMapper objectMapper) throws Exception {
    return http
        .csrf(csrf -> csrf.disable())
        .cors(cors -> {})
        .headers(headers -> headers
            .contentSecurityPolicy(csp -> csp.policyDirectives("default-src 'self'"))
            .frameOptions(frame -> frame.sameOrigin()))
        .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .exceptionHandling(ex -> ex
            .authenticationEntryPoint((request, response, authException) ->
                writeErrorResponse(
                    response,
                    request,
                    HttpStatus.UNAUTHORIZED,
                    "Yêu cầu đăng nhập để tiếp tục",
                    objectMapper))
            .accessDeniedHandler((request, response, accessDeniedException) ->
                writeErrorResponse(
                    response,
                    request,
                    HttpStatus.FORBIDDEN,
                    "Bạn không có quyền truy cập tài nguyên này",
                    objectMapper)))
        .authorizeHttpRequests(auth -> auth
            .requestMatchers(
                "/api/auth/register",
                "/api/auth/login",
                "/api/auth/social",
                "/api/auth/forgot-password",
                "/api/auth/reset-password",
                "/actuator/health")
            .permitAll()
            .requestMatchers(HttpMethod.GET, "/api/geocoding/**").permitAll()
            .requestMatchers(HttpMethod.GET, "/uploads/**").permitAll()
            .requestMatchers(HttpMethod.GET, "/api/realtime/incidents", "/api/events/stream").permitAll()
            .requestMatchers(HttpMethod.GET, "/api/gamification/leaderboard").permitAll()
            .requestMatchers(HttpMethod.GET, "/api/incidents/mine", "/api/incidents/watched").authenticated()
            .requestMatchers("/api/incidents/*/watch", "/api/incidents/*/watch-status").authenticated()
            .requestMatchers("/api/watch-areas/**").authenticated()
            .requestMatchers(
                HttpMethod.GET,
                "/api/incidents",
                "/api/incidents/civic-insights",
                "/api/incidents/nearby",
                "/api/incidents/heatmap",
                "/api/incidents/duplicates",
                "/api/incidents/*",
                "/api/incidents/*/comments",
                "/api/incidents/*/history")
            .permitAll()
            .requestMatchers(HttpMethod.GET, "/api/admin/users/assignable")
            .hasAnyRole("MODERATOR", "OFFICIAL", "ADMIN")
            .requestMatchers(HttpMethod.GET, "/api/admin/users", "/api/admin/outbox")
            .hasRole("ADMIN")
            .requestMatchers(HttpMethod.PATCH, "/api/admin/users/*/role", "/api/admin/users/*/active")
            .hasRole("ADMIN")
            .requestMatchers("/api/admin/incidents/**", "/api/admin/priority-areas", "/api/admin/audit-logs")
            .hasAnyRole("MODERATOR", "OFFICIAL", "ADMIN")
            .requestMatchers("/api/admin/**").hasRole("ADMIN")
            .requestMatchers("/api/dashboard/**").hasAnyRole("MODERATOR", "OFFICIAL", "ADMIN")
            .anyRequest().authenticated())
        .addFilterBefore(rateLimitingFilter, UsernamePasswordAuthenticationFilter.class)
        .addFilterBefore(jwtFilter, UsernamePasswordAuthenticationFilter.class)
        .build();
  }

  private void writeErrorResponse(
      HttpServletResponse response,
      HttpServletRequest request,
      HttpStatus status,
      String message,
      ObjectMapper objectMapper) throws IOException {
    ErrorResponse payload = new ErrorResponse(
        Instant.now(),
        status.value(),
        status.getReasonPhrase(),
        message,
        request.getRequestURI());
    response.setStatus(status.value());
    response.setCharacterEncoding(StandardCharsets.UTF_8.name());
    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
    objectMapper.writeValue(response.getWriter(), payload);
  }

  @Bean
  PasswordEncoder passwordEncoder() {
    return new BCryptPasswordEncoder();
  }

  @Bean
  CorsConfigurationSource corsConfigurationSource(
      @Value("${app.cors.allowed-origins}") String allowedOrigins) {
    List<String> origins = Arrays.stream(allowedOrigins.split(","))
        .map(String::trim)
        .filter(StringUtils::hasText)
        .toList();

    CorsConfiguration config = new CorsConfiguration();
    config.setAllowedOrigins(origins.isEmpty()
        ? List.of(
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "http://localhost:3001",
            "http://127.0.0.1:3001")
        : origins);
    config.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
    config.setAllowedHeaders(List.of("Authorization", "Content-Type", "Accept", "Origin"));
    config.setAllowCredentials(true);
    UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
    source.registerCorsConfiguration("/**", config);
    return source;
  }
}
