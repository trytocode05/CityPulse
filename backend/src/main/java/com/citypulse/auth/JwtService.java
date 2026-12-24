package com.citypulse.auth;

import com.citypulse.common.ApiException;
import com.citypulse.users.User;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.Optional;
import java.util.UUID;
import javax.crypto.SecretKey;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
public class JwtService {
  private static final int MIN_SECRET_BYTES = 32;
  private final SecretKey key;
  private final long expirationMinutes;

  public JwtService(
      @Value("${app.jwt.secret}") String secret,
      @Value("${app.jwt.expiration-minutes}") long expirationMinutes) {
    byte[] secretBytes = secret.getBytes(StandardCharsets.UTF_8);
    if (secretBytes.length < MIN_SECRET_BYTES) {
      throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "JWT secret must be at least 32 bytes long");
    }
    if (expirationMinutes <= 0) {
      throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "JWT expiration must be greater than zero");
    }
    this.key = Keys.hmacShaKeyFor(secretBytes);
    this.expirationMinutes = expirationMinutes;
  }

  public String issue(User user) {
    Instant now = Instant.now();
    return Jwts.builder()
        .id(UUID.randomUUID().toString())
        .subject(user.getEmail())
        .claim("uid", user.getId() == null ? null : user.getId().toString())
        .claim("role", user.getRole().name())
        .claim("tv", user.getTokenVersion())
        .issuedAt(Date.from(now))
        .expiration(Date.from(now.plusSeconds(expirationMinutes * 60)))
        .signWith(key)
        .compact();
  }

  public Claims parse(String token) {
    return Jwts.parser().verifyWith(key).build().parseSignedClaims(token).getPayload();
  }

  public Optional<Claims> parseSafely(String token) {
    if (token == null || token.isBlank()) {
      return Optional.empty();
    }
    try {
      return Optional.of(parse(token));
    } catch (JwtException | IllegalArgumentException ex) {
      return Optional.empty();
    }
  }

  public String extractJti(Claims claims) {
    if (claims == null) {
      return null;
    }
    String jti = claims.getId();
    return jti == null || jti.isBlank() ? null : jti;
  }

  public Integer extractTokenVersion(Claims claims) {
    if (claims == null) {
      return null;
    }
    Object raw = claims.get("tv");
    if (raw instanceof Number number) {
      return number.intValue();
    }
    if (raw instanceof String str) {
      try {
        return Integer.parseInt(str);
      } catch (NumberFormatException ignored) {
        return null;
      }
    }
    return null;
  }

  public Instant extractExpiration(Claims claims) {
    if (claims == null || claims.getExpiration() == null) {
      return null;
    }
    return claims.getExpiration().toInstant();
  }
}
