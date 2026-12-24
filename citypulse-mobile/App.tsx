import { StatusBar } from "expo-status-bar";
import * as Location from "expo-location";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import {
  getIncident,
  getIncidentHistory,
  getMyIncidents,
  getNearbyIncidents,
  getNotificationSummary,
  getNotifications,
  getPublicIncidents,
  login,
  markAllNotificationsRead,
  markNotificationRead,
  register,
  registerPushDevice,
  resolveMediaUrl,
  voteIncident,
  type AuthSession,
  type Incident,
  type NotificationItem,
} from "./src/api/client";
import {
  IncidentDetailModal,
  type DetailModalState,
} from "./src/screens/IncidentDetailModal";
import { LoginScreen } from "./src/screens/LoginScreen";
import { ProfileScreen } from "./src/screens/ProfileScreen";
import { ReportScreen } from "./src/screens/ReportScreen";
import {
  listPendingReports,
  syncPendingReports,
} from "./src/storage/offlineQueue";
import {
  clearStoredSession,
  readStoredSession,
  writeStoredSession,
} from "./src/storage/session";
import {
  CATEGORY_LABELS,
  INCIDENT_CATEGORIES,
  formatCategoryLabel,
  formatDateVi,
  formatDistanceVi,
  formatSeverityLabel,
  formatStatusLabel,
  normalizeCategory,
} from "./src/utils/localization";

type AuthMode = "login" | "register";
type AppTab = "report" | "nearby" | "mine" | "notifications" | "profile";

type UserCoordinate = {
  latitude: number;
  longitude: number;
};

const STATUS_FILTERS = [
  { key: "ALL", label: "Tất cả" },
  { key: "REPORTED", label: "Đã tiếp nhận" },
  { key: "CONFIRMED", label: "Đã xác nhận" },
  { key: "IN_PROGRESS", label: "Đang xử lý" },
  { key: "RESOLVED", label: "Đã khắc phục" },
] as const;

