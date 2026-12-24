package com.citypulse.votes;

import com.citypulse.common.ApiException;
import com.citypulse.gamification.GamificationService;
import com.citypulse.incidents.Incident;
import com.citypulse.incidents.IncidentResponse;
import com.citypulse.incidents.IncidentService;
import com.citypulse.notifications.NotificationService;
import com.citypulse.notifications.NotificationType;
import com.citypulse.realtime.IncidentRealtimeService;
import com.citypulse.users.User;
import com.citypulse.users.UserRepository;
import java.security.Principal;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/incidents/{incidentId}/votes")
public class VoteController {
  private final VoteRepository votes;
  private final IncidentService incidentService;
  private final UserRepository users;
  private final NotificationService notifications;
  private final GamificationService gamificationService;
  private final IncidentRealtimeService realtimeService;

  public VoteController(
      VoteRepository votes,
      IncidentService incidentService,
      UserRepository users,
      NotificationService notifications) {
    this(votes, incidentService, users, notifications, null, null);
  }

  @Autowired
  public VoteController(
      VoteRepository votes,
      IncidentService incidentService,
      UserRepository users,
      NotificationService notifications,
      GamificationService gamificationService,
      IncidentRealtimeService realtimeService) {
    this.votes = votes;
    this.incidentService = incidentService;
    this.users = users;
    this.notifications = notifications;
    this.gamificationService = gamificationService;
    this.realtimeService = realtimeService;
  }

  @PostMapping
  @Transactional
  VoteResponse vote(@PathVariable UUID incidentId, Principal principal) {
    Incident incident = incidentService.find(incidentId);
    User user = users.findByEmailIgnoreCase(principal.getName())
        .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "User not found"));
    if (!votes.existsByIncidentIdAndUserEmailIgnoreCase(incidentId, principal.getName())) {
      Vote vote = new Vote();
      vote.setIncident(incident);
      vote.setUser(user);
      votes.save(vote);
      if (gamificationService != null) {
        gamificationService.awardXp(user, incident, "VOTE_CAST", GamificationService.XP_VOTE_CAST,
            "Xác nhận sự cố cộng đồng");
      }
      notifications.notifyReporter(
          incident,
          NotificationType.INCIDENT_VOTED,
          "New upvote on your report",
          user.getFullName() + " upvoted: " + incident.getTitle(),
          principal.getName());
    }
    long voteCount = votes.countByIncidentId(incidentId);
    if (voteCount >= 5) {
      IncidentResponse confirmed = incidentService.confirmFromVotes(incidentId, principal.getName());
      if (realtimeService != null) {
        realtimeService.publishVoteUpdated(incidentId, voteCount, confirmed.status().name());
      }
      return new VoteResponse(voteCount, confirmed.status());
    }
    incidentService.publishIncidentChanged(incidentId);
    if (realtimeService != null) {
      realtimeService.publishVoteUpdated(incidentId, voteCount, incident.getStatus().name());
    }
    return new VoteResponse(voteCount, incident.getStatus());
  }
}
