import { StatusBar } from "expo-status-bar";
import * as Location from "expo-location";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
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
  markNotificationRead,
  register,
  type AuthSession,
  type Incident,
  type NotificationItem,
  type StatusHistoryEntry,
} from "./src/api/client";
import {
  clearStoredSession,
  readStoredSession,
  writeStoredSession,
} from "./src/storage/session";
import { LoginScreen } from "./src/screens/LoginScreen";
import { ReportScreen } from "./src/screens/ReportScreen";

type AuthMode = "login" | "register";
type AppTab = "report" | "nearby" | "mine" | "notifications";

type DetailState = {
  incident: Incident | null;
  history: StatusHistoryEntry[];
  loading: boolean;
  error: string | null;
};

type UserCoordinate = {
  latitude: number;
  longitude: number;
};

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
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notificationLoading, setNotificationLoading] = useState(false);
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [detailState, setDetailState] = useState<DetailState>({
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
    if (!session || activeTab !== "mine") {
      return;
    }

    void refreshMine();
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
    () => myIncidents.filter((incident) => incident.status !== "RESOLVED" && incident.status !== "REJECTED").length,
    [myIncidents],
  );

  async function refreshMine(): Promise<void> {
    if (!session) {
      return;
    }

    setLoadingMine(true);
    setMineError(null);
    try {
      const items = await getMyIncidents(session.token);
      setMyIncidents(items);
    } catch (error: unknown) {
      setMineError(error instanceof Error ? error.message : "Unable to load your reports.");
    } finally {
      setLoadingMine(false);
    }
  }

  async function refreshNearby(): Promise<void> {
    setLoadingNearby(true);
    setNearbyError(null);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setNearbyError("Location permission is required to show nearby incidents.");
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
      setNearbyError(error instanceof Error ? error.message : "Unable to load nearby incidents.");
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
      setNotificationError(error instanceof Error ? error.message : "Unable to load notifications.");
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
      setAuthError(error instanceof Error ? error.message : "Unable to sign in right now.");
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleLogout(): Promise<void> {
    await clearStoredSession();
    setSession(null);
    setMyIncidents([]);
    setNearbyIncidents([]);
    setNotifications([]);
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
        error: error instanceof Error ? error.message : "Unable to load incident details.",
      });
    }
  }

  async function handleNotificationPress(item: NotificationItem): Promise<void> {
    if (!session) {
      return;
    }

    if (!item.read) {
      try {
        const updated = await markNotificationRead(item.id, session.token);
        setNotifications((current) => current.map((entry) => (entry.id === item.id ? updated : entry)));
        setUnreadCount((current) => Math.max(0, current - 1));
      } catch {
        // Leave notification state as-is if marking fails.
      }
    }

    if (item.incidentId) {
      await openIncidentDetail(item.incidentId);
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
          <Text style={styles.eyebrow}>CityPulse Mobile</Text>
          <Text style={styles.title}>Field reporting, nearby map, and live status tracking</Text>
          <Text style={styles.subtitle}>
            Signed in as {session.fullName}. Public incidents: {publicCount ?? "live"}.
          </Text>
        </View>
        <Pressable style={styles.ghostButton} onPress={() => void handleLogout()}>
          <Text style={styles.ghostButtonText}>Log out</Text>
        </Pressable>
      </View>

      <View style={styles.tabRow}>
        <TabButton active={activeTab === "report"} label="Report" onPress={() => setActiveTab("report")} />
        <TabButton active={activeTab === "nearby"} label="Nearby" onPress={() => setActiveTab("nearby")} />
        <TabButton active={activeTab === "mine"} label="My reports" onPress={() => setActiveTab("mine")} />
        <TabButton
          active={activeTab === "notifications"}
          label={unreadCount > 0 ? `Alerts (${unreadCount})` : "Alerts"}
          onPress={() => setActiveTab("notifications")}
        />
      </View>

      {activeTab === "report" ? <ReportScreen session={session} onSubmitted={() => void refreshMine()} /> : null}
      {activeTab === "nearby" ? (
        <NearbyTab
          incidents={nearbyIncidents}
          loading={loadingNearby}
          error={nearbyError}
          userLocation={nearbyLocation}
          onRefresh={() => void refreshNearby()}
          onOpenIncident={(incidentId) => void openIncidentDetail(incidentId)}
        />
      ) : null}
      {activeTab === "mine" ? (
        <MineTab
          incidents={myIncidents}
          loading={loadingMine}
          error={mineError}
          activeCount={mineActiveCount}
          onRefresh={() => void refreshMine()}
          onOpenIncident={(incidentId) => void openIncidentDetail(incidentId)}
        />
      ) : null}
      {activeTab === "notifications" ? (
        <NotificationsTab
          items={notifications}
          loading={notificationLoading}
          error={notificationError}
          onRefresh={() => void refreshNotifications(session.token)}
          onPressItem={(item) => void handleNotificationPress(item)}
        />
      ) : null}

      <IncidentDetailModal
        state={detailState}
        onClose={() =>
          setDetailState({
            incident: null,
            history: [],
            loading: false,
            error: null,
          })
        }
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
        title="My tracking"
        body={`You have ${incidents.length} submitted reports, ${activeCount} still in progress.`}
        actionLabel="Refresh"
        onPress={onRefresh}
      />
      {loading ? <ActivityIndicator size="large" color="#0f766e" /> : null}
      {error ? <Banner tone="error" message={error} /> : null}
      {!loading && !error && incidents.length === 0 ? (
        <Banner tone="info" message="No submitted reports yet from this account." />
      ) : null}
      {incidents.map((incident) => (
        <IncidentCard key={incident.id} incident={incident} onPress={() => onOpenIncident(incident.id)} />
      ))}
    </ScrollView>
  );
}