function AppShell() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [ready, setReady] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<AppTab>("report");

  const [myIncidents, setMyIncidents] = useState<Incident[]>([]);
  const [loadingMine, setLoadingMine] = useState(false);
  const [mineError, setMineError] = useState<string | null>(null);
  const [publicCount, setPublicCount] = useState<number | null>(null);

  const [nearbyIncidents, setNearbyIncidents] = useState<Incident[]>([]);
  const [loadingNearby, setLoadingNearby] = useState(false);
  const [nearbyError, setNearbyError] = useState<string | null>(null);
  const [nearbyLocation, setNearbyLocation] = useState<UserCoordinate | null>(null);
  const [nearbyStatusFilter, setNearbyStatusFilter] = useState<string>("ALL");
  const [nearbyCategoryFilter, setNearbyCategoryFilter] = useState<string>("ALL");
  const [votingIncidentId, setVotingIncidentId] = useState<string | null>(null);
  const [nearbyMessage, setNearbyMessage] = useState<string | null>(null);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notificationLoading, setNotificationLoading] = useState(false);
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [markingAllRead, setMarkingAllRead] = useState(false);

  const [pendingCount, setPendingCount] = useState(0);
  const [detailState, setDetailState] = useState<DetailModalState>({
    incident: null,
    history: [],
    loading: false,
    error: null,
  });

  useEffect(() => {
    readStoredSession()
      .then((stored) => setSession(stored))
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    getPublicIncidents()
      .then((items) => setPublicCount(items.length))
      .catch(() => setPublicCount(null));
  }, []);

  useEffect(() => {
    if (!session) {
      return;
    }

    // Đăng ký thiết bị nhận thông báo đẩy (best-effort, không chặn luồng chính).
    const deviceToken = `citypulse-${Platform.OS}-${session.userId}`;
    void registerPushDevice(
      {
        platform: Platform.OS === "web" ? "WEB" : "EXPO",
        pushToken: deviceToken,
      },
      session.token,
    ).catch(() => {
      // Bỏ qua nếu thiết bị đang ngoại tuyến hoặc máy chủ chưa hỗ trợ push.
    });

    // Thử đồng bộ các báo cáo ngoại tuyến đang chờ khi đăng nhập.
    void (async () => {
      const queued = await listPendingReports();
      setPendingCount(queued.length);
      if (queued.length > 0) {
        const result = await syncPendingReports(session.token);
        setPendingCount(result.remainingCount);
        if (result.syncedCount > 0) {
          void refreshMine(session.token);
        }
      }
    })();
  }, [session?.token, session?.userId]);

  useEffect(() => {
    if (!session || activeTab !== "mine") {
      return;
    }

    void refreshMine(session.token);
  }, [activeTab, session]);

  useEffect(() => {
    if (activeTab !== "nearby") {
      return;
    }

    void refreshNearby();
  }, [activeTab]);

  useEffect(() => {
    if (!session) {
      return;
    }

    void refreshNotifications(session.token);
    const intervalId = setInterval(() => {
      void refreshNotifications(session.token, false);
    }, 20000);
    return () => clearInterval(intervalId);
  }, [session]);

  const mineActiveCount = useMemo(
    () =>
      myIncidents.filter(
        (incident) => incident.status !== "RESOLVED" && incident.status !== "REJECTED",
      ).length,
    [myIncidents],
  );

  const filteredNearbyIncidents = useMemo(() => {
    return nearbyIncidents.filter((item) => {
      if (nearbyStatusFilter !== "ALL" && item.status !== nearbyStatusFilter) {
        return false;
      }
      if (nearbyCategoryFilter !== "ALL" && normalizeCategory(item.category) !== nearbyCategoryFilter) {
        return false;
      }
      return true;
    });
  }, [nearbyCategoryFilter, nearbyIncidents, nearbyStatusFilter]);

  async function refreshMine(tokenOverride?: string): Promise<void> {
    const activeToken = tokenOverride ?? session?.token;
    if (!activeToken) {
      return;
    }

    setLoadingMine(true);
    setMineError(null);
    try {
      const items = await getMyIncidents(activeToken);
      setMyIncidents(items);
    } catch (error: unknown) {
      setMineError(
        error instanceof Error ? error.message : "Không thể tải danh sách phản ánh của bạn.",
      );
    } finally {
      setLoadingMine(false);
    }
  }

  async function refreshNearby(): Promise<void> {
    setLoadingNearby(true);
    setNearbyError(null);
    setNearbyMessage(null);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setNearbyError("Cần cấp quyền vị trí để xem các sự cố xung quanh bạn.");
        return;
      }

      const coords = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const userLocation = {
        latitude: coords.coords.latitude,
        longitude: coords.coords.longitude,
      };
      setNearbyLocation(userLocation);
      const items = await getNearbyIncidents(userLocation.latitude, userLocation.longitude, 5000);
      setNearbyIncidents(items);
    } catch (error: unknown) {
      setNearbyError(
        error instanceof Error ? error.message : "Không thể tải danh sách sự cố gần đây.",
      );
    } finally {
      setLoadingNearby(false);
    }
  }

  async function refreshNotifications(token: string, showLoader = true): Promise<void> {
    if (showLoader) {
      setNotificationLoading(true);
    }
    setNotificationError(null);
    try {
      const [items, summary] = await Promise.all([
        getNotifications(token, 20),
        getNotificationSummary(token),
      ]);
      setNotifications(items);
      setUnreadCount(summary.unreadCount);
    } catch (error: unknown) {
      setNotificationError(
        error instanceof Error ? error.message : "Không thể tải danh sách thông báo.",
      );
    } finally {
      if (showLoader) {
        setNotificationLoading(false);
      }
    }
  }

  async function handleAuthSubmit(input: {
    fullName?: string;
    email: string;
    password: string;
  }): Promise<void> {
    try {
      setAuthLoading(true);
      setAuthError(null);
      const nextSession =
        authMode === "register"
          ? await register({
              fullName: input.fullName ?? "",
              email: input.email,
              password: input.password,
            })
          : await login({
              email: input.email,
              password: input.password,
            });
      await writeStoredSession(nextSession);
      setSession(nextSession);
    } catch (error) {
      setAuthError(
        error instanceof Error ? error.message : "Không thể đăng nhập vào lúc này.",
      );
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleSessionUpdated(nextSession: AuthSession): Promise<void> {
    await writeStoredSession(nextSession);
    setSession(nextSession);
  }

  async function handleLogout(): Promise<void> {
    await clearStoredSession();
    setSession(null);
    setMyIncidents([]);
    setNearbyIncidents([]);
    setNotifications([]);
    setUnreadCount(0);
    setActiveTab("report");
  }

  async function openIncidentDetail(incidentId: string): Promise<void> {
    setDetailState({
      incident: null,
      history: [],
      loading: true,
      error: null,
    });

    try {
      const [incident, history] = await Promise.all([
        getIncident(incidentId),
        getIncidentHistory(incidentId),
      ]);
      setDetailState({
        incident,
        history,
        loading: false,
        error: null,
      });
    } catch (error) {
      setDetailState({
        incident: null,
        history: [],
        loading: false,
        error:
          error instanceof Error ? error.message : "Không thể tải chi tiết sự cố lúc này.",
      });
    }
  }

  function handleIncidentUpdated(updated: Incident): void {
    setDetailState((current) =>
      current.incident && current.incident.id === updated.id
        ? { ...current, incident: updated }
        : current,
    );
    setMyIncidents((current) =>
      current.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)),
    );
    setNearbyIncidents((current) =>
      current.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)),
    );
  }

  async function handleQuickVoteNearby(incident: Incident): Promise<void> {
    if (!session || votingIncidentId) {
      return;
    }

    try {
      setVotingIncidentId(incident.id);
      setNearbyError(null);
      const result = await voteIncident(incident.id, session.token);
      handleIncidentUpdated({
        ...incident,
        votes: result.votes,
        status: result.status || incident.status,
      });
      setNearbyMessage(`Đã ủng hộ sự cố "${incident.title}" (${result.votes} lượt).`);
    } catch (error: unknown) {
      setNearbyError(
        error instanceof Error ? error.message : "Không thể ghi nhận lượt ủng hộ.",
      );
    } finally {
      setVotingIncidentId(null);
    }
  }

  async function handleNotificationPress(item: NotificationItem): Promise<void> {
    if (!session) {
      return;
    }

    if (!item.read) {
      try {
        const updated = await markNotificationRead(item.id, session.token);
        setNotifications((current) =>
          current.map((entry) => (entry.id === item.id ? updated : entry)),
        );
        setUnreadCount((current) => Math.max(0, current - 1));
      } catch {
        // Giữ nguyên trạng thái nếu đánh dấu thất bại.
      }
    }

    if (item.incidentId) {
      await openIncidentDetail(item.incidentId);
    }
  }

  async function handleMarkAllRead(): Promise<void> {
    if (!session || markingAllRead) {
      return;
    }
    try {
      setMarkingAllRead(true);
      await markAllNotificationsRead(session.token);
      const nowIso = new Date().toISOString();
      setNotifications((current) =>
        current.map((entry) => ({
          ...entry,
          read: true,
          readAt: entry.readAt ?? nowIso,
        })),
      );
      setUnreadCount(0);
    } catch (error: unknown) {
      setNotificationError(
        error instanceof Error
          ? error.message
          : "Không thể đánh dấu tất cả thông báo đã đọc.",
      );
    } finally {
      setMarkingAllRead(false);
    }
  }

  if (!ready) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#0f766e" />
      </View>
    );
  }

  if (!session) {
    return (
      <LoginScreen
        mode={authMode}
        loading={authLoading}
        error={authError}
        onModeChange={setAuthMode}
        onSubmit={handleAuthSubmit}
      />
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <View style={styles.headerTextWrap}>
          <Text style={styles.eyebrow}>CityPulse Di Động</Text>
          <Text style={styles.title}>Phản ánh hiện trường & theo dõi trực tiếp</Text>
          <Text style={styles.subtitle}>
            Xin chào {session.fullName} • Sự cố công khai:{" "}
            {publicCount !== null ? publicCount : "đang cập nhật"}
          </Text>
        </View>
        <Pressable style={styles.ghostButton} onPress={() => void handleLogout()}>
          <Text style={styles.ghostButtonText}>Đăng xuất</Text>
        </Pressable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabScroll}
        contentContainerStyle={styles.tabRow}
      >
        <TabButton
          active={activeTab === "report"}
          label={pendingCount > 0 ? `Báo cáo (${pendingCount})` : "Báo cáo"}
          onPress={() => setActiveTab("report")}
        />
        <TabButton
          active={activeTab === "nearby"}
          label="Gần đây"
          onPress={() => setActiveTab("nearby")}
        />
        <TabButton
          active={activeTab === "mine"}
          label="Của tôi"
          onPress={() => setActiveTab("mine")}
        />
        <TabButton
          active={activeTab === "notifications"}
          label={unreadCount > 0 ? `Thông báo (${unreadCount})` : "Thông báo"}
          onPress={() => setActiveTab("notifications")}
        />
        <TabButton
          active={activeTab === "profile"}
          label="Hồ sơ"
          onPress={() => setActiveTab("profile")}
        />
      </ScrollView>

      <View style={styles.bodyContainer}>
        {activeTab === "report" ? (
          <ReportScreen
            session={session}
            onSubmitted={() => void refreshMine(session.token)}
            onPendingCountChange={setPendingCount}
          />
        ) : null}

        {activeTab === "nearby" ? (
          <NearbyTab
            incidents={filteredNearbyIncidents}
            totalLoaded={nearbyIncidents.length}
            loading={loadingNearby}
            error={nearbyError}
            message={nearbyMessage}
            userLocation={nearbyLocation}
            statusFilter={nearbyStatusFilter}
            categoryFilter={nearbyCategoryFilter}
            votingIncidentId={votingIncidentId}
            onStatusFilterChange={setNearbyStatusFilter}
            onCategoryFilterChange={setNearbyCategoryFilter}
            onRefresh={() => void refreshNearby()}
            onQuickVote={(incident) => void handleQuickVoteNearby(incident)}
            onOpenIncident={(incidentId) => void openIncidentDetail(incidentId)}
          />
        ) : null}

        {activeTab === "mine" ? (
          <MineTab
            incidents={myIncidents}
            loading={loadingMine}
            error={mineError}
            activeCount={mineActiveCount}
            onRefresh={() => void refreshMine(session.token)}
            onOpenIncident={(incidentId) => void openIncidentDetail(incidentId)}
          />
        ) : null}

        {activeTab === "notifications" ? (
          <NotificationsTab
            items={notifications}
            unreadCount={unreadCount}
            loading={notificationLoading}
            markingAll={markingAllRead}
            error={notificationError}
            onRefresh={() => void refreshNotifications(session.token)}
            onMarkAllRead={() => void handleMarkAllRead()}
            onPressItem={(item) => void handleNotificationPress(item)}
          />
        ) : null}

        {activeTab === "profile" ? (
          <ProfileScreen
            session={session}
            onSessionUpdated={handleSessionUpdated}
            onSyncedIncidents={() => {
              void refreshMine(session.token);
              void listPendingReports().then((items) => setPendingCount(items.length));
            }}
            onLogout={handleLogout}
          />
        ) : null}
      </View>

      <IncidentDetailModal
        state={detailState}
        session={session}
        onClose={() =>
          setDetailState({
            incident: null,
            history: [],
            loading: false,
            error: null,
          })
        }
        onIncidentUpdated={handleIncidentUpdated}
      />
    </SafeAreaView>
  );
}

