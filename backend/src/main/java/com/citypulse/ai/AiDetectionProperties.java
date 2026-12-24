package com.citypulse.ai;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.ai-detection")
public class AiDetectionProperties {
  private boolean enabled = true;
  private String serviceUrl = "http://localhost:8090";
  private Duration timeout = Duration.ofSeconds(20);
  private long maxImageBytes = 16 * 1024 * 1024;
  private boolean fallbackToMock = true;

  public boolean isEnabled() {
    return enabled;
  }

  public void setEnabled(boolean enabled) {
    this.enabled = enabled;
  }

  public String getServiceUrl() {
    return serviceUrl;
  }

  public void setServiceUrl(String serviceUrl) {
    this.serviceUrl = serviceUrl;
  }

  public Duration getTimeout() {
    return timeout;
  }

  public void setTimeout(Duration timeout) {
    this.timeout = timeout;
  }

  public long getMaxImageBytes() {
    return maxImageBytes;
  }

  public void setMaxImageBytes(long maxImageBytes) {
    this.maxImageBytes = maxImageBytes;
  }

  public boolean isFallbackToMock() {
    return fallbackToMock;
  }

  public void setFallbackToMock(boolean fallbackToMock) {
    this.fallbackToMock = fallbackToMock;
  }
}