function NearbyTab({
  incidents,
  loading,
  error,
  userLocation,
  onRefresh,
  onOpenIncident,
}: {
  incidents: Incident[];
  loading: boolean;
  error: string | null;
  userLocation: UserCoordinate | null;
  onRefresh: () => void;
  onOpenIncident: (incidentId: string) => void;
}) {
  return (
    <ScrollView contentContainerStyle={styles.scrollContent}>
      <StatsBanner
        title="Nearby incidents"
        body="Use your location to view incidents around you on a lightweight radar map."
        actionLabel="Locate me"
        onPress={onRefresh}
      />
      {userLocation ? <NearbyRadar incidents={incidents} userLocation={userLocation} /> : null}
      {loading ? <ActivityIndicator size="large" color="#0f766e" /> : null}
      {error ? <Banner tone="error" message={error} /> : null}
      {!loading && !error && incidents.length === 0 ? (
        <Banner tone="info" message="No nearby incidents found in the current search radius." />
      ) : null}
      {incidents.map((incident) => (
        <IncidentCard
          key={incident.id}
          incident={incident}
          subtitle={userLocation ? formatDistanceKm(distanceKm(userLocation, incident)) : null}
          onPress={() => onOpenIncident(incident.id)}
        />
      ))}
    </ScrollView>
  );
}

