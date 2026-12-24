package com.citypulse.gamification;

import com.citypulse.common.ApiException;
import com.citypulse.incidents.Incident;
import com.citypulse.incidents.IncidentRepository;
import com.citypulse.users.User;
import com.citypulse.users.UserRepository;
import com.citypulse.votes.VoteRepository;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class GamificationService {
  public static final int XP_REPORT_CREATED = 15;
  public static final int XP_VOTE_CAST = 2;
  public static final int XP_COMMENT_CREATED = 3;
  public static final int XP_RESOLUTION_VERIFIED = 10;
  public static final int XP_REPORT_CONFIRMED = 20;
  public static final int XP_REPORT_RESOLVED = 25;

  private final UserRepository users;
  private final CivicXpEventRepository xpEvents;
  private final IncidentRepository incidents;
  private final VoteRepository votes;

  public GamificationService(
      UserRepository users,
      CivicXpEventRepository xpEvents,
      IncidentRepository incidents,
      VoteRepository votes) {
    this.users = users;
    this.xpEvents = xpEvents;
    this.incidents = incidents;
    this.votes = votes;
  }

  @Transactional
  public void awardXp(User user, Incident incident, String action, int points, String note) {
    if (user == null || user.getId() == null || points <= 0) {
      return;
    }
    user.setCivicXp(user.getCivicXp() + points);
    users.save(user);

    CivicXpEvent event = new CivicXpEvent();
    event.setUser(user);
    event.setIncident(incident);
    event.setAction(action);
    event.setPoints(points);
    event.setNote(note);
    xpEvents.save(event);
  }

  @Transactional(readOnly = true)
  public GamificationProfileResponse myProfile(String email) {
    User user = users.findByEmailIgnoreCase(email)
        .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "User not found"));

    long reportsCount = incidents.countByReporterId(user.getId());
    long votesCount = votes.countByUserId(user.getId());
    long verificationsCount = xpEvents.countByUserIdAndAction(user.getId(), "RESOLUTION_VERIFIED");
    List<BadgeDto> badges = computeBadges(user.getCivicXp(), reportsCount, votesCount, verificationsCount);
    int rank = computeRank(user.getId(), user.getCivicXp());

    return new GamificationProfileResponse(
        user.getId(),
        user.getFullName(),
        user.getCivicXp(),
        rank,
        badges,
        reportsCount,
        votesCount,
        verificationsCount);
  }

  @Transactional(readOnly = true)
  public LeaderboardResponse leaderboard(int limit) {
    int safeLimit = Math.max(1, Math.min(limit, 50));
    List<User> topUsers = users.findByActiveTrueOrderByCivicXpDescCreatedAtAsc(PageRequest.of(0, safeLimit));
    List<LeaderboardUserDto> topCitizens = new ArrayList<>();
    for (int index = 0; index < topUsers.size(); index++) {
      User u = topUsers.get(index);
      topCitizens.add(new LeaderboardUserDto(
          u.getId(),
          u.getFullName(),
          u.getCivicXp(),
          index + 1,
          primaryBadgeName(u.getCivicXp())));
    }

    List<DistrictActivityDto> topDistricts = incidents.countDistrictActivity().stream()
        .map(row -> new DistrictActivityDto(
            (String) row[0],
            ((Number) row[1]).longValue(),
            ((Number) row[2]).longValue()))
        .toList();

    return new LeaderboardResponse(topCitizens, topDistricts);
  }

  private int computeRank(UUID userId, int civicXp) {
    List<User> ranked = users.findByActiveTrueOrderByCivicXpDescCreatedAtAsc(PageRequest.of(0, 500));
    for (int i = 0; i < ranked.size(); i++) {
      if (ranked.get(i).getId().equals(userId)) {
        return i + 1;
      }
    }
    return (int) ranked.stream().filter(u -> u.getCivicXp() > civicXp).count() + 1;
  }

  List<BadgeDto> computeBadges(int civicXp, long reportsCount, long votesCount, long verificationsCount) {
    return List.of(
        new BadgeDto(
            "NGUOI_GAC_PHO",
            "Người Gác Phố",
            "Gửi ít nhất 1 báo cáo sự cố hoặc đạt 15 XP đóng góp cộng đồng.",
            reportsCount >= 1 || civicXp >= 15),
        new BadgeDto(
            "THO_SAN_O_GA",
            "Thợ Săn Ổ Gà",
            "Gửi từ 3 báo cáo sự cố trở lên hoặc đạt 50 XP.",
            reportsCount >= 3 || civicXp >= 50),
        new BadgeDto(
            "KIEM_CHUNG_VIEN",
            "Kiểm Chứng Viên",
            "Xác minh kết quả sửa chữa hoặc tham gia 5 lượt bình chọn sự cố.",
            verificationsCount >= 1 || votesCount >= 5),
        new BadgeDto(
            "CHIEN_BINH_DO_THI",
            "Chiến Binh Đô Thị",
            "Đạt mốc 150 XP cống hiến cho đô thị xanh sạch đẹp.",
            civicXp >= 150));
  }

  private String primaryBadgeName(int civicXp) {
    if (civicXp >= 150) {
      return "Chiến Binh Đô Thị";
    }
    if (civicXp >= 50) {
      return "Thợ Săn Ổ Gà";
    }
    if (civicXp >= 15) {
      return "Người Gác Phố";
    }
    return "Công Dân Tích Cực";
  }
}
