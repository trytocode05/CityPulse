package com.citypulse.comments;

import java.util.UUID;

public record CommentAttachmentResponse(
    UUID id,
    CommentAttachmentType type,
    String mediaUrl,
    String icon,
    String originalFilename,
    String contentType,
    long sizeBytes) {
  static CommentAttachmentResponse from(CommentAttachment attachment) {
    return new CommentAttachmentResponse(
        attachment.getId(),
        attachment.getType(),
        attachment.getMediaUrl(),
        attachment.getIcon(),
        attachment.getOriginalFilename(),
        attachment.getContentType(),
        attachment.getSizeBytes());
  }
}
