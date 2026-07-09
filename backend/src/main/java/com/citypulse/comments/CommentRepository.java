package com.citypulse.comments;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CommentRepository extends JpaRepository<Comment, UUID> {
  @EntityGraph(attributePaths = {"author", "parentComment", "incident"})
  List<Comment> findByIncidentIdOrderByCreatedAtAsc(UUID incidentId);

  @Override
  @EntityGraph(attributePaths = {"author", "parentComment", "incident"})
  java.util.Optional<Comment> findById(UUID id);

  long countByIncidentId(UUID incidentId);
}
