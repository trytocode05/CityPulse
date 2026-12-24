package com.citypulse.audit;

import com.citypulse.incidents.Incident;
import com.citypulse.users.User;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuditLogService {
  private final AuditLogRepository auditLogs;
  private final ObjectMapper objectMapper;

  public AuditLogService(AuditLogRepository auditLogs, ObjectMapper objectMapper) {
    this.auditLogs = auditLogs;
    this.objectMapper = objectMapper;
  }

  @Transactional
  public void record(
      User actor,
      Incident incident,
      String action,
      String entityType,
      UUID entityId,
      String summary,
      Map<String, Object> metadata) {
    AuditLog entry = new AuditLog();
    entry.setActor(actor);
    entry.setIncident(incident);
    entry.setAction(action);
    entry.setEntityType(entityType);
    entry.setEntityId(entityId);
    entry.setSummary(summary == null ? action : summary);
    entry.setMetadataJson(serializeMetadata(metadata));
    auditLogs.save(entry);
  }

  @Transactional(readOnly = true)
  public List<AuditLogResponse> list(UUID incidentId, int limit) {
    int safeLimit = Math.max(1, Math.min(limit, 200));
    PageRequest page = PageRequest.of(0, safeLimit);
    List<AuditLog> entries = incidentId == null
        ? auditLogs.findByOrderByCreatedAtDesc(page)
        : auditLogs.findByIncidentIdOrderByCreatedAtDesc(incidentId, page);
    return entries.stream().map(AuditLogResponse::from).toList();
  }

  private String serializeMetadata(Map<String, Object> metadata) {
    if (metadata == null || metadata.isEmpty()) {
      return null;
    }
    try {
      return objectMapper.writeValueAsString(metadata);
    } catch (JsonProcessingException ignored) {
      return null;
    }
  }
}
