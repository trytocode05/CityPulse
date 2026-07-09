package com.citypulse.comments;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record CommentResponse(
    UUID id,
    UUID authorId,
    String authorName,
    String authorAvatarUrl,
    UUID parentCommentId,
    String body,
    Instant createdAt,
    List<CommentAttachmentResponse> attachments,
    List<CommentReactionSummaryResponse> reactions) {
  static CommentResponse from(
      Comment comment,
      List<CommentAttachmentResponse> attachments,
      List<CommentReactionSummaryResponse> reactions) {
    return new CommentResponse(
        comment.getId(),
        comment.getAuthor().getId(),
        comment.getAuthor().getFullName(),
        comment.getAuthor().getAvatarUrl(),
        comment.getParentComment() == null ? null : comment.getParentComment().getId(),
        comment.getBody(),
        comment.getCreatedAt(),
        attachments,
        reactions);
  }
}
