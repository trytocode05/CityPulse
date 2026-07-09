package com.citypulse.config;

import com.citypulse.users.Role;
import com.citypulse.users.User;
import com.citypulse.users.UserRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

@Component
public class AdminSeeder implements ApplicationRunner {
  private final UserRepository users;
  private final PasswordEncoder passwordEncoder;
  private final String email;
  private final String password;
  private final String fullName;

  public AdminSeeder(
      UserRepository users,
      PasswordEncoder passwordEncoder,
      @Value("${app.seed-admin.email}") String email,
      @Value("${app.seed-admin.password}") String password,
      @Value("${app.seed-admin.full-name}") String fullName) {
    this.users = users;
    this.passwordEncoder = passwordEncoder;
    this.email = email;
    this.password = password;
    this.fullName = fullName;
  }

  @Override
  @Transactional
  public void run(ApplicationArguments args) {
    if (!StringUtils.hasText(email) || !StringUtils.hasText(password)) {
      return;
    }
    if (users.existsByEmailIgnoreCase(email)) {
      return;
    }

    User admin = new User();
    admin.setFullName(fullName);
    admin.setEmail(email.toLowerCase());
    admin.setPasswordHash(passwordEncoder.encode(password));
    admin.setRole(Role.ADMIN);
    users.save(admin);
  }
}
