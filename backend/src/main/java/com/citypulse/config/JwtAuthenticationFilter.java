package com.citypulse.config;

import com.citypulse.auth.JwtService;
import com.citypulse.auth.RevokedTokenRepository;
import com.citypulse.users.User;
import com.citypulse.users.UserRepository;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {
  private final JwtService jwtService;
  private final UserRepository users;
  private final RevokedTokenRepository revokedTokens;

  public JwtAuthenticationFilter(JwtService jwtService, UserRepository users) {
    this(jwtService, users, (RevokedTokenRepository) null);
  }

  public JwtAuthenticationFilter(
      JwtService jwtService,
      UserRepository users,
      RevokedTokenRepository revokedTokens) {
    this.jwtService = jwtService;
    this.users = users;
    this.revokedTokens = revokedTokens;
  }

  @Autowired
  public JwtAuthenticationFilter(
      JwtService jwtService,
      UserRepository users,
      ObjectProvider<RevokedTokenRepository> revokedTokensProvider) {
    this(jwtService, users, revokedTokensProvider == null ? null : revokedTokensProvider.getIfAvailable());
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request,
      HttpServletResponse response,
      FilterChain filterChain) throws ServletException, IOException {
    String header = request.getHeader("Authorization");
    if (header != null && header.startsWith("Bearer ")) {
      authenticate(header.substring(7));
    }
    filterChain.doFilter(request, response);
  }

  private void authenticate(String token) {
    try {
      Claims claims = jwtService.parse(token);
      String jti = jwtService.extractJti(claims);
      if (jti == null || (revokedTokens != null && revokedTokens.existsById(jti))) {
        SecurityContextHolder.clearContext();
        return;
      }
      Integer tokenVersion = jwtService.extractTokenVersion(claims);
      String email = claims.getSubject();
      if (tokenVersion == null || email == null || email.isBlank()) {
        SecurityContextHolder.clearContext();
        return;
      }
      users.findByEmailIgnoreCase(email).ifPresentOrElse(
          user -> setAuthenticationIfValid(user, tokenVersion),
          SecurityContextHolder::clearContext);
    } catch (JwtException | IllegalArgumentException ignored) {
      SecurityContextHolder.clearContext();
    }
  }

  private void setAuthenticationIfValid(User user, int tokenVersion) {
    if (!user.isActive() || user.getTokenVersion() != tokenVersion) {
      SecurityContextHolder.clearContext();
      return;
    }
    var authorities = List.of(new SimpleGrantedAuthority("ROLE_" + user.getRole().name()));
    SecurityContextHolder.getContext().setAuthentication(
        new UsernamePasswordAuthenticationToken(new AppUserPrincipal(user), null, authorities));
  }
}
