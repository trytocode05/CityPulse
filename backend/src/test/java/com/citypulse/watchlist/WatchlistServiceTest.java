package com.citypulse.watchlist;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.citypulse.common.ApiException;
import com.citypulse.incidents.Incident;
import com.citypulse.incidents.IncidentRepository;
import com.citypulse.incidents.IncidentResponse;
import com.citypulse.incidents.IncidentService;
import com.citypulse.incidents.IncidentStatus;
import com.citypulse.incidents.Severity;
import com.citypulse.users.Role;
import com.citypulse.users.User;
import com.citypulse.users.UserRepository;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;

@ExtendWith(MockitoExtension.class)
class WatchlistServiceTest {
  @Mock
  private IncidentSubscriptionRepository subscriptions;

  @Mock
  private WatchedAreaRepository watchedAreas;

  @Mock
  private IncidentRepository incidents;

  @Mock
  private UserRepository users;

  @Mock
  private IncidentService incidentService;

  private WatchlistService watchlistService;
  private User citizen;
  private User otherUser;

  @BeforeEach
  void setUp() {
    watchlistService = new WatchlistService(subscriptions, watchedAreas, incidents, users, incidentService);
    citizen = new User();
    ReflectionTestUtils.setField(citizen, "id", UUID.randomUUID());
    citizen.setEmail("citizen@citypulse.vn");
    citizen.setFullName("Citizen");
    citizen.setRole(Role.CITIZEN);

    otherUser = new User();
    ReflectionTestUtils.setField(otherUser, "id", UUID.randomUUID());
    otherUser.setEmail("other@citypulse.vn");
    otherUser.setFullName("Other");
    otherUser.setRole(Role.CITIZEN);
  }

  @Test
  void watchAndUnwatchIncidentUpdatesSubscriptionAndCount() {
    UUID incidentId = UUID.randomUUID();
    Incident incident = new Incident();
    ReflectionTestUtils.setField(incident, "id", incidentId);
    incident.setDistrict("Hoàn Kiếm");

    when(incidentService.find(incidentId)).thenReturn(incident);
    when(users.findByEmailIgnoreCase("citizen@citypulse.vn")).thenReturn(Optional.of(citizen));
    when(subscriptions.existsByIncidentIdAndUserId(incidentId, citizen.getId())).thenReturn(false);
    when(subscriptions.countByIncidentId(incidentId)).thenReturn(1L);

    WatchStatusResponse watched = watchlistService.watchIncident(incidentId, "citizen@citypulse.vn");
    assertThat(watched.watching()).isTrue();
    assertThat(watched.watcherCount()).isEqualTo(1L);
    verify(subscriptions).save(any(IncidentSubscription.class));

    IncidentSubscription existing = new IncidentSubscription();
    existing.setIncident(incident);
    existing.setUser(citizen);
    when(subscriptions.findByIncidentIdAndUserId(incidentId, citizen.getId())).thenReturn(Optional.of(existing));
    when(subscriptions.countByIncidentId(incidentId)).thenReturn(0L);

    WatchStatusResponse unwatched = watchlistService.unwatchIncident(incidentId, "citizen@citypulse.vn");
    assertThat(unwatched.watching()).isFalse();
    assertThat(unwatched.watcherCount()).isZero();
    verify(subscriptions).delete(existing);

    // Concurrent duplicate watch (DataIntegrityViolationException) stays idempotent
    when(subscriptions.existsByIncidentIdAndUserId(incidentId, citizen.getId())).thenReturn(false);
    when(subscriptions.save(any(IncidentSubscription.class)))
        .thenThrow(new DataIntegrityViolationException("duplicate key"));
    when(subscriptions.countByIncidentId(incidentId)).thenReturn(1L);

    WatchStatusResponse concurrentWatched = watchlistService.watchIncident(incidentId, "citizen@citypulse.vn");
    assertThat(concurrentWatched.watching()).isTrue();
    assertThat(concurrentWatched.watcherCount()).isEqualTo(1L);
  }

  @Test
  void watchedAreaValidatesLimitPairedCoordinatesRadiusAndOwnerDelete() {
    when(users.findByEmailIgnoreCase("citizen@citypulse.vn")).thenReturn(Optional.of(citizen));

    // Max 5 limit -> 409
    when(watchedAreas.countByUserId(citizen.getId())).thenReturn(5L);
    assertThatThrownBy(() -> watchlistService.createWatchedArea(
        new CreateWatchedAreaRequest("Nhà", "Hoàn Kiếm", null, null, 2000),
        "citizen@citypulse.vn"))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.CONFLICT);