function NotificationsTab({
  items,
  loading,
  error,
  onRefresh,
  onPressItem,
}: {
  items: NotificationItem[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onPressItem: (item: NotificationItem) => void;
}) {
  return (
    <ScrollView contentContainerStyle={styles.scrollContent}>
      <StatsBanner
        title="Notifications"
        body="Updates for comments, votes, assignments, and status changes."
        actionLabel="Refresh"
        onPress={onRefresh}
      />
      {loading ? <ActivityIndicator size="large" color="#0f766e" /> : null}
      {error ? <Banner tone="error" message={error} /> : null}
      {!loading && !error && items.length === 0 ? <Banner tone="info" message="No notifications yet." /> : null}
      {items.map((item) => (
        <Pressable
          key={item.id}
          style={[styles.card, !item.read ? styles.notificationUnread : null]}
          onPress={() => onPressItem(item)}
        >
          <View style={styles.cardTop}>
            <Text style={styles.cardTitle}>{item.title}</Text>
            {!item.read ? <Badge label="NEW" tone="blue" /> : null}
          </View>
          <Text style={styles.bodyText}>{item.message}</Text>
          <Text style={styles.metaLine}>{formatDate(item.createdAt)}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function IncidentCard({
  incident,
  subtitle,
  onPress,
}: {
  incident: Incident;
  subtitle?: string | null;
  onPress: () => void;
}) {
  return (
    <Pressable style={styles.card} onPress={onPress}>
      <View style={styles.cardTop}>
        <Text style={styles.cardTitle}>{incident.title}</Text>
        <Badge label={incident.severity} tone={badgeToneForSeverity(incident.severity)} />
      </View>
      <Text style={styles.metaLine}>
        {incident.category} | {incident.status} | {incident.district}
      </Text>
      {subtitle ? <Text style={styles.helperLine}>{subtitle}</Text> : null}
      <Text style={styles.bodyText} numberOfLines={3}>
        {incident.description}
      </Text>
    </Pressable>
  );
}

function IncidentDetailModal({
  state,
  onClose,
}: {
  state: DetailState;
  onClose: () => void;
}) {
  return (
    <Modal visible={state.loading || state.incident !== null || state.error !== null} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalSheet}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Incident detail</Text>
            <Pressable style={styles.ghostButton} onPress={onClose}>
              <Text style={styles.ghostButtonText}>Close</Text>
            </Pressable>
          </View>

          {state.loading ? <ActivityIndicator size="large" color="#0f766e" /> : null}
          {state.error ? <Banner tone="error" message={state.error} /> : null}

          {state.incident ? (
            <ScrollView contentContainerStyle={styles.modalContent}>
              <View style={styles.card}>
                <View style={styles.cardTop}>
                  <Text style={styles.cardTitle}>{state.incident.title}</Text>
                  <Badge label={state.incident.status} tone="blue" />
                </View>
                <Text style={styles.metaLine}>
                  {state.incident.category} | {state.incident.district} | {formatDate(state.incident.createdAt)}
                </Text>
                <Text style={styles.bodyText}>{state.incident.description}</Text>
                <Text style={styles.helperLine}>{state.incident.address}</Text>
                <Text style={styles.helperLine}>
                  Votes {state.incident.votes} | Comments {state.incident.comments}
                </Text>
                {state.incident.assignedToName ? (
                  <Text style={styles.helperLine}>Assigned to {state.incident.assignedToName}</Text>
                ) : null}
                {state.incident.resolutionNote ? (
                  <Text style={styles.helperLine}>Resolution note: {state.incident.resolutionNote}</Text>
                ) : null}
              </View>

              <View style={styles.card}>
                <Text style={styles.sectionTitleSmall}>Status timeline</Text>
                {state.history.length === 0 ? (
                  <Text style={styles.bodyText}>No status history recorded yet.</Text>
                ) : (
                  state.history.map((entry) => (
                    <View key={entry.id} style={styles.timelineRow}>
                      <View style={styles.timelineDot} />
                      <View style={styles.timelineBody}>
                        <Text style={styles.timelineTitle}>{entry.newStatus.replaceAll("_", " ")}</Text>
                        <Text style={styles.metaLine}>{formatDate(entry.createdAt)}</Text>
                        {entry.note ? <Text style={styles.bodyText}>{entry.note}</Text> : null}
                        {entry.changedByName ? <Text style={styles.helperLine}>By {entry.changedByName}</Text> : null}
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

function StatsBanner({
  title,
  body,
  actionLabel,
  onPress,
}: {
  title: string;
  body: string;
  actionLabel: string;
  onPress: () => void;
}) {
  return (
    <View style={styles.bannerPanel}>
      <View style={styles.bannerPanelText}>
        <Text style={styles.bannerPanelTitle}>{title}</Text>
        <Text style={styles.bannerPanelBody}>{body}</Text>
      </View>
      <Pressable style={styles.bannerPanelButton} onPress={onPress}>
        <Text style={styles.bannerPanelButtonText}>{actionLabel}</Text>
      </Pressable>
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
      <Text style={styles.sectionTitleSmall}>Nearby radar</Text>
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
      <Text style={styles.helperText}>Center dot is your position. Incidents are projected within a 5 km radius.</Text>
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

function formatDistanceKm(distance: number): string {
  if (distance < 1) {
    return `${Math.round(distance * 1000)} m away`;
  }
  return `${distance.toFixed(distance < 10 ? 1 : 0)} km away`;
}

function formatDate(value: string): string {
  try {
    return new Date(value).toLocaleString();
  } catch {
    return value;
  }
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
    paddingTop: 20,
    paddingBottom: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
  },
  headerTextWrap: {
    flex: 1,
    gap: 4,
  },
  eyebrow: {
    fontSize: 12,
    letterSpacing: 1,
    textTransform: "uppercase",
    color: "#0f766e",
    fontWeight: "700",
  },
  title: {
    fontSize: 24,
    lineHeight: 30,
    color: "#1d2939",
    fontWeight: "800",
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: "#475467",
  },
  ghostButton: {
    paddingHorizontal: 14,
    paddingVertical: 10,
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
  tabRow: {
    paddingHorizontal: 20,
    flexDirection: "row",
    gap: 8,
    flexWrap: "wrap",
  },
  tabButton: {
    minWidth: 84,
    paddingHorizontal: 14,
    paddingVertical: 12,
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
  },
  tabButtonTextActive: {
    color: "#f8fafc",
  },
  scrollContent: {
    padding: 20,
    gap: 14,
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 16,
    gap: 8,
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
    textTransform: "capitalize",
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
    fontSize: 15,
    lineHeight: 22,
    color: "#344054",
  },
  badge: {
    borderRadius: 999,
    backgroundColor: "#ecfdf3",
    paddingHorizontal: 10,
    paddingVertical: 6,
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
  bannerPanelButton: {
    alignSelf: "flex-start",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "#14b8a6",
  },
  bannerPanelButtonText: {
    color: "#052e2b",
    fontWeight: "800",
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
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.42)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    maxHeight: "88%",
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
  modalContent: {
    gap: 14,
    paddingBottom: 20,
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
    textTransform: "capitalize",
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
