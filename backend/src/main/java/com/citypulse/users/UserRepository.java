package com.citypulse.users;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

public interface UserRepository extends JpaRepository<User, UUID> {
  Optional<User> findByEmailIgnoreCase(String email);

  Optional<User> findByAuthProviderAndProviderSubject(AuthProvider authProvider, String providerSubject);

  boolean existsByEmailIgnoreCase(String email);

  List<User> findByRoleInOrderByFullNameAsc(List<Role> roles);

  List<User> findByRoleInAndActiveTrueOrderByFullNameAsc(List<Role> roles);

  List<User> findByActiveTrueOrderByCivicXpDescCreatedAtAsc(Pageable pageable);
}
