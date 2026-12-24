import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  addComment,
  listComments,
  resolveMediaUrl,
  verifyResolution,
  voteIncident,
  type AuthSession,
  type CommentItem,
  type Incident,
  type StatusHistoryEntry,
} from "../api/client";
import {
  DetectionImagePreview,
  parseAiDetectionsJson,
} from "../components/DetectionImagePreview";
import {
  formatCategoryLabel,
  formatDateVi,
  formatSeverityLabel,
  formatSlaCountdownVi,
  formatSlaStatusLabel,
  formatStatusLabel,
} from "../utils/localization";

export type DetailModalState = {
  incident: Incident | null;
  history: StatusHistoryEntry[];
  loading: boolean;
  error: string | null;
};

export function IncidentDetailModal({
  state,
  session,
  onClose,
  onIncidentUpdated,
}: {
  state: DetailModalState;
  session: AuthSession;
  onClose: () => void;
  onIncidentUpdated?: (incident: Incident) => void;
}) {
  const [incident, setIncident] = useState<Incident | null>(state.incident);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentsError, setCommentsError] = useState<string | null>(null);
  const [commentText, setCommentText] = useState("");
  const [submittingComment, setSubmittingComment] = useState(false);
  const [voting, setVoting] = useState(false);
  const [verifyNote, setVerifyNote] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setIncident(state.incident);
    setActionMessage(null);
    setActionError(null);
    setVerifyNote("");
  }, [state.incident]);

  useEffect(() => {
    const targetId = state.incident?.id;
    if (!targetId) {
      setComments([]);
      return;
    }

    let cancelled = false;
    setCommentsLoading(true);
    setCommentsError(null);

    listComments(targetId, session.token)
      .then((items) => {
        if (!cancelled) {
          setComments(items);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setCommentsError(
            error instanceof Error ? error.message : "Không thể tải danh sách bình luận.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setCommentsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [session.token, state.incident?.id]);

  const { beforeImages, afterImages } = useMemo(() => {
    const all = incident?.images ?? [];
    return {
      beforeImages: all.filter((img) => img.imageRole !== "AFTER_PROOF"),
      afterImages: all.filter((img) => img.imageRole === "AFTER_PROOF"),
    };
  }, [incident?.images]);

  const canVerifyResolution = useMemo(() => {
    if (!incident || incident.status !== "RESOLVED") {
      return false;
    }
    if (incident.citizenVerified === true) {
      return false;
    }
    if (session.role === "ADMIN") {
      return true;
    }
    return !incident.reporterId || incident.reporterId === session.userId;
  }, [incident, session.role, session.userId]);

  async function handleUpvote(): Promise<void> {
    if (!incident || voting) {
      return;
    }
    try {
      setVoting(true);
      setActionError(null);
      setActionMessage(null);
      const result = await voteIncident(incident.id, session.token);
      const updated: Incident = {
        ...incident,
        votes: result.votes,
        status: result.status || incident.status,
      };
      setIncident(updated);
      onIncidentUpdated?.(updated);
      setActionMessage("Đã ghi nhận lượt xác nhận / ủng hộ của bạn.");
    } catch (error: unknown) {
      setActionError(
        error instanceof Error ? error.message : "Không thể ghi nhận lượt ủng hộ lúc này.",
      );
    } finally {
      setVoting(false);
    }
  }

  async function handleAddComment(): Promise<void> {
    if (!incident || submittingComment) {
      return;
    }
    const trimmed = commentText.trim();
    if (!trimmed) {
      setActionError("Vui lòng nhập nội dung bình luận trước khi gửi.");
      return;
    }

    try {
      setSubmittingComment(true);
      setActionError(null);
      const created = await addComment(incident.id, { body: trimmed }, session.token);
      setComments((current) => [...current, created]);
      setCommentText("");
      const updated: Incident = {
        ...incident,
        comments: (incident.comments ?? 0) + 1,
      };
      setIncident(updated);
      onIncidentUpdated?.(updated);
    } catch (error: unknown) {
      setActionError(
        error instanceof Error ? error.message : "Không thể gửi bình luận lúc này.",
      );
    } finally {
      setSubmittingComment(false);
    }
  }

  async function handleVerifyResolution(confirmed: boolean): Promise<void> {
    if (!incident || verifying) {
      return;
    }

    try {
      setVerifying(true);
      setActionError(null);
      setActionMessage(null);
      const updated = await verifyResolution(
        incident.id,
        {
          confirmed,
          note: verifyNote.trim() || undefined,
        },
        session.token,
      );
      setIncident(updated);
      onIncidentUpdated?.(updated);
      setVerifyNote("");
      setActionMessage(
        confirmed
          ? "Cảm ơn bạn đã xác nhận sự cố đã được khắc phục!"
          : "Đã gửi yêu cầu mở lại sự cố để đội xử lý kiểm tra thêm.",
      );
    } catch (error: unknown) {
      setActionError(
        error instanceof Error
          ? error.message
          : "Không thể cập nhật xác minh khắc phục lúc này.",
      );
    } finally {
      setVerifying(false);
    }
  }

  return (
    <Modal
      visible={state.loading || incident !== null || state.error !== null}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.modalBackdrop}>
        <View style={styles.modalSheet}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Chi tiết sự cố</Text>
            <Pressable style={styles.ghostButton} onPress={onClose}>
              <Text style={styles.ghostButtonText}>Đóng</Text>
            </Pressable>
          </View>

          {state.loading ? <ActivityIndicator size="large" color="#0f766e" /> : null}
          {state.error ? <Banner tone="error" message={state.error} /> : null}

          {incident ? (
            <ScrollView contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
              <View style={styles.card}>
                <View style={styles.cardTop}>
                  <Text style={styles.cardTitle}>{incident.title}</Text>
                  <View style={[styles.badge, statusBadgeStyle(incident.status)]}>
                    <Text style={[styles.badgeText, statusBadgeTextStyle(incident.status)]}>
                      {formatStatusLabel(incident.status)}
                    </Text>
                  </View>
                </View>

                <Text style={styles.metaLine}>
                  {formatCategoryLabel(incident.category)} • Mức độ:{" "}
                  {formatSeverityLabel(incident.severity)} • {incident.district}
                </Text>
                <Text style={styles.helperLine}>Gửi lúc: {formatDateVi(incident.createdAt)}</Text>
                <Text style={styles.bodyText}>{incident.description}</Text>
                <Text style={styles.helperLine}>Địa chỉ: {incident.address}</Text>

                <View style={styles.slaBox}>
                  <Text style={styles.slaTitle}>
                    Cam kết SLA: {formatSlaStatusLabel(incident.slaStatus)}
                  </Text>
                  <Text style={styles.slaSubtext}>
                    {formatSlaCountdownVi(incident.slaDueAt, incident.status)}
                    {incident.reopenCount && incident.reopenCount > 0
                      ? ` • Đã mở lại ${incident.reopenCount} lần`
                      : ""}
                  </Text>
                </View>

                {incident.assignedToName ? (
                  <Text style={styles.helperLine}>
                    Đơn vị / cán bộ phụ trách: {incident.assignedToName}
                  </Text>
                ) : null}
                {incident.resolutionNote ? (
                  <Text style={styles.helperLine}>
                    Ghi chú khắc phục: {incident.resolutionNote}
                  </Text>
                ) : null}

                <View style={styles.voteRow}>
                  <Text style={styles.voteStats}>
                    {incident.votes} lượt ủng hộ • {incident.comments} bình luận
                  </Text>
                  <Pressable
                    style={[styles.upvoteButton, voting ? styles.buttonDisabled : null]}
                    onPress={() => void handleUpvote()}
                    disabled={voting}
                  >
                    <Text style={styles.upvoteButtonText}>
                      {voting ? "Đang gửi..." : "Ủng hộ (+1)"}
                    </Text>
                  </Pressable>
                </View>
              </View>

              {actionError ? <Banner tone="error" message={actionError} /> : null}
              {actionMessage ? <Banner tone="info" message={actionMessage} /> : null}

              {beforeImages.length > 0 || afterImages.length > 0 ? (
                <View style={styles.card}>
                  <Text style={styles.sectionTitleSmall}>Hình ảnh hiện trường (Trước & Sau)</Text>

                  {beforeImages.map((img, index) => {
                    const resolvedUri = resolveMediaUrl(img.imageUrl);
                    if (!resolvedUri) {
                      return null;
                    }
                    const detections = parseAiDetectionsJson(img.aiDetectionsJson);
                    return (
                      <View key={img.id || `before-${index}`} style={styles.imageBlock}>
                        <DetectionImagePreview
                          uri={resolvedUri}
                          detections={detections}
                          imageWidth={img.imageWidth}
                          imageHeight={img.imageHeight}
                          badgeText="Trước khi xử lý"
                          height={210}
                        />
                        {img.aiCategory ? (
                          <Text style={styles.helperLine}>
                            AI nhận diện: {formatCategoryLabel(img.aiCategory)} (
                            {Math.round((img.aiConfidence ?? 0) * 100)}%)
                          </Text>
                        ) : null}
                      </View>
                    );
                  })}

                  {afterImages.map((img, index) => {
                    const resolvedUri = resolveMediaUrl(img.imageUrl);
                    if (!resolvedUri) {
                      return null;
                    }
                    return (
                      <View key={img.id || `after-${index}`} style={styles.imageBlock}>
                        <DetectionImagePreview
                          uri={resolvedUri}
                          detections={parseAiDetectionsJson(img.aiDetectionsJson)}
                          imageWidth={img.imageWidth}
                          imageHeight={img.imageHeight}
                          badgeText="Sau khi khắc phục"
                          height={210}
                        />
                      </View>
                    );
                  })}
                </View>
              ) : null}

              {incident.status === "RESOLVED" ? (
                <View style={styles.card}>
                  <Text style={styles.sectionTitleSmall}>Xác minh kết quả khắc phục</Text>
                  {incident.citizenVerified === true ? (
                    <Banner
                      tone="info"
                      message={`Người dân đã xác nhận hoàn thành${
                        incident.citizenVerifiedAt
                          ? ` lúc ${formatDateVi(incident.citizenVerifiedAt)}`
                          : ""
                      }.${
                        incident.citizenVerificationNote
                          ? ` Ghi chú: ${incident.citizenVerificationNote}`
                          : ""
                      }`}
                    />
                  ) : canVerifyResolution ? (
                    <View style={styles.verifyWrap}>
                      <Text style={styles.bodyText}>
                        Đơn vị xử lý đã báo hoàn thành. Bạn hãy kiểm tra thực tế và xác nhận bên dưới:
                      </Text>
                      <TextInput
                        style={styles.input}
                        value={verifyNote}
                        onChangeText={setVerifyNote}
                        placeholder="Ghi chú xác minh (không bắt buộc)"
                        placeholderTextColor="#94a3b8"
                      />
                      <View style={styles.verifyActions}>
                        <Pressable
                          style={[styles.confirmButton, verifying ? styles.buttonDisabled : null]}
                          onPress={() => void handleVerifyResolution(true)}
                          disabled={verifying}
                        >
                          <Text style={styles.confirmButtonText}>Xác nhận đã sửa</Text>
                        </Pressable>
                        <Pressable
                          style={[
                            styles.reopenButton,
                            verifying || (incident.reopenCount ?? 0) >= 3
                              ? styles.buttonDisabled
                              : null,
                          ]}
                          onPress={() => void handleVerifyResolution(false)}
                          disabled={verifying || (incident.reopenCount ?? 0) >= 3}
                        >
                          <Text style={styles.reopenButtonText}>Mở lại sự cố</Text>
                        </Pressable>
                      </View>
                      {(incident.reopenCount ?? 0) >= 3 ? (
                        <Text style={styles.helperLine}>
                          Sự cố đã đạt giới hạn mở lại tối đa (3 lần). Vui lòng liên hệ điều phối viên.
                        </Text>
                      ) : null}
                    </View>
                  ) : (
                    <Text style={styles.helperLine}>
                      Chỉ người gửi phản ánh hoặc quản trị viên mới có thể xác minh khắc phục.
                    </Text>
                  )}
                </View>
              ) : null}

              <View style={styles.card}>
                <Text style={styles.sectionTitleSmall}>
                  Bình luận cộng đồng ({comments.length})
                </Text>

                {commentsLoading ? <ActivityIndicator color="#0f766e" /> : null}
                {commentsError ? <Banner tone="error" message={commentsError} /> : null}
                {!commentsLoading && !commentsError && comments.length === 0 ? (
                  <Text style={styles.helperLine}>
                    Chưa có bình luận nào. Hãy chia sẻ thêm thông tin hiện trường!
                  </Text>
                ) : null}

                {comments.map((comment) => (
                  <View key={comment.id} style={styles.commentRow}>
                    <View style={styles.commentHeader}>
                      <Text style={styles.commentAuthor}>{comment.authorName}</Text>
                      <Text style={styles.commentDate}>{formatDateVi(comment.createdAt)}</Text>
                    </View>
                    <Text style={styles.bodyText}>{comment.body}</Text>
                  </View>
                ))}

                <View style={styles.commentComposer}>
                  <TextInput
                    style={[styles.input, styles.commentInput]}
                    value={commentText}
                    onChangeText={setCommentText}
                    placeholder="Viết bình luận hoặc cập nhật hiện trường..."
                    placeholderTextColor="#94a3b8"
                    multiline
                  />
                  <Pressable
                    style={[
                      styles.sendCommentButton,
                      submittingComment ? styles.buttonDisabled : null,
                    ]}
                    onPress={() => void handleAddComment()}
                    disabled={submittingComment}
                  >
                    {submittingComment ? (
                      <ActivityIndicator color="#ffffff" size="small" />
                    ) : (
                      <Text style={styles.sendCommentText}>Gửi</Text>
                    )}
                  </Pressable>
                </View>
              </View>

              <View style={styles.card}>
                <Text style={styles.sectionTitleSmall}>Lịch sử xử lý</Text>
                {state.history.length === 0 ? (
                  <Text style={styles.bodyText}>Chưa có lịch sử cập nhật trạng thái.</Text>
                ) : (
                  state.history.map((entry) => (
                    <View key={entry.id} style={styles.timelineRow}>
                      <View style={styles.timelineDot} />
                      <View style={styles.timelineBody}>
                        <Text style={styles.timelineTitle}>
                          {formatStatusLabel(entry.newStatus)}
                        </Text>
                        <Text style={styles.metaLine}>{formatDateVi(entry.createdAt)}</Text>
                        {entry.note ? <Text style={styles.bodyText}>{entry.note}</Text> : null}
                        {entry.changedByName ? (
                          <Text style={styles.helperLine}>Bởi: {entry.changedByName}</Text>
                        ) : null}
                      </View>
                    </View>
                  ))
                )}
              </View>
            </ScrollView>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

function Banner({ tone, message }: { tone: "error" | "info"; message: string }) {
  return (
    <View style={[styles.banner, tone === "error" ? styles.bannerError : styles.bannerInfo]}>
      <Text style={styles.bannerText}>{message}</Text>
    </View>
  );
}

function statusBadgeStyle(status: string) {
  if (status === "RESOLVED") {
    return styles.badgeGreen;
  }
  if (status === "IN_PROGRESS" || status === "CONFIRMED") {
    return styles.badgeOrange;
  }
  if (status === "REJECTED") {
    return styles.badgeRed;
  }
  return styles.badgeBlue;
}

function statusBadgeTextStyle(status: string) {
  if (status === "RESOLVED") {
    return styles.badgeTextGreen;
  }
  if (status === "IN_PROGRESS" || status === "CONFIRMED") {
    return styles.badgeTextOrange;
  }
  if (status === "REJECTED") {
    return styles.badgeTextRed;
  }
  return styles.badgeTextBlue;
}

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.48)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    maxHeight: "92%",
    backgroundColor: "#f8fafc",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 18,
    gap: 12,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: "#0f172a",
  },
  ghostButton: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    backgroundColor: "#ffffff",
  },
  ghostButtonText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#1d2939",
  },
  modalContent: {
    gap: 14,
    paddingBottom: 28,
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: "#e4e7ec",
  },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
  },
  cardTitle: {
    flex: 1,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    color: "#101828",
  },
  metaLine: {
    fontSize: 13,
    color: "#667085",
  },
  helperLine: {
    fontSize: 13,
    color: "#475467",
  },
  bodyText: {
    fontSize: 15,
    lineHeight: 22,
    color: "#344054",
  },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  badgeGreen: {
    backgroundColor: "#ecfdf3",
  },
  badgeOrange: {
    backgroundColor: "#fff7ed",
  },
  badgeRed: {
    backgroundColor: "#fef2f2",
  },
  badgeBlue: {
    backgroundColor: "#eff6ff",
  },
  badgeText: {
    fontSize: 12,
    fontWeight: "800",
  },
  badgeTextGreen: {
    color: "#027a48",
  },
  badgeTextOrange: {
    color: "#b45309",
  },
  badgeTextRed: {
    color: "#b42318",
  },
  badgeTextBlue: {
    color: "#1d4ed8",
  },
  slaBox: {
    borderRadius: 12,
    backgroundColor: "#f0fdfa",
    borderWidth: 1,
    borderColor: "#ccfbf1",
    padding: 10,
    gap: 2,
  },
  slaTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: "#0f766e",
  },
  slaSubtext: {
    fontSize: 12,
    color: "#115e59",
  },
  voteRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
    paddingTop: 4,
  },
  voteStats: {
    fontSize: 13,
    fontWeight: "700",
    color: "#334155",
    flex: 1,
  },
  upvoteButton: {
    backgroundColor: "#0f766e",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  upvoteButtonText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "800",
  },
  imageBlock: {
    gap: 6,
  },
  sectionTitleSmall: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "800",
    color: "#101828",
  },
  verifyWrap: {
    gap: 10,
  },
  verifyActions: {
    flexDirection: "row",
    gap: 10,
  },
  confirmButton: {
    flex: 1,
    backgroundColor: "#15803d",
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  confirmButtonText: {
    color: "#ffffff",
    fontWeight: "800",
    fontSize: 14,
  },
  reopenButton: {
    flex: 1,
    backgroundColor: "#fff7ed",
    borderColor: "#f59e0b",
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  reopenButtonText: {
    color: "#b45309",
    fontWeight: "800",
    fontSize: 14,
  },
  commentRow: {
    borderRadius: 12,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 10,
    gap: 4,
  },
  commentHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  commentAuthor: {
    fontSize: 13,
    fontWeight: "800",
    color: "#0f172a",
  },
  commentDate: {
    fontSize: 11,
    color: "#64748b",
  },
  commentComposer: {
    flexDirection: "row",
    gap: 8,
    alignItems: "flex-end",
    marginTop: 4,
  },
  input: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: "#0f172a",
  },
  commentInput: {
    flex: 1,
    minHeight: 44,
    maxHeight: 100,
  },
  sendCommentButton: {
    backgroundColor: "#1d4ed8",
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  sendCommentText: {
    color: "#ffffff",
    fontWeight: "800",
    fontSize: 14,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  timelineRow: {
    flexDirection: "row",
    gap: 12,
    alignItems: "flex-start",
  },
  timelineDot: {
    width: 10,
    height: 10,
    borderRadius: 999,
    backgroundColor: "#0f766e",
    marginTop: 6,
  },
  timelineBody: {
    flex: 1,
    gap: 4,
  },
  timelineTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: "#101828",
  },
  banner: {
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  bannerError: {
    backgroundColor: "#fef3f2",
    borderWidth: 1,
    borderColor: "#fecdca",
  },
  bannerInfo: {
    backgroundColor: "#ecfdf3",
    borderWidth: 1,
    borderColor: "#abefc6",
  },
  bannerText: {
    color: "#344054",
    fontSize: 13,
    lineHeight: 19,
  },
});
