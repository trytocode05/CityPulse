package com.citypulse.comments;

import com.citypulse.common.ApiException;
import com.citypulse.gamification.GamificationService;
import com.citypulse.incidents.Incident;
import com.citypulse.incidents.IncidentRepository;
import com.citypulse.incidents.IncidentService;
import com.citypulse.media.MediaStorageService;
import com.citypulse.media.StoredMedia;
import com.citypulse.notifications.NotificationService;
import com.citypulse.notifications.NotificationType;
import com.citypulse.realtime.IncidentRealtimeService;
import com.citypulse.users.User;
import com.citypulse.users.UserRepository;
import java.util.ArrayList;
import java.util.Collection;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

@Service
public class CommentService {
  private static final Logger log = LoggerFactory.getLogger(CommentService.class);

  private final CommentRepository comments;
  private final CommentAttachmentRepository attachments;
  private final CommentReactionRepository reactions;
  private final IncidentRepository incidents;
  private final UserRepository users;
  private final NotificationService notifications;
  private final IncidentService incidentService;
  private final MediaStorageService mediaStorageService;
  private final GamificationService gamificationService;
  private final IncidentRealtimeService realtimeService;

  public CommentService(
      CommentRepository comments,
      CommentAttachmentRepository attachments,
      CommentReactionRepository reactions,
      IncidentRepository incidents,
      UserRepository users,
      NotificationService notifications,
      IncidentService incidentService,
      MediaStorageService mediaStorageService) {
    this(
        comments,
        attachments,
        reactions,
        incidents,
        users,
        notifications,
        incidentService,
        mediaStorageService,
        null,
        null);
  }

  @Autowired
  public CommentService(
      CommentRepository comments,
      CommentAttachmentRepository attachments,
      CommentReactionRepository reactions,
      IncidentRepository incidents,
      UserRepository users,
      NotificationService notifications,
      IncidentService incidentService,
      MediaStorageService mediaStorageService,
      GamificationService gamificationService,
      IncidentRealtimeService realtimeService) {
    this.comments = comments;
    this.attachments = attachments;
    this.reactions = reactions;
    this.incidents = incidents;
    this.users = users;
    this.notifications = notifications;
    this.incidentService = incidentService;
    this.mediaStorageService = mediaStorageService;
    this.gamificationService = gamificationService;
    this.realtimeService = realtimeService;
  }

  @Transactional(readOnly = true)
  public List<CommentResponse> list(UUID incidentId, String currentUserEmail) {
    incidents.findById(incidentId)
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Incident not found"));

    List<Comment> incidentComments = comments.findByIncidentIdOrderByCreatedAtAsc(incidentId);
    return toResponses(incidentComments, currentUserEmail);
  }

