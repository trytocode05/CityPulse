package com.citypulse.media;

import java.nio.file.Path;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.media")
public class MediaStorageProperties {
  private String provider = "local";
  private Path uploadDir = Path.of("uploads");
  private String publicBasePath = "/uploads";
  private long maxImageBytes = 16 * 1024 * 1024;
  private S3Properties s3 = new S3Properties();

  public String getProvider() {
    return provider;
  }

  public void setProvider(String provider) {
    this.provider = provider;
  }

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

  public S3Properties getS3() {
    return s3;
  }

  public void setS3(S3Properties s3) {
    this.s3 = s3;
  }

  public static class S3Properties {
    private String bucket = "";
    private String endpoint = "";
    private String region = "ap-southeast-1";
    private String accessKey = "";
    private String secretKey = "";
    private String publicBaseUrl = "";

    public String getBucket() {
      return bucket;
    }

    public void setBucket(String bucket) {
      this.bucket = bucket;
    }

    public String getEndpoint() {
      return endpoint;
    }

    public void setEndpoint(String endpoint) {
      this.endpoint = endpoint;
    }

    public String getRegion() {
      return region;
    }

    public void setRegion(String region) {
      this.region = region;
    }

    public String getAccessKey() {
      return accessKey;
    }

    public void setAccessKey(String accessKey) {
      this.accessKey = accessKey;
    }

    public String getSecretKey() {
      return secretKey;
    }

    public void setSecretKey(String secretKey) {
      this.secretKey = secretKey;
    }

    public String getPublicBaseUrl() {
      return publicBaseUrl;
    }

    public void setPublicBaseUrl(String publicBaseUrl) {
      this.publicBaseUrl = publicBaseUrl;
    }
  }
}