    when(watchedAreas.countByUserId(citizen.getId())).thenReturn(1L);
    // Half-specified coordinate -> 400
    assertThatThrownBy(() -> watchlistService.createWatchedArea(
        new CreateWatchedAreaRequest("Nhà", "Hoàn Kiếm", BigDecimal.valueOf(21.0285), null, 2000),
        "citizen@citypulse.vn"))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);

    // Out-of-range radius -> 400
    assertThatThrownBy(() -> watchlistService.createWatchedArea(
        new CreateWatchedAreaRequest("Nhà", "Hoàn Kiếm", null, null, 100),
        "citizen@citypulse.vn"))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);

    // Valid creation counts matching open incidents via targeted repository query
    when(incidents.countOpenMatchingAreaWithCoordinates("Hoàn Kiếm", 21.0285, 105.8542, 2000))
        .thenReturn(1L);
    when(watchedAreas.save(any(WatchedArea.class))).thenAnswer(inv -> {
      WatchedArea area = inv.getArgument(0);
      ReflectionTestUtils.setField(area, "id", UUID.randomUUID());
      return area;
    });

    WatchedAreaResponse created = watchlistService.createWatchedArea(
        new CreateWatchedAreaRequest("Nhà riêng", "Hoàn Kiếm", BigDecimal.valueOf(21.0285), BigDecimal.valueOf(105.8542), 2000),
        "citizen@citypulse.vn");
    assertThat(created.label()).isEqualTo("Nhà riêng");
    assertThat(created.matchingOpenCount()).isEqualTo(1L);

    // Owner-only delete -> 403 for another user
    UUID areaId = created.id();
    WatchedArea ownedByOther = new WatchedArea();
    ReflectionTestUtils.setField(ownedByOther, "id", areaId);
    ownedByOther.setUser(otherUser);
    when(watchedAreas.findById(areaId)).thenReturn(Optional.of(ownedByOther));

    assertThatThrownBy(() -> watchlistService.deleteWatchedArea(areaId, "citizen@citypulse.vn"))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.FORBIDDEN);
    verify(watchedAreas, never()).delete(any());
  }

  @Test
  void listWatchedIncidentsMapsSubscriptions() {
    UUID incidentId = UUID.randomUUID();
    Incident incident = new Incident();
    ReflectionTestUtils.setField(incident, "id", incidentId);
    IncidentSubscription sub = new IncidentSubscription();
    sub.setIncident(incident);
    sub.setUser(citizen);

    IncidentResponse dto = new IncidentResponse(
        incidentId, "Ổ gà", "Mô tả", "pothole", Severity.HIGH, IncidentStatus.REPORTED,
        "Hoàn Kiếm", "Đinh Tiên Hoàng", BigDecimal.valueOf(21.0285), BigDecimal.valueOf(105.8542),
        Instant.now(), citizen.getId(), "Citizen", null, null, null, null, List.of(), 0L, 0L);

    when(subscriptions.findByUserEmailOrderByCreatedAtDesc("citizen@citypulse.vn")).thenReturn(List.of(sub));
    when(incidentService.toResponse(incident)).thenReturn(dto);

    List<IncidentResponse> result = watchlistService.listWatchedIncidents("citizen@citypulse.vn");
    assertThat(result).hasSize(1);
    assertThat(result.getFirst().id()).isEqualTo(incidentId);
  }

  @Test
  void concurrentCreateWatchedAreaNeverExceedsFiveAreasPerUser() throws Exception {
    when(users.findByEmailIgnoreCase("citizen@citypulse.vn")).thenReturn(Optional.of(citizen));
    AtomicInteger persistedCount = new AtomicInteger(0);
    when(watchedAreas.countByUserId(citizen.getId())).thenAnswer(inv -> (long) persistedCount.get());
    when(watchedAreas.save(any(WatchedArea.class))).thenAnswer(inv -> {
      WatchedArea area = inv.getArgument(0);
      ReflectionTestUtils.setField(area, "id", UUID.randomUUID());
      persistedCount.incrementAndGet();
      return area;
    });

    int threads = 8;
    ExecutorService pool = Executors.newFixedThreadPool(threads);
    CountDownLatch startGate = new CountDownLatch(1);
    List<Future<Boolean>> futures = new ArrayList<>();
    for (int i = 0; i < threads; i++) {
      final int idx = i;
      futures.add(pool.submit(() -> {
        startGate.await();
        try {
          watchlistService.createWatchedArea(
              new CreateWatchedAreaRequest("Khu " + idx, "Hoàn Kiếm", null, null, 2000),
              "citizen@citypulse.vn");
          return true;
        } catch (ApiException ex) {
          assertThat(ex.getStatus()).isEqualTo(HttpStatus.CONFLICT);
          return false;
        }
      }));
    }
    startGate.countDown();

    int successes = 0;
    for (Future<Boolean> f : futures) {
      if (f.get()) {
        successes++;
      }
    }
    pool.shutdown();

    assertThat(successes).isEqualTo(5);
    assertThat(persistedCount.get()).isEqualTo(5);
  }
}
