package com.citypulse.media;

import java.io.IOException;

public interface MediaStorageProvider {
  String store(
      String relativeDirectory,
      String publicDirectory,
      String filename,
      byte[] bytes,
      String contentType) throws IOException;
}
