package com.citypulse.gamification;

import java.security.Principal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/gamification")
public class GamificationController {
  private final GamificationService gamificationService;

  public GamificationController(GamificationService gamificationService) {
    this.gamificationService = gamificationService;
  }

  @GetMapping("/me")
  GamificationProfileResponse me(Principal principal) {
    return gamificationService.myProfile(principal.getName());
  }

  @GetMapping("/leaderboard")
  LeaderboardResponse leaderboard(@RequestParam(defaultValue = "10") int limit) {
    return gamificationService.leaderboard(limit);
  }
}
