package com.citypulse.ai;

import com.citypulse.common.ApiException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

@Service
public class AiDetectionService {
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
    validateImage(image);

    if (!properties.isEnabled()) {
      throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "AI detection service is disabled");
    }

    try {
      HttpRequest request = HttpRequest.newBuilder()
          .uri(URI.create(normalizeUrl(properties.getServiceUrl()) + "/detect"))
          .timeout(properties.getTimeout())
          .version(HttpClient.Version.HTTP_1_1)
          .header("Content-Type", image.getContentType())
          .header("X-Filename", image.getOriginalFilename() == null ? "incident-image" : image.getOriginalFilename())
          .POST(HttpRequest.BodyPublishers.ofByteArray(image.getBytes()))
          .build();

      HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
      if (response.statusCode() < 200 || response.statusCode() >= 300) {
        String detail = response.body() == null || response.body().isBlank()
            ? ""
            : " - " + response.body();
        throw new ApiException(
            HttpStatus.BAD_GATEWAY,
            "AI detection service request failed: " + response.statusCode() + detail);
      }

      AiDetectionResponse parsed = objectMapper.readValue(response.body(), AiDetectionResponse.class);

      if (parsed == null) {
        throw new ApiException(HttpStatus.BAD_GATEWAY, "AI detection service returned an empty response");
      }
      return parsed;
    } catch (IOException exception) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Unable to read uploaded image", exception);
    } catch (InterruptedException exception) {
      Thread.currentThread().interrupt();
      throw new ApiException(HttpStatus.BAD_GATEWAY, "AI detection service request was interrupted", exception);
    } catch (ApiException exception) {
      throw exception;
    } catch (Exception exception) {
      throw new ApiException(HttpStatus.BAD_GATEWAY, "AI detection service is unavailable", exception);
    }
  }

  private void validateImage(MultipartFile image) {
    if (image == null || image.isEmpty()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Image file is required");
    }

    if (image.getSize() > properties.getMaxImageBytes()) {
      throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "Image file is too large");
    }

    String contentType = image.getContentType();
    if (contentType == null || !ALLOWED_CONTENT_TYPES.contains(contentType)) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Only JPEG, PNG, and WEBP images are supported");
    }
  }

  private String normalizeUrl(String value) {
    return value == null || value.isBlank()
        ? "http://localhost:8090"
        : value.replaceAll("/+$", "");
  }
}
