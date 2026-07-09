package com.citypulse.comments;

public record CommentReactionSummaryResponse(
    CommentReactionType reactionType,
    long count,
    boolean reactedByCurrentUser) {
}
