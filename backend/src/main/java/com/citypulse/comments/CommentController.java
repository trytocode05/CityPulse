package com.citypulse.comments;

import com.citypulse.common.ApiException;
import jakarta.validation.Valid;
import java.security.Principal;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/incidents/{incidentId}/comments")
public class CommentController {
  private final CommentService commentService;

  public CommentController(CommentService commentService) {
    this.commentService = commentService;
  }

  @GetMapping
  List<CommentResponse> list(@PathVariable UUID incidentId, Principal principal) {
    return commentService.list(incidentId, principal == null ? null : principal.getName());
  }

  @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
  CommentResponse create(
      @PathVariable UUID incidentId,
      @Valid @RequestBody CreateCommentRequest request,
      Principal principal) {
    return commentService.create(
        incidentId,
        request.body(),
        request.parentCommentId(),
        request.icon(),
        List.of(),
        requirePrincipal(principal));
  }

  @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  CommentResponse createWithAttachments(
      @PathVariable UUID incidentId,
      @RequestParam(required = false) String body,
      @RequestParam(required = false) UUID parentCommentId,
      @RequestParam(required = false) String icon,
      @RequestParam(required = false) List<MultipartFile> images,
      Principal principal) {
    return commentService.create(
        incidentId,
        body,
        parentCommentId,
        icon,
        images,
        requirePrincipal(principal));
  }

  @PostMapping("/{commentId}/reactions")
  List<CommentReactionSummaryResponse> updateReaction(
      @PathVariable UUID incidentId,
      @PathVariable UUID commentId,
      @Valid @RequestBody UpdateCommentReactionRequest request,
      Principal principal) {
    return commentService.updateReaction(
        incidentId,
        commentId,
        request.reactionType(),
        requirePrincipal(principal));
  }

  private String requirePrincipal(Principal principal) {
    if (principal == null || principal.getName() == null || principal.getName().isBlank()) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, "Please sign in before commenting");
    }
    return principal.getName();
  }
}
