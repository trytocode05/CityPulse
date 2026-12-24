package com.citypulse.media;

public record StoredMedia(
    String imageUrl,
    String originalFilename,
    String contentType,
    long sizeBytes,
    Integer width,
    Integer height) {
  public StoredMedia(
      String imageUrl,
      String originalFilename,
      String contentType,
      long sizeBytes) {
    this(imageUrl, originalFilename, contentType, sizeBytes, null, null);
  }
}
