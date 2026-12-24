package com.citypulse.gamification;

import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CivicXpEventRepository extends JpaRepository<CivicXpEvent, UUID> {
  long countByUserIdAndAction(UUID userId, String action);

  List<CivicXpEvent> findByUserIdOrderByCreatedAtDesc(UUID userId, Pageable pageable);
}