function TabButton({
  active,
  label,
  onPress,
}: {
  active: boolean;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable style={[styles.tabButton, active ? styles.tabButtonActive : null]} onPress={onPress}>
      <Text style={[styles.tabButtonText, active ? styles.tabButtonTextActive : null]}>{label}</Text>
    </Pressable>
  );
}

function MineTab({
  incidents,
  loading,
  error,
  activeCount,
  onRefresh,
  onOpenIncident,
}: {
  incidents: Incident[];
  loading: boolean;
  error: string | null;
  activeCount: number;
  onRefresh: () => void;
  onOpenIncident: (incidentId: string) => void;
}) {
  return (
    <ScrollView contentContainerStyle={styles.scrollContent}>
      <StatsBanner
        title="Phản ánh của tôi"
        body={`Bạn đã gửi ${incidents.length} phản ánh, trong đó có ${activeCount} sự cố đang được xử lý.`}
        actionLabel="Làm mới"
        onPress={onRefresh}
      />
      {loading ? <ActivityIndicator size="large" color="#0f766e" /> : null}
      {error ? <Banner tone="error" message={error} /> : null}
      {!loading && !error && incidents.length === 0 ? (
        <Banner tone="info" message="Tài khoản này chưa có phản ánh nào được gửi." />
      ) : null}
      {incidents.map((incident) => (
        <IncidentCard
          key={incident.id}
          incident={incident}
          onPress={() => onOpenIncident(incident.id)}
        />
      ))}
    </ScrollView>
  );
}

