package com.citypulse.admin;

import com.citypulse.comments.CommentRepository;
import com.citypulse.incidents.Incident;
import com.citypulse.incidents.IncidentRepository;
import com.citypulse.incidents.IncidentResponse;
import com.citypulse.incidents.IncidentService;
import com.citypulse.incidents.IncidentStatus;
import com.citypulse.incidents.Severity;
import com.citypulse.votes.VoteRepository;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AdminOpsService {
  private final IncidentRepository incidents;
  private final VoteRepository votes;
  private final CommentRepository comments;
  private final IncidentService incidentService;

  public AdminOpsService(
      IncidentRepository incidents,
      VoteRepository votes,
      CommentRepository comments,
      IncidentService incidentService) {
    this.incidents = incidents;
    this.votes = votes;
    this.comments = comments;
    this.incidentService = incidentService;
  }

  @Transactional(readOnly = true)
  public List<PriorityAreaResponse> priorityAreas() {
    List<Incident> all = incidents.findAll();
    Map<String, List<Incident>> byDistrict = new LinkedHashMap<>();
    for (Incident incident : all) {
      String district = incident.getDistrict() == null || incident.getDistrict().isBlank()
          ? "Chưa xác định"
          : incident.getDistrict().trim();
      byDistrict.computeIfAbsent(district, ignored -> new ArrayList<>()).add(incident);
    }

    Instant now = Instant.now();
    List<PriorityAreaResponse> responses = new ArrayList<>();

    for (Map.Entry<String, List<Incident>> entry : byDistrict.entrySet()) {
      String district = entry.getKey();
      List<Incident> districtIncidents = entry.getValue();

      long total = districtIncidents.size();
      long openCount = 0;
      long criticalCount = 0;
      long highCount = 0;
      long breachedSlaCount = 0;
      long totalVotes = 0;
      long totalComments = 0;
      long oldestOpenDays = 0;
      double severityScore = 0;

      Incident topIncident = null;
      double topIncidentWeight = -1;

      for (Incident incident : districtIncidents) {
        long voteCount = votes.countByIncidentId(incident.getId());
        long commentCount = comments.countByIncidentId(incident.getId());
        totalVotes += voteCount;
        totalComments += commentCount;

        boolean open = incident.getStatus() != IncidentStatus.RESOLVED
            && incident.getStatus() != IncidentStatus.REJECTED;
        if (!open) {
          continue;
        }

        openCount++;
        if (incident.getSeverity() == Severity.CRITICAL) {
          criticalCount++;
          severityScore += 40;
        } else if (incident.getSeverity() == Severity.HIGH) {
          highCount++;
          severityScore += 25;
        } else if (incident.getSeverity() == Severity.MEDIUM) {
          severityScore += 12;
        } else {
          severityScore += 5;
        }

        if ("BREACHED".equals(IncidentResponse.computeSlaStatus(incident))) {
          breachedSlaCount++;
        }

        long ageDays = Math.max(0L, Duration.between(incident.getCreatedAt(), now).toDays());
        if (ageDays > oldestOpenDays) {
          oldestOpenDays = ageDays;
        }

        double itemWeight = severityWeight(incident.getSeverity()) + voteCount * 3.0 + ageDays * 2.0;
        if (itemWeight > topIncidentWeight) {
          topIncidentWeight = itemWeight;
          topIncident = incident;
        }
      }

      if (openCount == 0) {
        continue;
      }

      double score = Math.round(
          severityScore
              + breachedSlaCount * 30.0
              + openCount * 10.0
              + Math.min(totalVotes * 3.0, 60.0)
              + Math.min(totalComments * 2.0, 40.0)
              + Math.min(oldestOpenDays * 4.0, 40.0));

      String priorityLevel = score >= 120 ? "CRITICAL" : score >= 65 ? "HIGH" : score >= 30 ? "MEDIUM" : "LOW";
      String reason = buildReason(criticalCount, highCount, breachedSlaCount, openCount, oldestOpenDays);

      responses.add(new PriorityAreaResponse(
          district,
          score,
          total,
          openCount,
          criticalCount,
          highCount,
          breachedSlaCount,
          totalVotes,
          oldestOpenDays,
          priorityLevel,
          reason,
          topIncident == null ? null : topIncident.getId(),
          topIncident == null ? null : topIncident.getTitle()));
    }

    responses.sort(Comparator.comparingDouble(PriorityAreaResponse::score).reversed()
        .thenComparing(PriorityAreaResponse::district));
    return responses;
  }

  @Transactional
  public List<IncidentResponse> bulkUpdateStatus(BulkStatusRequest request, String actorEmail) {
    List<IncidentResponse> updated = new ArrayList<>();
    for (UUID id : request.incidentIds()) {
      updated.add(incidentService.updateStatus(id, request.status(), request.note(), actorEmail));
    }
    return updated;
  }

  @Transactional
  public List<IncidentResponse> bulkAssign(BulkAssignRequest request, String actorEmail) {
    List<IncidentResponse> updated = new ArrayList<>();
    for (UUID id : request.incidentIds()) {
      updated.add(incidentService.assign(id, request.assignedToUserId(), request.note(), actorEmail));
    }
    return updated;
  }

  @Transactional(readOnly = true)
  public byte[] exportCsv(IncidentStatus status, String district, Severity severity, String q) {
    List<IncidentResponse> rows = incidentService.list(
        status,
        district,
        null,
        severity,
        q,
        null,
        null,
        null,
        null,
        null,
        null);

    StringBuilder csv = new StringBuilder();
    csv.append('\uFEFF');
    csv.append("ID,Tiêu đề,Danh mục,Mức độ,Trạng thái,SLA,Quận/Huyện,Địa chỉ,Vĩ độ,Kinh độ,Người báo cáo,Người phụ trách,Lượt xác nhận,Bình luận,Mở lại,Xác minh người dân,Ngày tạo,Hạn SLA,Ngày xử lý\n");

    for (IncidentResponse item : rows) {
      csv.append(csvCell(item.id()))
          .append(',').append(csvCell(item.title()))
          .append(',').append(csvCell(item.category()))
          .append(',').append(csvCell(item.severity()))
          .append(',').append(csvCell(item.status()))
          .append(',').append(csvCell(item.slaStatus()))
          .append(',').append(csvCell(item.district()))
          .append(',').append(csvCell(item.address()))
          .append(',').append(csvCell(item.latitude()))
          .append(',').append(csvCell(item.longitude()))
          .append(',').append(csvCell(item.reporterName()))
          .append(',').append(csvCell(item.assignedToName()))
          .append(',').append(item.votes())
          .append(',').append(item.comments())
          .append(',').append(item.reopenCount())
          .append(',').append(csvCell(item.citizenVerified()))
          .append(',').append(csvCell(item.createdAt()))
          .append(',').append(csvCell(item.slaDueAt()))
          .append(',').append(csvCell(item.resolvedAt()))
          .append('\n');
    }

    return csv.toString().getBytes(StandardCharsets.UTF_8);
  }

  private double severityWeight(Severity severity) {
    if (severity == null) {
      return 10;
    }
    return switch (severity) {
      case CRITICAL -> 40;
      case HIGH -> 25;
      case MEDIUM -> 12;
      case LOW -> 5;
    };
  }

  private String buildReason(
      long criticalCount,
      long highCount,
      long breachedSlaCount,
      long openCount,
      long oldestOpenDays) {
    List<String> parts = new ArrayList<>();
    if (criticalCount > 0) {
      parts.add(criticalCount + " sự cố khẩn cấp");
    }
    if (highCount > 0) {
      parts.add(highCount + " mức cao");
    }
    if (breachedSlaCount > 0) {
      parts.add(breachedSlaCount + " quá hạn SLA");
    }
    if (oldestOpenDays > 0) {
      parts.add("tồn đọng lâu nhất " + oldestOpenDays + " ngày");
    }
    if (parts.isEmpty()) {
      return openCount + " sự cố đang chờ xử lý";
    }
    return String.join(", ", parts);
  }

  private String csvCell(Object raw) {
    if (raw == null) {
      return "\"\"";
    }
    String text = raw.toString().replace("\"", "\"\"");
    String stripped = text.stripLeading();
    if (text.startsWith("=")
        || text.startsWith("+")
        || text.startsWith("-")
        || text.startsWith("@")
        || text.startsWith("\t")
        || text.startsWith("\r")
        || stripped.startsWith("=")
        || stripped.startsWith("+")
        || stripped.startsWith("-")
        || stripped.startsWith("@")) {
      text = "'" + text;
    }
    return "\"" + text + "\"";
  }
}