  @Transactional
  public CommentResponse create(
      UUID incidentId,
      String body,
      UUID parentCommentId,
      String icon,
      List<MultipartFile> images,
      String authorEmail) {
    Incident incident = incidents.findById(incidentId)
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Incident not found"));
    User author = users.findByEmailIgnoreCase(authorEmail)
        .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "User not found"));
    Comment parentComment = resolveParentComment(incidentId, parentCommentId);
    String normalizedBody = normalizeBody(body);
    String normalizedIcon = normalizeIcon(icon);
    List<MultipartFile> safeImages = images == null ? List.of() : images.stream()
        .filter(image -> image != null && !image.isEmpty())
        .toList();

    if (normalizedBody == null && normalizedIcon == null && safeImages.isEmpty()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Comment must include text, an icon, or at least one image");
    }

    Comment comment = new Comment();
    comment.setIncident(incident);
    comment.setAuthor(author);
    comment.setParentComment(parentComment);
    comment.setBody(normalizedBody);
    comments.save(comment);

    saveAttachments(comment, normalizedIcon, safeImages);

    notifications.notifyReporter(
        incident,
        NotificationType.INCIDENT_COMMENTED,
        "New comment on your report",
        author.getFullName() + " commented on: " + incident.getTitle(),
        authorEmail);

    if (parentComment != null
        && parentComment.getAuthor() != null
        && !parentComment.getAuthor().getId().equals(author.getId())
        && !parentComment.getAuthor().getId().equals(incident.getReporter().getId())) {
      notifications.notifyUser(
          parentComment.getAuthor(),
          incident,
          NotificationType.INCIDENT_COMMENTED,
          "New reply to your comment",
          author.getFullName() + " replied to your comment on: " + incident.getTitle());
    }

    if (gamificationService != null) {
      gamificationService.awardXp(author, incident, "COMMENT_CREATED", GamificationService.XP_COMMENT_CREATED,
          "Đóng góp bình luận sự cố");
    }

    incidentService.publishIncidentChanged(incidentId);
    CommentResponse created = toResponses(List.of(comment), authorEmail).getFirst();
    if (realtimeService != null) {
      realtimeService.publishCommentCreated(incidentId, created);
    }
    return created;
  }

  @Transactional
  public List<CommentReactionSummaryResponse> updateReaction(
      UUID incidentId,
      UUID commentId,
      CommentReactionType reactionType,
      String userEmail) {
    Comment comment = comments.findById(commentId)
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Comment not found"));
    if (!comment.getIncident().getId().equals(incidentId)) {
      throw new ApiException(HttpStatus.NOT_FOUND, "Comment not found in this incident");
    }

    User user = users.findByEmailIgnoreCase(userEmail)
        .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "User not found"));
    CommentReaction existing = reactions.findByCommentIdAndUserId(commentId, user.getId()).orElse(null);

    if (existing != null && existing.getReactionType() == reactionType) {
      reactions.delete(existing);
    } else {
      if (existing == null) {
        existing = new CommentReaction();
        existing.setComment(comment);
        existing.setUser(user);
      }
      existing.setReactionType(reactionType);
      reactions.save(existing);
    }

    return buildReactionSummaries(
        List.of(commentId),
        user.getId()).getOrDefault(commentId, List.of());
  }

  private Comment resolveParentComment(UUID incidentId, UUID parentCommentId) {
    if (parentCommentId == null) {
      return null;
    }

    Comment parentComment = comments.findById(parentCommentId)
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Parent comment not found"));
    if (!parentComment.getIncident().getId().equals(incidentId)) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Parent comment belongs to another incident");
    }
    return parentComment;
  }

  private void saveAttachments(Comment comment, String icon, List<MultipartFile> images) {
    List<CommentAttachment> records = new ArrayList<>();

    if (icon != null) {
      CommentAttachment iconAttachment = new CommentAttachment();
      iconAttachment.setComment(comment);
      iconAttachment.setType(CommentAttachmentType.ICON);
      iconAttachment.setIcon(icon);
      iconAttachment.setSizeBytes(icon.length());
      iconAttachment.setDisplayOrder(0);
      records.add(iconAttachment);
    }

    for (int index = 0; index < images.size(); index++) {
      MultipartFile image = images.get(index);
      StoredMedia stored = mediaStorageService.storeCommentImage(comment.getIncident().getId(), comment.getId(), image);
      CommentAttachment attachment = new CommentAttachment();
      attachment.setComment(comment);
      attachment.setType(CommentAttachmentType.IMAGE);
      attachment.setMediaUrl(stored.imageUrl());
      attachment.setOriginalFilename(stored.originalFilename());
      attachment.setContentType(stored.contentType());
      attachment.setSizeBytes(stored.sizeBytes());
      attachment.setDisplayOrder(index + (icon == null ? 0 : 1));
      records.add(attachment);
    }

    if (!records.isEmpty()) {
      attachments.saveAll(records);
    }
  }

  private List<CommentResponse> toResponses(List<Comment> sourceComments, String currentUserEmail) {
    if (sourceComments.isEmpty()) {
      return List.of();
    }

    List<UUID> commentIds = sourceComments.stream().map(Comment::getId).toList();
    Map<UUID, List<CommentAttachmentResponse>> attachmentMap = loadAttachmentMap(commentIds);

    UUID currentUserId = currentUserEmail == null
        ? null
        : users.findByEmailIgnoreCase(currentUserEmail).map(User::getId).orElse(null);
    Map<UUID, List<CommentReactionSummaryResponse>> reactionMap = loadReactionMap(commentIds, currentUserId);

    return sourceComments.stream()
        .map(comment -> CommentResponse.from(
            comment,
            attachmentMap.getOrDefault(comment.getId(), List.of()),
            reactionMap.getOrDefault(comment.getId(), List.of())))
        .toList();
  }

  private Map<UUID, List<CommentAttachmentResponse>> loadAttachmentMap(Collection<UUID> commentIds) {
    try {
      return attachments.findByCommentIdInOrderByDisplayOrderAscCreatedAtAsc(commentIds)
          .stream()
          .collect(java.util.stream.Collectors.groupingBy(
              attachment -> attachment.getComment().getId(),
              java.util.LinkedHashMap::new,
              java.util.stream.Collectors.mapping(CommentAttachmentResponse::from, java.util.stream.Collectors.toList())));
    } catch (DataAccessException exception) {
      log.warn("Comment attachments are unavailable; returning comments without attachments", exception);
      return Map.of();
    }
  }

  private Map<UUID, List<CommentReactionSummaryResponse>> loadReactionMap(
      Collection<UUID> commentIds,
      UUID currentUserId) {
    try {
      return buildReactionSummaries(commentIds, currentUserId);
    } catch (DataAccessException exception) {
      log.warn("Comment reactions are unavailable; returning comments without reactions", exception);
      return Map.of();
    }
  }

  private Map<UUID, List<CommentReactionSummaryResponse>> buildReactionSummaries(
      Collection<UUID> commentIds,
      UUID currentUserId) {
    if (commentIds.isEmpty()) {
      return Map.of();
    }

    Map<UUID, EnumMap<CommentReactionType, ReactionAggregate>> grouped = new java.util.LinkedHashMap<>();
    for (CommentReaction reaction : reactions.findByCommentIdIn(commentIds)) {
      EnumMap<CommentReactionType, ReactionAggregate> perComment = grouped.computeIfAbsent(
          reaction.getComment().getId(),
          ignored -> new EnumMap<>(CommentReactionType.class));
      ReactionAggregate aggregate = perComment.computeIfAbsent(
          reaction.getReactionType(),
          ignored -> new ReactionAggregate());
      aggregate.count++;
      if (currentUserId != null && reaction.getUser().getId().equals(currentUserId)) {
        aggregate.reactedByCurrentUser = true;
      }
    }

    Map<UUID, List<CommentReactionSummaryResponse>> result = new java.util.LinkedHashMap<>();
    grouped.forEach((commentId, perType) -> result.put(
        commentId,
        perType.entrySet().stream()
            .map(entry -> new CommentReactionSummaryResponse(
                entry.getKey(),
                entry.getValue().count,
                entry.getValue().reactedByCurrentUser))
            .toList()));
    return result;
  }

  private String normalizeBody(String body) {
    if (body == null) {
      return null;
    }
    String trimmed = body.trim();
    return trimmed.isEmpty() ? null : trimmed;
  }

  private String normalizeIcon(String icon) {
    if (icon == null) {
      return null;
    }
    String trimmed = icon.trim();
    return trimmed.isEmpty() ? null : trimmed;
  }

  private static final class ReactionAggregate {
    private long count;
    private boolean reactedByCurrentUser;
  }
}
