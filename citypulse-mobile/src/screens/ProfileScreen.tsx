import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  changePassword,
  getApiBaseUrl,
  getMyGamification,
  updateProfile,
  type AuthSession,
  type GamificationProfile,
} from "../api/client";
import {
  listPendingReports,
  removePendingReport,
  syncPendingReports,
  type PendingReport,
} from "../storage/offlineQueue";
import { formatCategoryLabel, formatDateVi, formatRoleLabel } from "../utils/localization";

export function ProfileScreen({
  session,
  onSessionUpdated,
  onSyncedIncidents,
  onLogout,
}: {
  session: AuthSession;
  onSessionUpdated: (nextSession: AuthSession) => Promise<void> | void;
  onSyncedIncidents?: () => void;
  onLogout: () => Promise<void> | void;
}) {
  const [fullName, setFullName] = useState(session.fullName);
  const [phone, setPhone] = useState(session.phone ?? "");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [gamification, setGamification] = useState<GamificationProfile | null>(null);
  const [loadingGamification, setLoadingGamification] = useState(false);
  const [gamificationError, setGamificationError] = useState<string | null>(null);

  const [pendingReports, setPendingReports] = useState<PendingReport[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  useEffect(() => {
    setFullName(session.fullName);
    setPhone(session.phone ?? "");
  }, [session.fullName, session.phone]);

  useEffect(() => {
    void loadGamification();
    void refreshQueue();
  }, [session.token]);

  async function loadGamification(): Promise<void> {
    try {
      setLoadingGamification(true);
      setGamificationError(null);
      const data = await getMyGamification(session.token);
      setGamification(data);
    } catch (error: unknown) {
      setGamificationError(
        error instanceof Error ? error.message : "Chưa thể tải điểm đóng góp Civic XP.",
      );
    } finally {
      setLoadingGamification(false);
    }
  }

  async function refreshQueue(): Promise<void> {
    const items = await listPendingReports();
    setPendingReports(items);
  }

  async function handleSaveProfile(): Promise<void> {
    if (!fullName.trim()) {
      setProfileError("Họ và tên không được để trống.");
      return;
    }

    try {
      setSavingProfile(true);
      setProfileError(null);
      setProfileMessage(null);
      const updated = await updateProfile(
        {
          fullName: fullName.trim(),
          phone: phone.trim() || null,
          avatarUrl: session.avatarUrl ?? null,
        },
        session.token,
      );
      await onSessionUpdated({
        ...session,
        ...updated,
        token: updated.token || session.token,
      });
      setProfileMessage("Đã cập nhật thông tin cá nhân.");
    } catch (error: unknown) {
      setProfileError(
        error instanceof Error ? error.message : "Không thể cập nhật hồ sơ lúc này.",
      );
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(): Promise<void> {
    if (!currentPassword || !newPassword) {
      setPasswordError("Vui lòng nhập mật khẩu hiện tại và mật khẩu mới.");
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError("Mật khẩu mới cần có ít nhất 8 ký tự.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("Mật khẩu xác nhận không khớp.");
      return;
    }

    try {
      setSavingPassword(true);
      setPasswordError(null);
      setPasswordMessage(null);
      await changePassword({ currentPassword, newPassword }, session.token);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordMessage("Đã đổi mật khẩu thành công.");
    } catch (error: unknown) {
      setPasswordError(
        error instanceof Error ? error.message : "Không thể đổi mật khẩu lúc này.",
      );
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleSyncNow(): Promise<void> {
    try {
      setSyncing(true);
      const result = await syncPendingReports(session.token);
      setSyncMessage(result.message);
      await refreshQueue();
      if (result.syncedCount > 0) {
        onSyncedIncidents?.();
        void loadGamification();
      }
    } finally {
      setSyncing(false);
    }
  }

  async function handleRemovePending(id: string): Promise<void> {
    await removePendingReport(id);
    await refreshQueue();
  }

  const displayXp = gamification?.civicXp ?? session.civicXp ?? 0;

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.heroCard}>
        <View style={styles.heroTop}>
          <View style={styles.heroText}>
            <Text style={styles.heroName}>{session.fullName}</Text>
            <Text style={styles.heroMeta}>{session.email}</Text>
            <Text style={styles.heroRole}>Vai trò: {formatRoleLabel(session.role)}</Text>
          </View>
          <View style={styles.xpPill}>
            <Text style={styles.xpValue}>{displayXp} XP</Text>
            <Text style={styles.xpLabel}>Đóng góp đô thị</Text>
          </View>
        </View>

        {loadingGamification ? <ActivityIndicator color="#2dd4bf" /> : null}
        {gamificationError ? <Text style={styles.heroWarning}>{gamificationError}</Text> : null}

        {gamification ? (
          <View style={styles.statsRow}>
            <StatChip label="Phản ánh" value={gamification.reportsCount} />
            <StatChip label="Ủng hộ" value={gamification.votesCount} />
            <StatChip label="Xác minh" value={gamification.verificationsCount} />
          </View>
        ) : null}

        {gamification?.badges && gamification.badges.length > 0 ? (
          <View style={styles.badgeWrap}>
            {gamification.badges.map((badge, index) => {
              const title = badge.name || badge.title || badge.code || `Huy hiệu #${index + 1}`;
              return (
                <View key={badge.code || `${title}-${index}`} style={styles.civicBadge}>
                  <Text style={styles.civicBadgeTitle}>{title}</Text>
                  {badge.description ? (
                    <Text style={styles.civicBadgeDesc}>{badge.description}</Text>
                  ) : null}
                </View>
              );
            })}
          </View>
        ) : (
          <Text style={styles.heroSubnote}>
            Hãy gửi phản ánh, xác nhận sự cố trùng lặp hoặc nghiệm thu kết quả sửa chữa để mở khóa
            huy hiệu cộng đồng.
          </Text>
        )}
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.sectionTitle}>Hàng đợi ngoại tuyến</Text>
          <Pressable
            style={[styles.secondaryBtn, syncing ? styles.buttonDisabled : null]}
            onPress={() => void handleSyncNow()}
            disabled={syncing}
          >
            <Text style={styles.secondaryBtnText}>
              {syncing ? "Đang đồng bộ..." : "Đồng bộ ngay"}
            </Text>
          </Pressable>
        </View>
        <Text style={styles.helperText}>
          Hiện có {pendingReports.length} báo cáo đang chờ gửi trên thiết bị.
        </Text>
        {syncMessage ? <Banner tone="info" message={syncMessage} /> : null}
        {pendingReports.map((item) => (
          <View key={item.id} style={styles.pendingRow}>
            <View style={styles.pendingBody}>
              <Text style={styles.pendingTitle}>{item.payload.title}</Text>
              <Text style={styles.helperText}>
                {formatCategoryLabel(item.payload.category)} • {formatDateVi(item.createdAt)}
              </Text>
              {item.lastError ? <Text style={styles.pendingError}>{item.lastError}</Text> : null}
            </View>
            <Pressable onPress={() => void handleRemovePending(item.id)}>
              <Text style={styles.deleteText}>Xóa</Text>
            </Pressable>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Thông tin tài khoản</Text>
        <Text style={styles.label}>Họ và tên</Text>
        <TextInput
          style={styles.input}
          value={fullName}
          onChangeText={setFullName}
          placeholder="Nhập họ và tên"
          placeholderTextColor="#98a2b3"
        />
        <Text style={styles.label}>Số điện thoại</Text>
        <TextInput
          style={styles.input}
          value={phone}
          onChangeText={setPhone}
          placeholder="Ví dụ: 0912345678"
          placeholderTextColor="#98a2b3"
          keyboardType="phone-pad"
        />
        {profileError ? <Banner tone="error" message={profileError} /> : null}
        {profileMessage ? <Banner tone="info" message={profileMessage} /> : null}
        <Pressable
          style={[styles.primaryBtn, savingProfile ? styles.buttonDisabled : null]}
          onPress={() => void handleSaveProfile()}
          disabled={savingProfile}
        >
          {savingProfile ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <Text style={styles.primaryBtnText}>Lưu thông tin cá nhân</Text>
          )}
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Đổi mật khẩu</Text>
        <TextInput
          style={styles.input}
          value={currentPassword}
          onChangeText={setCurrentPassword}
          secureTextEntry
          placeholder="Mật khẩu hiện tại"
          placeholderTextColor="#98a2b3"
        />
        <TextInput
          style={styles.input}
          value={newPassword}
          onChangeText={setNewPassword}
          secureTextEntry
          placeholder="Mật khẩu mới (tối thiểu 8 ký tự)"
          placeholderTextColor="#98a2b3"
        />
        <TextInput
          style={styles.input}
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          secureTextEntry
          placeholder="Nhập lại mật khẩu mới"
          placeholderTextColor="#98a2b3"
        />
        {passwordError ? <Banner tone="error" message={passwordError} /> : null}
        {passwordMessage ? <Banner tone="info" message={passwordMessage} /> : null}
        <Pressable
          style={[styles.darkBtn, savingPassword ? styles.buttonDisabled : null]}
          onPress={() => void handleChangePassword()}
          disabled={savingPassword}
        >
          {savingPassword ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <Text style={styles.primaryBtnText}>Cập nhật mật khẩu</Text>
          )}
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Thông tin kết nối & Chẩn đoán</Text>
        <Text style={styles.diagLine}>Địa chỉ API: {getApiBaseUrl()}</Text>
        <Text style={styles.diagLine}>Nền tảng: {Platform.OS}</Text>
        <Text style={styles.diagLine}>Mã người dùng: {session.userId}</Text>
        <Pressable style={styles.logoutBtn} onPress={() => void onLogout()}>
          <Text style={styles.logoutBtnText}>Đăng xuất khỏi thiết bị</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

function StatChip({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.statChip}>
      <Text style={styles.statChipValue}>{value}</Text>
      <Text style={styles.statChipLabel}>{label}</Text>
    </View>
  );
}

function Banner({ tone, message }: { tone: "error" | "info"; message: string }) {
  return (
    <View style={[styles.banner, tone === "error" ? styles.bannerError : styles.bannerInfo]}>
      <Text style={styles.bannerText}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: 20,
    gap: 16,
    paddingBottom: 32,
  },
  heroCard: {
    backgroundColor: "#0f172a",
    borderRadius: 22,
    padding: 18,
    gap: 14,
  },
  heroTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
  },
  heroText: {
    flex: 1,
    gap: 3,
  },
  heroName: {
    fontSize: 20,
    fontWeight: "900",
    color: "#f8fafc",
  },
  heroMeta: {
    fontSize: 13,
    color: "#cbd5e1",
  },
  heroRole: {
    fontSize: 13,
    color: "#5eead4",
    fontWeight: "700",
  },
  xpPill: {
    backgroundColor: "#134e4a",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: "center",
  },
  xpValue: {
    fontSize: 18,
    fontWeight: "900",
    color: "#2dd4bf",
  },
  xpLabel: {
    fontSize: 11,
    color: "#ccfbf1",
    fontWeight: "700",
  },
  heroWarning: {
    fontSize: 12,
    color: "#fcd34d",
  },
  heroSubnote: {
    fontSize: 13,
    lineHeight: 19,
    color: "#cbd5e1",
  },
  statsRow: {
    flexDirection: "row",
    gap: 10,
  },
  statChip: {
    flex: 1,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderRadius: 14,
    paddingVertical: 10,
    alignItems: "center",
  },
  statChipValue: {
    fontSize: 17,
    fontWeight: "800",
    color: "#ffffff",
  },
  statChipLabel: {
    fontSize: 12,
    color: "#cbd5e1",
  },
  badgeWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  civicBadge: {
    backgroundColor: "rgba(20, 184, 166, 0.16)",
    borderWidth: 1,
    borderColor: "rgba(45, 212, 191, 0.4)",
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 2,
  },
  civicBadgeTitle: {
    color: "#99f6e4",
    fontWeight: "800",
    fontSize: 12,
  },
  civicBadgeDesc: {
    color: "#e2e8f0",
    fontSize: 11,
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#e4e7ec",
    padding: 16,
    gap: 10,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: "#101828",
  },
  label: {
    fontSize: 13,
    fontWeight: "700",
    color: "#344054",
  },
  helperText: {
    fontSize: 13,
    color: "#667085",
  },
  input: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#d0d5dd",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: "#101828",
  },
  primaryBtn: {
    backgroundColor: "#0f766e",
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: "center",
  },
  darkBtn: {
    backgroundColor: "#1d4ed8",
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: "center",
  },
  primaryBtnText: {
    color: "#ffffff",
    fontWeight: "800",
    fontSize: 15,
  },
  secondaryBtn: {
    backgroundColor: "#fff7ed",
    borderWidth: 1,
    borderColor: "#f59e0b",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  secondaryBtnText: {
    color: "#b45309",
    fontWeight: "800",
    fontSize: 12,
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  pendingRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
    borderRadius: 12,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 10,
  },
  pendingBody: {
    flex: 1,
    gap: 2,
  },
  pendingTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#0f172a",
  },
  pendingError: {
    fontSize: 12,
    color: "#b45309",
  },
  deleteText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#dc2626",
  },
  diagLine: {
    fontSize: 13,
    color: "#475467",
  },
  logoutBtn: {
    marginTop: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#fecdca",
    backgroundColor: "#fef3f2",
    paddingVertical: 13,
    alignItems: "center",
  },
  logoutBtnText: {
    color: "#b42318",
    fontWeight: "800",
    fontSize: 15,
  },
  banner: {
    borderRadius: 12,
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
    fontSize: 13,
    lineHeight: 19,
    color: "#344054",
  },
});
