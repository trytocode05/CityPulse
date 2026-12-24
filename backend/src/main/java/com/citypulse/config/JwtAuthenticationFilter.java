package com.citypulse.config;

import com.citypulse.auth.JwtService;
import com.citypulse.users.User;
import com.citypulse.users.UserRepository;
import io.jsonwebtoken.JwtException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {
  private final JwtService jwtService;
  private final UserRepository users;

  public JwtAuthenticationFilter(JwtService jwtService, UserRepository users) {
    this.jwtService = jwtService;
    this.users = users;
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
      String email = jwtService.parse(token).getSubject();
      users.findByEmailIgnoreCase(email).ifPresentOrElse(
          this::setAuthenticationIfActive,
          SecurityContextHolder::clearContext);
    } catch (JwtException | IllegalArgumentException ignored) {
      SecurityContextHolder.clearContext();
    }
  }

  private void setAuthenticationIfActive(User user) {
    if (!user.isActive()) {
      SecurityContextHolder.clearContext();
      return;
    }
    var authorities = List.of(new SimpleGrantedAuthority("ROLE_" + user.getRole().name()));
    SecurityContextHolder.getContext().setAuthentication(
        new UsernamePasswordAuthenticationToken(new AppUserPrincipal(user), null, authorities));
  }
}
