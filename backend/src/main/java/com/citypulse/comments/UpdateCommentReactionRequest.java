package com.citypulse.comments;

import jakarta.validation.constraints.NotNull;

public record UpdateCommentReactionRequest(@NotNull CommentReactionType reactionType) {
}
