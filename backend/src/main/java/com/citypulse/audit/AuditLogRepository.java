package com.citypulse.audit;

import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AuditLogRepository extends JpaRepository<AuditLog, UUID> {
  @EntityGraph(attributePaths = {"actor", "incident"})
  List<AuditLog> findByOrderByCreatedAtDesc(Pageable pageable);

  @EntityGraph(attributePaths = {"actor", "incident"})
  List<AuditLog> findByIncidentIdOrderByCreatedAtDesc(UUID incidentId, Pageable pageable);
}
