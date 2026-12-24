package com.citypulse.media;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "app.media.provider", havingValue = "local", matchIfMissing = true)
public class LocalMediaStorageProvider implements MediaStorageProvider {
  private final MediaStorageProperties properties;

  public LocalMediaStorageProvider(MediaStorageProperties properties) {
    this.properties = properties;
  }

  @Override
  public String store(
      String relativeDirectory,
      String publicDirectory,
      String filename,
      byte[] bytes,
      String contentType) throws IOException {
    Path directory = properties.getUploadDir().resolve(relativeDirectory).normalize();
    Files.createDirectories(directory);
    Path target = directory.resolve(filename).normalize();
    Files.write(target, bytes);
    return publicDirectory.replaceAll("/+$", "") + "/" + filename;
  }
}
