package com.citypulse.ai;

import com.citypulse.common.ApiException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;
import java.util.Locale;
import javax.imageio.ImageIO;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

@Service
public class AiDetectionService {
  private static final Logger log = LoggerFactory.getLogger(AiDetectionService.class);
  private static final List<String> ALLOWED_CONTENT_TYPES = List.of(
      MediaType.IMAGE_JPEG_VALUE,
      MediaType.IMAGE_PNG_VALUE,
      "image/webp");

  private final AiDetectionProperties properties;
  private final ObjectMapper objectMapper;
  private final HttpClient httpClient;

  public AiDetectionService(AiDetectionProperties properties, ObjectMapper objectMapper) {
    this.properties = properties;
    this.objectMapper = objectMapper;
    this.httpClient = HttpClient.newBuilder()
        .connectTimeout(properties.getTimeout())
        .build();
  }

  public AiDetectionResponse detect(MultipartFile image) {
    String normalizedContentType = validateImage(image);
    byte[] bytes;
    try {
      bytes = image.getBytes();
    } catch (IOException exception) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Unable to read uploaded image", exception);
    }

    if (!properties.isEnabled()) {
      if (properties.isFallbackToMock()) {
        return localFallback(image.getOriginalFilename(), bytes);
      }
      throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "AI detection service is disabled");
    }

    long startedAt = System.currentTimeMillis();
    try {
      HttpRequest request = HttpRequest.newBuilder()
          .uri(URI.create(normalizeUrl(properties.getServiceUrl()) + "/detect"))
          .timeout(properties.getTimeout())
          .version(HttpClient.Version.HTTP_1_1)
          .header("Content-Type", normalizedContentType)
          .header("X-Filename", image.getOriginalFilename() == null ? "incident-image" : image.getOriginalFilename())
          .POST(HttpRequest.BodyPublishers.ofByteArray(bytes))
          .build();

      HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
      if (response.statusCode() == 400 || response.statusCode() == 413 || response.statusCode() == 415) {
        String detail = response.body() == null || response.body().isBlank() ? "" : " - " + response.body();
        throw new ApiException(
            HttpStatus.valueOf(response.statusCode()),
            "AI detection rejected image: " + response.statusCode() + detail);
      }
      if (response.statusCode() < 200 || response.statusCode() >= 300) {
        if (properties.isFallbackToMock()) {
          log.warn("AI service returned status {}; falling back to local mock detection", response.statusCode());
          return localFallback(image.getOriginalFilename(), bytes);
        }
        String detail = response.body() == null || response.body().isBlank() ? "" : " - " + response.body();
        throw new ApiException(
            HttpStatus.BAD_GATEWAY,
            "AI detection service request failed: " + response.statusCode() + detail);
      }

      AiDetectionResponse parsed = objectMapper.readValue(response.body(), AiDetectionResponse.class);
      if (parsed == null) {
        if (properties.isFallbackToMock()) {
          return localFallback(image.getOriginalFilename(), bytes);
        }
        throw new ApiException(HttpStatus.BAD_GATEWAY, "AI detection service returned an empty response");
      }

      int elapsed = (int) Math.max(1L, System.currentTimeMillis() - startedAt);
      return new AiDetectionResponse(
          parsed.category(),
          parsed.severity(),
          parsed.confidence(),
          parsed.summary(),
          parsed.detections() == null ? List.of() : parsed.detections(),
          parsed.imageWidth(),
          parsed.imageHeight(),
          parsed.modelVersion(),
          parsed.inferenceMs() == null ? elapsed : parsed.inferenceMs(),
          parsed.mockMode());
    } catch (InterruptedException exception) {
      Thread.currentThread().interrupt();
      if (properties.isFallbackToMock()) {
        return localFallback(image.getOriginalFilename(), bytes);
      }
      throw new ApiException(HttpStatus.BAD_GATEWAY, "AI detection service request was interrupted", exception);
    } catch (ApiException exception) {
      throw exception;
    } catch (Exception exception) {
      if (properties.isFallbackToMock()) {
        log.warn("AI service unreachable ({}); falling back to local mock detection", exception.getMessage());
        return localFallback(image.getOriginalFilename(), bytes);
      }
      throw new ApiException(HttpStatus.BAD_GATEWAY, "AI detection service is unavailable", exception);
    }
  }

  private AiDetectionResponse localFallback(String filename, byte[] bytes) {
    int width = 640;
    int height = 480;
    try {
      BufferedImage img = ImageIO.read(new ByteArrayInputStream(bytes));
      if (img != null && img.getWidth() > 0 && img.getHeight() > 0) {
        width = img.getWidth();
        height = img.getHeight();
      }
    } catch (Exception ignored) {
      // Default to 640x480 when ImageIO cannot decode (e.g. WebP without plugin).
    }

    String lower = filename == null ? "" : filename.toLowerCase(Locale.ROOT);
    String category = "pothole";
    String severity = "HIGH";
    String label = "pothole";
    String summary = "AI dự phòng nhận diện dấu hiệu hư hỏng mặt đường / ổ gà.";
    double confidence = 0.78;

    if (lower.contains("flood") || lower.contains("ngap") || lower.contains("water")) {
      category = "flood";
      severity = "CRITICAL";
      label = "flooding";
      summary = "AI dự phòng nhận diện khu vực ngập úng trên mặt đường.";
      confidence = 0.84;
    } else if (lower.contains("trash") || lower.contains("garbage") || lower.contains("rac")) {
      category = "garbage";
      severity = "MEDIUM";
      label = "illegal_dumping";
      summary = "AI dự phòng nhận diện điểm tập kết rác thải sinh hoạt.";
      confidence = 0.80;
    } else if (lower.contains("light") || lower.contains("den") || lower.contains("infra") || lower.contains("tree")) {
      category = "broken_infra";
      severity = "HIGH";
      label = "damaged_infrastructure";
      summary = "AI dự phòng nhận diện hạ tầng đô thị bị hư hỏng.";
      confidence = 0.76;
    } else if (lower.contains("traffic") || lower.contains("ket") || lower.contains("signal")) {
      category = "traffic";
      severity = "MEDIUM";
      label = "traffic_obstruction";
      summary = "AI dự phòng nhận diện điểm cản trở giao thông.";
      confidence = 0.74;
    } else if (lower.contains("smoke") || lower.contains("khoi") || lower.contains("pollut")) {
      category = "pollution";
      severity = "HIGH";
      label = "air_or_water_pollution";
      summary = "AI dự phòng nhận diện dấu hiệu ô nhiễm môi trường.";
      confidence = 0.75;
    } else if (bytes.length > 0) {
      int hash = Math.abs(java.util.Arrays.hashCode(new int[] {bytes.length, bytes[0], bytes[bytes.length - 1]}));
      switch (hash % 4) {
        case 1 -> {
          category = "flood";
          severity = "HIGH";
          label = "flooding";
          summary = "AI dự phòng phát hiện vùng nước đọng cần kiểm tra thoát nước.";
          confidence = 0.79;
        }
        case 2 -> {
          category = "garbage";
          severity = "MEDIUM";
          label = "illegal_dumping";
          summary = "AI dự phòng phát hiện rác thải tồn đọng nơi công cộng.";
          confidence = 0.77;
        }
        case 3 -> {
          category = "broken_infra";
          severity = "HIGH";
          label = "damaged_infrastructure";
          summary = "AI dự phòng phát hiện hạ tầng đô thị cần bảo trì.";
          confidence = 0.75;
        }
        default -> {
          category = "pothole";
          severity = "HIGH";
          label = "pothole";
          summary = "AI dự phòng phát hiện hư hỏng mặt đường / ổ gà.";
          confidence = 0.82;
        }
      }
    }

    double x1 = Math.round(width * 0.18);
    double y1 = Math.round(height * 0.24);
    double x2 = Math.min(width, Math.round(width * 0.76));
    double y2 = Math.min(height, Math.round(height * 0.78));
    AiDetection detection = new AiDetection(label, category, severity, confidence, new BoundingBox(x1, y1, x2, y2));
    return new AiDetectionResponse(
        category,
        severity,
        confidence,
        summary,
        List.of(detection),
        width,
        height,
        "citypulse-backend-fallback-v1",
        5,
        true);
  }

  private String validateImage(MultipartFile image) {
    if (image == null || image.isEmpty()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Image file is required");
    }

    if (image.getSize() > properties.getMaxImageBytes()) {
      throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "Image file is too large");
    }

    String normalized = normalizeContentType(image.getContentType());
    if (normalized == null || !ALLOWED_CONTENT_TYPES.contains(normalized)) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Only JPEG, PNG, and WEBP images are supported");
    }
    return normalized;
  }

  private String normalizeContentType(String contentType) {
    if (contentType == null) {
      return null;
    }
    String lower = contentType.split(";")[0].trim().toLowerCase(Locale.ROOT);
    if ("image/jpg".equals(lower)) {
      return MediaType.IMAGE_JPEG_VALUE;
    }
    return lower;
  }

  private String normalizeUrl(String value) {
    return value == null || value.isBlank()
        ? "http://localhost:8090"
        : value.replaceAll("/+$", "");
  }
}
