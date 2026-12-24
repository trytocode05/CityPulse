package com.citypulse.config;

import com.citypulse.users.User;
import java.security.Principal;
import java.util.Objects;

public final class AppUserPrincipal implements Principal {
  private final User user;

  public AppUserPrincipal(User user) {
    this.user = Objects.requireNonNull(user, "user must not be null");
  }

  public User getUser() {
    return user;
  }

  @Override
  public String getName() {
    return user.getEmail();
  }

  @Override
  public String toString() {
    return user.getEmail();
  }
}
