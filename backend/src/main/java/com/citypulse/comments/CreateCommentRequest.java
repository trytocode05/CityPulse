package com.citypulse.comments;

import jakarta.validation.constraints.Size;
import java.util.UUID;

public record CreateCommentRequest(
    @Size(max = 1000) String body,
    UUID parentCommentId,
    @Size(max = 32) String icon) {
}
