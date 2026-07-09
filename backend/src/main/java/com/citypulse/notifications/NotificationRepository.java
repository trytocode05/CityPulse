package com.citypulse.notifications;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

public interface NotificationRepository extends JpaRepository<Notification, UUID> {
  List<Notification> findByUserEmailIgnoreCaseOrderByCreatedAtDesc(String email, Pageable pageable);

  long countByUserEmailIgnoreCaseAndReadAtIsNull(String email);

  Optional<Notification> findByIdAndUserEmailIgnoreCase(UUID id, String email);
}
