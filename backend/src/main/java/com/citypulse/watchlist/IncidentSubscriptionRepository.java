package com.citypulse.watchlist;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface IncidentSubscriptionRepository extends JpaRepository<IncidentSubscription, UUID> {
  boolean existsByIncidentIdAndUserId(UUID incidentId, UUID userId);

  Optional<IncidentSubscription> findByIncidentIdAndUserId(UUID incidentId, UUID userId);

  long countByIncidentId(UUID incidentId);

  @Query("""
      select s from IncidentSubscription s
      join fetch s.incident i
      where lower(s.user.email) = lower(:email)
      order by s.createdAt desc
      """)
  List<IncidentSubscription> findByUserEmailOrderByCreatedAtDesc(@Param("email") String email);

  @Query("""
      select s from IncidentSubscription s
      join fetch s.user u
      where s.incident.id = :incidentId
      """)
  List<IncidentSubscription> findByIncidentIdWithUser(@Param("incidentId") UUID incidentId);
}
