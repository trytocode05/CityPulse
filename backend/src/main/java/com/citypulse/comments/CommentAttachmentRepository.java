package com.citypulse.comments;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CommentAttachmentRepository extends JpaRepository<CommentAttachment, UUID> {
  List<CommentAttachment> findByCommentIdInOrderByDisplayOrderAscCreatedAtAsc(Collection<UUID> commentIds);
}
