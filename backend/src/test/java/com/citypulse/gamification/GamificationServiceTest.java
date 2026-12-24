package com.citypulse.gamification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.citypulse.incidents.Incident;
import com.citypulse.incidents.IncidentRepository;
import com.citypulse.users.Role;
import com.citypulse.users.User;
import com.citypulse.users.UserRepository;
import com.citypulse.votes.VoteRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.util.ReflectionTestUtils;

@ExtendWith(MockitoExtension.class)
class GamificationServiceTest {
  @Mock
  private UserRepository users;

  @Mock
  private CivicXpEventRepository xpEvents;

  @Mock
  private IncidentRepository incidents;

  @Mock
  private VoteRepository votes;

  @InjectMocks
  private GamificationService gamificationService;

  @Test
  void awardXpIncrementsUserXpAndRecordsEvent() {
    User user = user(UUID.randomUUID(), "citizen@citypulse.vn", "Nguyen Van A", 20);
    Incident incident = new Incident();
    ReflectionTestUtils.setField(incident, "id", UUID.randomUUID());

    gamificationService.awardXp(user, incident, "REPORT_CREATED", GamificationService.XP_REPORT_CREATED, "New report");

    assertThat(user.getCivicXp()).isEqualTo(35);
    verify(users).save(user);
    ArgumentCaptor<CivicXpEvent> captor = ArgumentCaptor.forClass(CivicXpEvent.class);
    verify(xpEvents).save(captor.capture());
    assertThat(captor.getValue().getAction()).isEqualTo("REPORT_CREATED");
    assertThat(captor.getValue().getPoints()).isEqualTo(15);
  }

  @Test
  void myProfileComputesRankAndUnlocksVietnameseBadges() {
    UUID id1 = UUID.randomUUID();
    UUID id2 = UUID.randomUUID();
    User topUser = user(id1, "top@citypulse.vn", "Top Citizen", 200);
    User target = user(id2, "citizen@citypulse.vn", "Active Citizen", 60);

    when(users.findByEmailIgnoreCase("citizen@citypulse.vn")).thenReturn(Optional.of(target));
    when(incidents.countByReporterId(id2)).thenReturn(3L);
    when(votes.countByUserId(id2)).thenReturn(5L);
    when(xpEvents.countByUserIdAndAction(id2, "RESOLUTION_VERIFIED")).thenReturn(1L);
    when(users.findByActiveTrueOrderByCivicXpDescCreatedAtAsc(PageRequest.of(0, 500)))
        .thenReturn(List.of(topUser, target));

    GamificationProfileResponse profile = gamificationService.myProfile("citizen@citypulse.vn");

    assertThat(profile.civicXp()).isEqualTo(60);
    assertThat(profile.rank()).isEqualTo(2);
    assertThat(profile.badges())
        .filteredOn(BadgeDto::earned)
        .extracting(BadgeDto::code)
        .containsExactlyInAnyOrder("NGUOI_GAC_PHO", "THO_SAN_O_GA", "KIEM_CHUNG_VIEN");
  }

  @Test
  void leaderboardMapsCitizensAndDistrictActivity() {
    User u1 = user(UUID.randomUUID(), "a@citypulse.vn", "Citizen A", 160);
    User u2 = user(UUID.randomUUID(), "b@citypulse.vn", "Citizen B", 40);

    when(users.findByActiveTrueOrderByCivicXpDescCreatedAtAsc(PageRequest.of(0, 10)))
        .thenReturn(List.of(u1, u2));
    when(incidents.countDistrictActivity()).thenReturn(List.of(
        new Object[] {"Quận 1", 12L, 8L},
        new Object[] {"Hoàn Kiếm", 7L, 5L}));

    LeaderboardResponse leaderboard = gamificationService.leaderboard(10);

    assertThat(leaderboard.topCitizens()).hasSize(2);
    assertThat(leaderboard.topCitizens().get(0).rank()).isEqualTo(1);
    assertThat(leaderboard.topCitizens().get(0).topBadge()).isEqualTo("Chiến Binh Đô Thị");
    assertThat(leaderboard.topCitizens().get(1).topBadge()).isEqualTo("Người Gác Phố");
    assertThat(leaderboard.topDistricts()).containsExactly(
        new DistrictActivityDto("Quận 1", 12L, 8L),
        new DistrictActivityDto("Hoàn Kiếm", 7L, 5L));
  }

  private User user(UUID id, String email, String fullName, int xp) {
    User user = new User();
    ReflectionTestUtils.setField(user, "id", id);
    user.setEmail(email);
    user.setFullName(fullName);
    user.setRole(Role.CITIZEN);
    user.setCivicXp(xp);
    return user;
  }
}