function NearbyTab({
  incidents,
  totalLoaded,
  loading,
  error,
  message,
  userLocation,
  statusFilter,
  categoryFilter,
  votingIncidentId,
  onStatusFilterChange,
  onCategoryFilterChange,
  onRefresh,
  onQuickVote,
  onOpenIncident,
}: {
  incidents: Incident[];
  totalLoaded: number;
  loading: boolean;
  error: string | null;
  message: string | null;
  userLocation: UserCoordinate | null;
  statusFilter: string;
  categoryFilter: string;
  votingIncidentId: string | null;
  onStatusFilterChange: (value: string) => void;
  onCategoryFilterChange: (value: string) => void;
  onRefresh: () => void;
  onQuickVote: (incident: Incident) => void;
  onOpenIncident: (incidentId: string) => void;
}) {
  return (
    <ScrollView contentContainerStyle={styles.scrollContent}>
      <StatsBanner
        title="Sự cố gần bạn"
        body="Định vị GPS để xem các phản ánh trong bán kính 5 km, lọc theo trạng thái và ủng hộ nhanh."
        actionLabel="Định vị lại"
        onPress={onRefresh}
      />

      {userLocation ? <NearbyRadar incidents={incidents} userLocation={userLocation} /> : null}

      <View style={styles.filterBlock}>
        <Text style={styles.filterHeading}>Lọc theo trạng thái</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {STATUS_FILTERS.map((item) => (
            <FilterChip
              key={item.key}
              label={item.label}
              active={statusFilter === item.key}
              onPress={() => onStatusFilterChange(item.key)}
            />
          ))}
        </ScrollView>

        <Text style={styles.filterHeading}>Lọc theo loại sự cố</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          <FilterChip
            label="Tất cả"
            active={categoryFilter === "ALL"}
            onPress={() => onCategoryFilterChange("ALL")}
          />
          {INCIDENT_CATEGORIES.map((cat) => (
            <FilterChip
              key={cat}
              label={CATEGORY_LABELS[cat]}
              active={categoryFilter === cat}
              onPress={() => onCategoryFilterChange(cat)}
            />
          ))}
        </ScrollView>
      </View>

      {loading ? <ActivityIndicator size="large" color="#0f766e" /> : null}
      {error ? <Banner tone="error" message={error} /> : null}
      {message ? <Banner tone="info" message={message} /> : null}
      {!loading && !error && incidents.length === 0 ? (
        <Banner
          tone="info"
          message={
            totalLoaded === 0
              ? "Không tìm thấy sự cố nào trong bán kính 5 km quanh vị trí của bạn."
              : "Không có sự cố nào khớp với bộ lọc đang chọn."
          }
        />
      ) : null}

      {incidents.map((incident) => (
        <IncidentCard
          key={incident.id}
          incident={incident}
          subtitle={userLocation ? formatDistanceVi(distanceKm(userLocation, incident)) : null}
          voting={votingIncidentId === incident.id}
          onQuickVote={() => onQuickVote(incident)}
          onPress={() => onOpenIncident(incident.id)}
        />
      ))}
    </ScrollView>
  );
}

