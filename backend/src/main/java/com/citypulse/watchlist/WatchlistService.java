package com.citypulse.watchlist;

import com.citypulse.common.ApiException;
import com.citypulse.incidents.Incident;
import com.citypulse.incidents.IncidentRepository;
import com.citypulse.incidents.IncidentResponse;
import com.citypulse.incidents.IncidentService;
import com.citypulse.users.User;
import com.citypulse.users.UserRepository;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class WatchlistService {
  private static final int MAX_WATCHED_AREAS_PER_USER = 5;
  private static final int DEFAULT_RADIUS_METERS = 2000;
  private static final int MIN_RADIUS_METERS = 500;
  private static final int MAX_RADIUS_METERS = 10_000;
  private static final int LOCK_STRIPES = 256;
  private static final Object[] USER_LOCK_STRIPES = initLockStripes();

  private final IncidentSubscriptionRepository subscriptions;
  private final WatchedAreaRepository watchedAreas;
  private final IncidentRepository incidents;
  private final UserRepository users;
  private final IncidentService incidentService;

  public WatchlistService(
      IncidentSubscriptionRepository subscriptions,
      WatchedAreaRepository watchedAreas,
      IncidentRepository incidents,
      UserRepository users,
      IncidentService incidentService) {
    this.subscriptions = subscriptions;
    this.watchedAreas = watchedAreas;
    this.incidents = incidents;
    this.users = users;
    this.incidentService = incidentService;
  }

  private static Object[] initLockStripes() {
    Object[] stripes = new Object[LOCK_STRIPES];
    for (int i = 0; i < LOCK_STRIPES; i++) {
      stripes[i] = new Object();
    }
    return stripes;
  }

  @Transactional(readOnly = true)
  public List<IncidentResponse> listWatchedIncidents(String userEmail) {
    return subscriptions.findByUserEmailOrderByCreatedAtDesc(userEmail).stream()
        .map(sub -> incidentService.toResponse(sub.getIncident()))
        .toList();
  }

  @Transactional(readOnly = true)
  public WatchStatusResponse watchStatus(UUID incidentId, String userEmail) {
    incidentService.find(incidentId);
    User user = requireUser(userEmail);
    boolean watching = subscriptions.existsByIncidentIdAndUserId(incidentId, user.getId());
    long count = subscriptions.countByIncidentId(incidentId);
    return new WatchStatusResponse(watching, count);
  }

  public WatchStatusResponse watchIncident(UUID incidentId, String userEmail) {
    Incident incident = incidentService.find(incidentId);
    User user = requireUser(userEmail);
    if (!subscriptions.existsByIncidentIdAndUserId(incidentId, user.getId())) {
      IncidentSubscription subscription = new IncidentSubscription();
      subscription.setIncident(incident);
      subscription.setUser(user);
      try {
        subscriptions.save(subscription);
      } catch (DataIntegrityViolationException ignored) {
        // Concurrent watch requests for the same (user, incident) are idempotent.
      }
    }
    return new WatchStatusResponse(true, subscriptions.countByIncidentId(incidentId));
  }

  @Transactional
  public WatchStatusResponse unwatchIncident(UUID incidentId, String userEmail) {
    incidentService.find(incidentId);
    User user = requireUser(userEmail);
    subscriptions.findByIncidentIdAndUserId(incidentId, user.getId())
        .ifPresent(subscriptions::delete);
    return new WatchStatusResponse(false, subscriptions.countByIncidentId(incidentId));
  }

  @Transactional(readOnly = true)
  public List<WatchedAreaResponse> listWatchedAreas(String userEmail) {
    List<WatchedArea> areas = watchedAreas.findByUserEmailIgnoreCaseOrderByCreatedAtDesc(userEmail);
    if (areas.isEmpty()) {
      return List.of();
    }
    return areas.stream()
        .map(area -> toResponse(area, countMatchingOpen(area)))
        .toList();
  }

  public WatchedAreaResponse createWatchedArea(CreateWatchedAreaRequest request, String userEmail) {
    User user = requireUser(userEmail);
    BigDecimal lat = request.latitude();
    BigDecimal lon = request.longitude();
    if ((lat == null) != (lon == null)) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST,
          "Vĩ độ và kinh độ phải được cung cấp cùng nhau hoặc đều để trống");
    }
    if (lat != null && lon != null) {
      double latVal = lat.doubleValue();
      double lonVal = lon.doubleValue();
      if (!Double.isFinite(latVal) || latVal < -90.0 || latVal > 90.0
          || !Double.isFinite(lonVal) || lonVal < -180.0 || lonVal > 180.0) {
        throw new ApiException(HttpStatus.BAD_REQUEST, "Tọa độ khu vực theo dõi không hợp lệ");
      }
    }

    int radius = request.radiusMeters() == null ? DEFAULT_RADIUS_METERS : request.radiusMeters();
    if (radius < MIN_RADIUS_METERS || radius > MAX_RADIUS_METERS) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST,
          "Bán kính theo dõi phải nằm trong khoảng 500 đến 10000 mét");
    }

    WatchedArea saved;
    synchronized (lockForUser(user.getId())) {
      if (watchedAreas.countByUserId(user.getId()) >= MAX_WATCHED_AREAS_PER_USER) {
        throw new ApiException(
            HttpStatus.CONFLICT,
            "Mỗi tài khoản chỉ có thể theo dõi tối đa 5 khu vực");
      }

      WatchedArea area = new WatchedArea();
      area.setUser(user);
      area.setLabel(request.label().trim());
      area.setDistrict(request.district().trim());
      area.setLatitude(lat);
      area.setLongitude(lon);
      area.setRadiusMeters(radius);
      saved = watchedAreas.save(area);
    }

    return toResponse(saved, countMatchingOpen(saved));
  }

  @Transactional
  public void deleteWatchedArea(UUID areaId, String userEmail) {
    User user = requireUser(userEmail);
    WatchedArea area = watchedAreas.findById(areaId)
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy khu vực theo dõi"));
    if (area.getUser() == null || !area.getUser().getId().equals(user.getId())) {
      throw new ApiException(HttpStatus.FORBIDDEN, "Bạn không có quyền xóa khu vực theo dõi này");
    }
    watchedAreas.delete(area);
  }

  private Object lockForUser(UUID userId) {
    int idx = userId == null ? 0 : Math.floorMod(userId.hashCode(), LOCK_STRIPES);
    return USER_LOCK_STRIPES[idx];
  }

  private User requireUser(String userEmail) {
    return users.findByEmailIgnoreCase(userEmail)
        .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "User not found"));
  }

  private WatchedAreaResponse toResponse(WatchedArea area, long matchingOpenCount) {
    return new WatchedAreaResponse(
        area.getId(),
        area.getLabel(),
        area.getDistrict(),
        area.getLatitude(),
        area.getLongitude(),
        area.getRadiusMeters(),
        matchingOpenCount,
        area.getCreatedAt());
  }

  private long countMatchingOpen(WatchedArea area) {
    String district = area.getDistrict() == null ? "" : area.getDistrict().trim();
    if (area.getLatitude() != null && area.getLongitude() != null) {
      return incidents.countOpenMatchingAreaWithCoordinates(
          district,
          area.getLatitude().doubleValue(),
          area.getLongitude().doubleValue(),
          area.getRadiusMeters());
    }
    return incidents.countOpenByDistrict(district);
  }
}
