package com.citypulse.votes;

import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface VoteRepository extends JpaRepository<Vote, UUID> {
  boolean existsByIncidentIdAndUserEmailIgnoreCase(UUID incidentId, String email);

  long countByIncidentId(UUID incidentId);

  long countByUserId(UUID userId);
}