function NotificationsTab({
  items,
  unreadCount,
  loading,
  markingAll,
  error,
  onRefresh,
  onMarkAllRead,
  onPressItem,
}: {
  items: NotificationItem[];
  unreadCount: number;
  loading: boolean;
  markingAll: boolean;
  error: string | null;
  onRefresh: () => void;
  onMarkAllRead: () => void;
  onPressItem: (item: NotificationItem) => void;
}) {
  return (
    <ScrollView contentContainerStyle={styles.scrollContent}>
      <StatsBanner
        title="Thông báo & Cập nhật"
        body="Nhận thông tin về bình luận mới, lượt ủng hộ, phân công xử lý và nghiệm thu sự cố."
        actionLabel="Làm mới"
        onPress={onRefresh}
        secondaryActionLabel={
          unreadCount > 0
            ? markingAll
              ? "Đang xử lý..."
              : "Đánh dấu tất cả đã đọc"
            : undefined
        }
        onSecondaryPress={unreadCount > 0 ? onMarkAllRead : undefined}
        secondaryDisabled={markingAll}
      />
      {loading ? <ActivityIndicator size="large" color="#0f766e" /> : null}
      {error ? <Banner tone="error" message={error} /> : null}
      {!loading && !error && items.length === 0 ? (
        <Banner tone="info" message="Bạn chưa có thông báo nào." />
      ) : null}
      {items.map((item) => (
        <Pressable
          key={item.id}
          style={[styles.card, !item.read ? styles.notificationUnread : null]}
          onPress={() => onPressItem(item)}
        >
          <View style={styles.cardTop}>
            <Text style={styles.cardTitle}>{item.title}</Text>
            {!item.read ? <Badge label="MỚI" tone="blue" /> : null}
          </View>
          <Text style={styles.bodyText}>{item.message}</Text>
          <Text style={styles.metaLine}>{formatDateVi(item.createdAt)}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function FilterChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={[styles.filterChip, active ? styles.filterChipActive : null]}
      onPress={onPress}
    >
      <Text style={[styles.filterChipText, active ? styles.filterChipTextActive : null]}>
        {label}
      </Text>
    </Pressable>
  );
}

function IncidentCard({
  incident,
  subtitle,
  voting,
  onQuickVote,
  onPress,
}: {
  incident: Incident;
  subtitle?: string | null;
  voting?: boolean;
  onQuickVote?: () => void;
  onPress: () => void;
}) {
  const thumbnailUrl = resolveMediaUrl(incident.images?.[0]?.imageUrl);

  return (
    <Pressable style={styles.card} onPress={onPress}>
      <View style={styles.cardMainRow}>
        {thumbnailUrl ? (
          <Image source={{ uri: thumbnailUrl }} style={styles.thumbnail} resizeMode="cover" />
        ) : null}
        <View style={styles.cardInfoCol}>
          <View style={styles.cardTop}>
            <Text style={styles.cardTitle} numberOfLines={2}>
              {incident.title}
            </Text>
            <Badge
              label={formatSeverityLabel(incident.severity)}
              tone={badgeToneForSeverity(incident.severity)}
            />
          </View>
          <Text style={styles.metaLine}>
            {formatCategoryLabel(incident.category)} • {formatStatusLabel(incident.status)} •{" "}
            {incident.district}
          </Text>
          {subtitle ? <Text style={styles.distanceText}>{subtitle}</Text> : null}
        </View>
      </View>

      <Text style={styles.bodyText} numberOfLines={3}>
        {incident.description}
      </Text>

      <View style={styles.cardFooter}>
        <Text style={styles.helperLine}>
          {incident.votes} ủng hộ • {incident.comments} bình luận
        </Text>
        {onQuickVote ? (
          <Pressable
            style={[styles.quickVoteBtn, voting ? styles.buttonDisabled : null]}
            onPress={(event) => {
              event.stopPropagation();
              onQuickVote();
            }}
            disabled={voting}
          >
            <Text style={styles.quickVoteText}>{voting ? "Đang gửi..." : "+1 Ủng hộ"}</Text>
          </Pressable>
        ) : null}
      </View>
    </Pressable>
  );
}

function StatsBanner({
  title,
  body,
  actionLabel,
  onPress,
  secondaryActionLabel,
  onSecondaryPress,
  secondaryDisabled,
}: {
  title: string;
  body: string;
  actionLabel: string;
  onPress: () => void;
  secondaryActionLabel?: string;
  onSecondaryPress?: () => void;
  secondaryDisabled?: boolean;
}) {
  return (
    <View style={styles.bannerPanel}>
      <View style={styles.bannerPanelText}>
        <Text style={styles.bannerPanelTitle}>{title}</Text>
        <Text style={styles.bannerPanelBody}>{body}</Text>
      </View>
      <View style={styles.bannerActions}>
        <Pressable style={styles.bannerPanelButton} onPress={onPress}>
          <Text style={styles.bannerPanelButtonText}>{actionLabel}</Text>
        </Pressable>
        {secondaryActionLabel && onSecondaryPress ? (
          <Pressable
            style={[
              styles.bannerSecondaryButton,
              secondaryDisabled ? styles.buttonDisabled : null,
            ]}
            onPress={onSecondaryPress}
            disabled={secondaryDisabled}
          >
            <Text style={styles.bannerSecondaryButtonText}>{secondaryActionLabel}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function NearbyRadar({
  incidents,
  userLocation,
}: {
  incidents: Incident[];
  userLocation: UserCoordinate;
}) {
  const radiusKm = 5;
  const points = incidents
    .map((incident) => projectToRadar(userLocation, incident, radiusKm))
    .filter((point) => point !== null);

  return (
    <View style={styles.radarCard}>
      <Text style={styles.sectionTitleSmall}>Radar khu vực lân cận</Text>
      <View style={styles.radarFrame}>
        <View style={styles.radarRingLarge} />
        <View style={styles.radarRingMedium} />
        <View style={styles.radarRingSmall} />
        <View style={styles.radarCrossHorizontal} />
        <View style={styles.radarCrossVertical} />
        <View style={styles.radarUserDot} />
        {points.map((point) => (
          <View
            key={point.id}
            style={[
              styles.radarIncidentDot,
              {
                left: point.left,
                top: point.top,
                backgroundColor: point.color,
              },
            ]}
          />
        ))}
      </View>
      <Text style={styles.helperText}>
        Chấm xanh ở tâm là vị trí của bạn. Các điểm sự cố được hiển thị trong bán kính 5 km.
      </Text>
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

function Badge({
  label,
  tone,
}: {
  label: string;
  tone?: "green" | "orange" | "red" | "blue";
}) {
  const currentTone = tone ?? "green";
  return (
    <View
      style={[
        styles.badge,
        currentTone === "orange" ? styles.badgeOrange : null,
        currentTone === "red" ? styles.badgeRed : null,
        currentTone === "blue" ? styles.badgeBlue : null,
      ]}
    >
      <Text style={styles.badgeText}>{label}</Text>
    </View>
  );
}

function badgeToneForSeverity(severity: string): "green" | "orange" | "red" {
  if (severity === "CRITICAL" || severity === "HIGH") {
    return "red";
  }
  if (severity === "MEDIUM") {
    return "orange";
  }
  return "green";
}

function distanceKm(origin: UserCoordinate, incident: Incident): number {
  const latitudeDistance = ((incident.latitude - origin.latitude) * Math.PI) / 180;
  const longitudeDistance = ((incident.longitude - origin.longitude) * Math.PI) / 180;
  const originLatitude = (origin.latitude * Math.PI) / 180;
  const incidentLatitude = (incident.latitude * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const halfChord =
    Math.sin(latitudeDistance / 2) ** 2 +
    Math.cos(originLatitude) * Math.cos(incidentLatitude) * Math.sin(longitudeDistance / 2) ** 2;
  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(halfChord), Math.sqrt(1 - halfChord));
}

function projectToRadar(userLocation: UserCoordinate, incident: Incident, radiusKm: number) {
  const latKm = (incident.latitude - userLocation.latitude) * 111.32;
  const lngKm =
    (incident.longitude - userLocation.longitude) *
    111.32 *
    Math.cos((userLocation.latitude * Math.PI) / 180);
  const distance = Math.sqrt(latKm ** 2 + lngKm ** 2);
  if (distance > radiusKm) {
    return null;
  }

  const scale = 92 / radiusKm;
  const center = 110;
  return {
    id: incident.id,
    left: center + lngKm * scale,
    top: center - latKm * scale,
    color: incident.severity === "CRITICAL" || incident.severity === "HIGH" ? "#ef4444" : "#f59e0b",
  };
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f7f4ea",
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f7f4ea",
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
  },
  headerTextWrap: {
    flex: 1,
    gap: 3,
  },
  eyebrow: {
    fontSize: 12,
    letterSpacing: 1,
    textTransform: "uppercase",
    color: "#0f766e",
    fontWeight: "700",
  },
  title: {
    fontSize: 22,
    lineHeight: 28,
    color: "#1d2939",
    fontWeight: "800",
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
    color: "#475467",
  },
  ghostButton: {
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    backgroundColor: "#ffffff",
  },
  ghostButtonText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#1d2939",
  },
  tabScroll: {
    flexGrow: 0,
  },
  tabRow: {
    paddingHorizontal: 20,
    paddingVertical: 4,
    flexDirection: "row",
    gap: 8,
  },
  tabButton: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#d8dee7",
    backgroundColor: "#ffffff",
    alignItems: "center",
  },
  tabButtonActive: {
    backgroundColor: "#0f766e",
    borderColor: "#0f766e",
  },
  tabButtonText: {
    color: "#344054",
    fontWeight: "700",
    fontSize: 13,
  },
  tabButtonTextActive: {
    color: "#f8fafc",
  },
  bodyContainer: {
    flex: 1,
  },
  scrollContent: {
    padding: 20,
    gap: 14,
    paddingBottom: 32,
  },
  filterBlock: {
    gap: 8,
  },
  filterHeading: {
    fontSize: 13,
    fontWeight: "700",
    color: "#344054",
  },
  filterRow: {
    flexDirection: "row",
    gap: 8,
  },
  filterChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d0d5dd",
    backgroundColor: "#ffffff",
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  filterChipActive: {
    borderColor: "#0f766e",
    backgroundColor: "#f0fdfa",
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#475467",
  },
  filterChipTextActive: {
    color: "#0f766e",
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: "#e4e7ec",
  },
  cardMainRow: {
    flexDirection: "row",
    gap: 12,
    alignItems: "flex-start",
  },
  thumbnail: {
    width: 72,
    height: 72,
    borderRadius: 12,
    backgroundColor: "#e2e8f0",
  },
  cardInfoCol: {
    flex: 1,
    gap: 4,
  },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 8,
  },
  cardTitle: {
    flex: 1,
    fontSize: 17,
    lineHeight: 23,
    fontWeight: "800",
    color: "#101828",
  },
  metaLine: {
    fontSize: 12,
    color: "#667085",
  },
  distanceText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#0f766e",
  },
  helperLine: {
    fontSize: 13,
    color: "#475467",
  },
  helperText: {
    fontSize: 13,
    color: "#667085",
  },
  bodyText: {
    fontSize: 14,
    lineHeight: 21,
    color: "#344054",
  },
  cardFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
    paddingTop: 4,
  },
  quickVoteBtn: {
    backgroundColor: "#f0fdfa",
    borderWidth: 1,
    borderColor: "#0f766e",
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  quickVoteText: {
    color: "#0f766e",
    fontWeight: "800",
    fontSize: 12,
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  badge: {
    borderRadius: 999,
    backgroundColor: "#ecfdf3",
    paddingHorizontal: 10,
    paddingVertical: 5,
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
    fontSize: 11,
    color: "#027a48",
    fontWeight: "800",
  },
  banner: {
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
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
    fontSize: 14,
    lineHeight: 20,
  },
  bannerPanel: {
    borderRadius: 18,
    backgroundColor: "#0f172a",
    padding: 16,
    gap: 12,
  },
  bannerPanelText: {
    gap: 6,
  },
  bannerPanelTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#f8fafc",
  },
  bannerPanelBody: {
    fontSize: 14,
    lineHeight: 20,
    color: "#cbd5e1",
  },
  bannerActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  bannerPanelButton: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "#14b8a6",
  },
  bannerPanelButtonText: {
    color: "#052e2b",
    fontWeight: "800",
  },
  bannerSecondaryButton: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.12)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.28)",
  },
  bannerSecondaryButtonText: {
    color: "#f8fafc",
    fontWeight: "700",
  },
  radarCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: "#e4e7ec",
  },
  sectionTitleSmall: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: "800",
    color: "#101828",
  },
  radarFrame: {
    width: 220,
    height: 220,
    alignSelf: "center",
    borderRadius: 999,
    backgroundColor: "#082f49",
    overflow: "hidden",
  },
  radarRingLarge: {
    position: "absolute",
    top: 18,
    left: 18,
    width: 184,
    height: 184,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
  },
  radarRingMedium: {
    position: "absolute",
    top: 54,
    left: 54,
    width: 112,
    height: 112,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
  },
  radarRingSmall: {
    position: "absolute",
    top: 84,
    left: 84,
    width: 52,
    height: 52,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.22)",
  },
  radarCrossHorizontal: {
    position: "absolute",
    top: 109,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  radarCrossVertical: {
    position: "absolute",
    left: 109,
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  radarUserDot: {
    position: "absolute",
    left: 104,
    top: 104,
    width: 12,
    height: 12,
    borderRadius: 999,
    backgroundColor: "#2dd4bf",
    borderWidth: 2,
    borderColor: "#f8fafc",
  },
  radarIncidentDot: {
    position: "absolute",
    marginLeft: -5,
    marginTop: -5,
    width: 10,
    height: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#ffffff",
  },
  notificationUnread: {
    borderColor: "#93c5fd",
    backgroundColor: "#f8fbff",
  },
});

export default function App() {
  return (
    <SafeAreaProvider>
      <AppShell />
    </SafeAreaProvider>
  );
}
