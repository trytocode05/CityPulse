package com.citypulse.media;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
@EnableConfigurationProperties(MediaStorageProperties.class)
public class MediaConfig implements WebMvcConfigurer {
  private final MediaStorageProperties properties;

  public MediaConfig(MediaStorageProperties properties) {
    this.properties = properties;
  }

  @Override
  public void addResourceHandlers(ResourceHandlerRegistry registry) {
    registry
        .addResourceHandler(properties.getPublicBasePath().replaceAll("/+$", "") + "/**")
        .addResourceLocations(properties.getUploadDir().toAbsolutePath().normalize().toUri().toString());
  }
}
