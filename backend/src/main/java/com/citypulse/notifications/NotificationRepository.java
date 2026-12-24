package com.citypulse.notifications;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface NotificationRepository extends JpaRepository<Notification, UUID> {
  List<Notification> findByUserEmailIgnoreCaseOrderByCreatedAtDesc(String email, Pageable pageable);

  long countByUserEmailIgnoreCaseAndReadAtIsNull(String email);

  Optional<Notification> findByIdAndUserEmailIgnoreCase(UUID id, String email);

  @Modifying
  @Query("""
      update Notification n
      set n.readAt = :readAt
      where lower(n.user.email) = lower(:email) and n.readAt is null
      """)
  int markAllReadByUserEmail(@Param("email") String email, @Param("readAt") Instant readAt);
}
