package com.citypulse.media;

public record StoredMedia(
    String imageUrl,
    String originalFilename,
    String contentType,
    long sizeBytes) {
}
