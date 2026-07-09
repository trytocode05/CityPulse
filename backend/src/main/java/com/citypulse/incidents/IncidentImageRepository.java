package com.citypulse.incidents;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface IncidentImageRepository extends JpaRepository<IncidentImage, UUID> {
  List<IncidentImage> findByIncidentIdOrderByDisplayOrderAscCreatedAtAsc(UUID incidentId);
}
