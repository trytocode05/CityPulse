package com.citypulse.comments;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CommentReactionRepository extends JpaRepository<CommentReaction, UUID> {
  @EntityGraph(attributePaths = {"user", "comment"})
  List<CommentReaction> findByCommentIdIn(Collection<UUID> commentIds);

  Optional<CommentReaction> findByCommentIdAndUserId(UUID commentId, UUID userId);
}
