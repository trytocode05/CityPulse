package com.citypulse.incidents;

import com.citypulse.common.ApiException;
import com.citypulse.watchlist.WatchStatusResponse;
import com.citypulse.watchlist.WatchlistService;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Valid;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import java.math.BigDecimal;
import java.security.Principal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/incidents")
public class IncidentController {
  private final IncidentService incidentService;
  private final Validator validator;
  private final WatchlistService watchlistService;

  public IncidentController(IncidentService incidentService) {
    this(incidentService, Validation.buildDefaultValidatorFactory().getValidator(), (WatchlistService) null);
  }

  public IncidentController(IncidentService incidentService, Validator validator) {
    this(incidentService, validator, (WatchlistService) null);
  }

  public IncidentController(
      IncidentService incidentService,
      Validator validator,
      WatchlistService watchlistService) {
    this.incidentService = incidentService;
    this.validator = validator == null ? Validation.buildDefaultValidatorFactory().getValidator() : validator;
    this.watchlistService = watchlistService;
  }

  @Autowired
  public IncidentController(
      IncidentService incidentService,
      Validator validator,
      ObjectProvider<WatchlistService> watchlistServiceProvider) {
    this(
        incidentService,
        validator,
        watchlistServiceProvider == null ? null : watchlistServiceProvider.getIfAvailable());
  }

  @GetMapping
  List<IncidentResponse> list(
      @RequestParam(required = false) IncidentStatus status,
      @RequestParam(required = false) String district,
      @RequestParam(required = false) String category,
      @RequestParam(required = false) Severity severity,
      @RequestParam(required = false) String q,
      @RequestParam(required = false) Long minVotes,
      @RequestParam(required = false) Long minComments,
      @RequestParam(required = false) BigDecimal minAiConfidence,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to,
      @RequestParam(required = false) UUID assignedToId) {
    return incidentService.list(
        status,
        district,
        category,
        severity,
        q,
        minVotes,
        minComments,
        minAiConfidence,
        from,
        to,
        assignedToId);
  }

  @GetMapping("/mine")
  List<IncidentResponse> mine(Principal principal) {
    return incidentService.listMine(principal.getName());
  }

  @GetMapping("/watched")
  List<IncidentResponse> watched(Principal principal) {
    if (watchlistService == null) {
      return List.of();
    }
    return watchlistService.listWatchedIncidents(principal.getName());
  }

  @GetMapping("/civic-insights")
  CivicInsightsResponse civicInsights() {
    return incidentService.civicInsights();
  }

  @GetMapping("/{id}/watch-status")
  WatchStatusResponse watchStatus(@PathVariable UUID id, Principal principal) {
    if (watchlistService == null) {
      throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "Watchlist service is unavailable");
    }
    return watchlistService.watchStatus(id, principal.getName());
  }

  @PostMapping("/{id}/watch")
  WatchStatusResponse watch(@PathVariable UUID id, Principal principal) {
    if (watchlistService == null) {
      throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "Watchlist service is unavailable");
    }
    return watchlistService.watchIncident(id, principal.getName());
  }

  @DeleteMapping("/{id}/watch")
  WatchStatusResponse unwatch(@PathVariable UUID id, Principal principal) {
    if (watchlistService == null) {
      throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "Watchlist service is unavailable");
    }
    return watchlistService.unwatchIncident(id, principal.getName());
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

  @GetMapping("/duplicates")
  List<IncidentResponse> duplicates(
      @RequestParam double latitude,
      @RequestParam double longitude,
      @RequestParam(required = false) String category,
      @RequestParam(defaultValue = "150") double radiusMeters) {
    return incidentService.duplicates(latitude, longitude, category, radiusMeters);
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
      @RequestParam(required = false) String aiDetectionsJson,
      @RequestParam(required = false) Integer imageWidth,
      @RequestParam(required = false) Integer imageHeight,
      @RequestParam(required = false) String aiModelVersion,
      @RequestParam(required = false) Integer aiLatencyMs,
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
    Set<ConstraintViolation<CreateIncidentRequest>> violations = validator.validate(request);
    if (!violations.isEmpty()) {
      ConstraintViolation<CreateIncidentRequest> first = violations.iterator().next();
      throw new ApiException(HttpStatus.BAD_REQUEST, first.getPropertyPath() + " " + first.getMessage());
    }
    return incidentService.create(
        request,
        principal.getName(),
        images == null ? new ArrayList<>() : images,
        aiCategory,
        aiSeverity,
        aiConfidence,
        aiDetectionsJson,
        imageWidth,
        imageHeight,
        aiModelVersion,
        aiLatencyMs);
  }

  @PutMapping("/{id}")
  IncidentResponse update(
      @PathVariable UUID id,
      @Valid @RequestBody UpdateIncidentRequest request,
      Principal principal) {
    return incidentService.update(id, request, principal.getName());
  }

  @DeleteMapping("/{id}")
  ResponseEntity<Void> delete(@PathVariable UUID id, Principal principal) {
    incidentService.delete(id, principal.getName());
    return ResponseEntity.noContent().build();
  }

  @PatchMapping("/{id}/status")
  @PreAuthorize("hasAnyRole('MODERATOR','OFFICIAL','ADMIN')")
  IncidentResponse updateStatus(
      @PathVariable UUID id,
      @Valid @RequestBody UpdateIncidentStatusRequest request,
      Principal principal) {
    return incidentService.updateStatus(id, request.status(), request.note(), principal.getName());
  }

  @PostMapping(path = "/{id}/resolution-proof", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  @PreAuthorize("hasAnyRole('MODERATOR','OFFICIAL','ADMIN')")
  IncidentResponse uploadResolutionProof(
      @PathVariable UUID id,
      @RequestParam(required = false) List<MultipartFile> images,
      @RequestParam(required = false) String note,
      @RequestParam(defaultValue = "false") boolean markResolved,
      Principal principal) {
    return incidentService.uploadResolutionProof(id, images, note, markResolved, principal.getName());
  }

  @PostMapping("/{id}/verify-resolution")
  IncidentResponse verifyResolution(
      @PathVariable UUID id,
      @Valid @RequestBody VerifyResolutionRequest request,
      Principal principal) {
    return incidentService.verifyResolution(id, request.confirmed(), request.note(), principal.getName());
  }
}
