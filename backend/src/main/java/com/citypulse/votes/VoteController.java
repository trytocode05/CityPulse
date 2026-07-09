package com.citypulse.votes;

import com.citypulse.common.ApiException;
import com.citypulse.incidents.Incident;
import com.citypulse.incidents.IncidentService;
import com.citypulse.notifications.NotificationService;
import com.citypulse.notifications.NotificationType;
import com.citypulse.users.User;
import com.citypulse.users.UserRepository;
import java.security.Principal;
import java.util.UUID;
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

  public VoteController(
      VoteRepository votes,
      IncidentService incidentService,
      UserRepository users,
      NotificationService notifications) {
    this.votes = votes;
    this.incidentService = incidentService;
    this.users = users;
    this.notifications = notifications;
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
      notifications.notifyReporter(
          incident,
          NotificationType.INCIDENT_VOTED,
          "New upvote on your report",
          user.getFullName() + " upvoted: " + incident.getTitle(),
          principal.getName());
    }
    long voteCount = votes.countByIncidentId(incidentId);
    if (voteCount >= 5) {
      return new VoteResponse(voteCount, incidentService.confirmFromVotes(incidentId, principal.getName()).status());
    }
    incidentService.publishIncidentChanged(incidentId);
    return new VoteResponse(voteCount, incident.getStatus());
  }
}
