package com.citypulse.incidents;

import jakarta.validation.Valid;
import java.math.BigDecimal;
import java.security.Principal;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/incidents")
public class IncidentController {
  private final IncidentService incidentService;

  public IncidentController(IncidentService incidentService) {
    this.incidentService = incidentService;
  }

  @GetMapping
  List<IncidentResponse> list(
      @RequestParam(required = false) IncidentStatus status,
      @RequestParam(required = false) String district) {
    return incidentService.list(status, district);
  }

  @GetMapping("/mine")
  List<IncidentResponse> mine(Principal principal) {
    return incidentService.listMine(principal.getName());
  }

  @GetMapping("/{id}")
  IncidentResponse get(@PathVariable UUID id) {
    return incidentService.get(id);
  }

  @GetMapping("/{id}/history")
  List<StatusHistoryResponse> history(@PathVariable UUID id) {
    return incidentService.history(id);
  }

  @GetMapping("/nearby")
  List<IncidentResponse> nearby(
      @RequestParam double latitude,
      @RequestParam double longitude,
      @RequestParam(defaultValue = "5000") double radiusMeters) {
    return incidentService.nearby(latitude, longitude, radiusMeters);
  }

  @GetMapping("/heatmap")
  List<HeatmapPointResponse> heatmap(@RequestParam(defaultValue = "0.01") double gridSize) {
    return incidentService.heatmap(gridSize);
  }

  @PostMapping
  IncidentResponse create(@Valid @RequestBody CreateIncidentRequest request, Principal principal) {
    return incidentService.create(request, principal.getName());
  }

  @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  IncidentResponse createWithImages(
      @RequestParam String title,
      @RequestParam String description,
      @RequestParam String category,
      @RequestParam Severity severity,
      @RequestParam String district,
      @RequestParam String address,
      @RequestParam BigDecimal latitude,
      @RequestParam BigDecimal longitude,
      @RequestParam(required = false) String aiCategory,
      @RequestParam(required = false) Severity aiSeverity,
      @RequestParam(required = false) BigDecimal aiConfidence,
      @RequestParam(required = false) List<MultipartFile> images,
      Principal principal) {
    CreateIncidentRequest request = new CreateIncidentRequest(
        title,
        description,
        category,
        severity,
        district,
        address,
        latitude,
        longitude);
    return incidentService.create(
        request,
        principal.getName(),
        images == null ? new ArrayList<>() : images,
        aiCategory,
        aiSeverity,
        aiConfidence);
  }

  @PatchMapping("/{id}/status")
  @PreAuthorize("hasAnyRole('MODERATOR','OFFICIAL','ADMIN')")
  IncidentResponse updateStatus(
      @PathVariable UUID id,
      @Valid @RequestBody UpdateIncidentStatusRequest request,
      Principal principal) {
    return incidentService.updateStatus(id, request.status(), request.note(), principal.getName());
  }
}
