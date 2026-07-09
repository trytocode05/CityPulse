package com.citypulse.media;

import java.nio.file.Path;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.media")
public class MediaStorageProperties {
  private Path uploadDir = Path.of("uploads");
  private String publicBasePath = "/uploads";
  private long maxImageBytes = 8 * 1024 * 1024;

  public Path getUploadDir() {
    return uploadDir;
  }

  public void setUploadDir(Path uploadDir) {
    this.uploadDir = uploadDir;
  }

  public String getPublicBasePath() {
    return publicBasePath;
  }

  public void setPublicBasePath(String publicBasePath) {
    this.publicBasePath = publicBasePath;
  }

  public long getMaxImageBytes() {
    return maxImageBytes;
  }

  public void setMaxImageBytes(long maxImageBytes) {
    this.maxImageBytes = maxImageBytes;
  }
}
