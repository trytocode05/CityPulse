package com.citypulse.users;

import com.citypulse.common.ApiException;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class UserService {
  private final UserRepository users;

  public UserService(UserRepository users) {
    this.users = users;
  }

  public List<UserSummaryResponse> list() {
    return users.findAll().stream()
        .map(UserSummaryResponse::from)
        .toList();
  }

  public List<UserSummaryResponse> listAssignableOfficials() {
    return users.findByRoleInOrderByFullNameAsc(List.of(Role.OFFICIAL, Role.ADMIN)).stream()
        .map(UserSummaryResponse::from)
        .toList();
  }

  @Transactional
  public UserSummaryResponse updateRole(UUID id, Role role) {
    User user = users.findById(id)
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "User not found"));
    user.setRole(role);
    return UserSummaryResponse.from(user);
  }
}
