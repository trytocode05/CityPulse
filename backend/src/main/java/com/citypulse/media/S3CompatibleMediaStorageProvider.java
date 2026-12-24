package com.citypulse.media;

import com.citypulse.common.ApiException;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

@Component
@ConditionalOnProperty(name = "app.media.provider", havingValue = "s3")
public class S3CompatibleMediaStorageProvider implements MediaStorageProvider {
  private final MediaStorageProperties properties;
  private final HttpClient httpClient;

  public S3CompatibleMediaStorageProvider(MediaStorageProperties properties) {
    this.properties = properties;
    this.httpClient = HttpClient.newBuilder()
        .connectTimeout(Duration.ofSeconds(10))
        .build();
  }

  @Override
  public String store(
      String relativeDirectory,
      String publicDirectory,
      String filename,
      byte[] bytes,
      String contentType) throws IOException {
    MediaStorageProperties.S3Properties s3 = properties.getS3();
    if (s3 == null || !StringUtils.hasText(s3.getEndpoint()) || !StringUtils.hasText(s3.getBucket())) {
      throw new ApiException(
          HttpStatus.INTERNAL_SERVER_ERROR,
          "S3 media storage is enabled but S3_ENDPOINT or S3_BUCKET is not configured");
    }

    String objectKey = (relativeDirectory.replace('\\', '/') + "/" + filename).replaceAll("^/+", "");
    String endpoint = s3.getEndpoint().replaceAll("/+$", "");
    String uploadUrl = endpoint + "/" + s3.getBucket() + "/" + objectKey;

    try {
      HttpRequest.Builder builder = HttpRequest.newBuilder()
          .uri(URI.create(uploadUrl))
          .timeout(Duration.ofSeconds(20))
          .header("Content-Type", contentType == null ? "application/octet-stream" : contentType);
      if (StringUtils.hasText(s3.getAccessKey())) {
        builder.header("X-Amz-Access-Key", s3.getAccessKey());
      }
      HttpResponse<Void> response = httpClient.send(
          builder.PUT(HttpRequest.BodyPublishers.ofByteArray(bytes)).build(),
          HttpResponse.BodyHandlers.discarding());
      if (response.statusCode() < 200 || response.statusCode() >= 300) {
        throw new IOException("S3-compatible upload returned HTTP " + response.statusCode());
      }
    } catch (InterruptedException exception) {
      Thread.currentThread().interrupt();
      throw new IOException("S3 upload interrupted", exception);
    }

    if (StringUtils.hasText(s3.getPublicBaseUrl())) {
      return s3.getPublicBaseUrl().replaceAll("/+$", "") + "/" + objectKey;
    }
    return uploadUrl;
  }
}
