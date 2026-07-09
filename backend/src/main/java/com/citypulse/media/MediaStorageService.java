package com.citypulse.media;

import com.citypulse.common.ApiException;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

@Service
public class MediaStorageService {
  private static final List<String> ALLOWED_CONTENT_TYPES = List.of(
      MediaType.IMAGE_JPEG_VALUE,
      MediaType.IMAGE_PNG_VALUE,
      "image/webp");

  private final MediaStorageProperties properties;

  public MediaStorageService(MediaStorageProperties properties) {
    this.properties = properties;
  }

  public StoredMedia storeIncidentImage(UUID incidentId, MultipartFile image) {
    validateImage(image);

    try {
      return storeImage(
          properties.getUploadDir().resolve("incidents").resolve(incidentId.toString()),
          properties.getPublicBasePath().replaceAll("/+$", "") + "/incidents/" + incidentId,
          image);
    } catch (IOException exception) {
      throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to store incident image", exception);
    }
  }

  public StoredMedia storeCommentImage(UUID incidentId, UUID commentId, MultipartFile image) {
    validateImage(image);

    try {
      return storeImage(
          properties.getUploadDir().resolve("comments").resolve(incidentId.toString()).resolve(commentId.toString()),
          properties.getPublicBasePath().replaceAll("/+$", "") + "/comments/" + incidentId + "/" + commentId,
          image);
    } catch (IOException exception) {
      throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to store comment image", exception);
    }
  }

  private StoredMedia storeImage(Path directory, String publicDirectory, MultipartFile image) throws IOException {
    Files.createDirectories(directory);

    String extension = extensionFor(image.getContentType());
    String filename = UUID.randomUUID() + extension;
    Path target = directory.resolve(filename).normalize();
    image.transferTo(target);

    return new StoredMedia(
        publicDirectory + "/" + filename,
        image.getOriginalFilename(),
        image.getContentType(),
        image.getSize());
  }

  private void validateImage(MultipartFile image) {
    if (image == null || image.isEmpty()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Image file is empty");
    }

    if (image.getSize() > properties.getMaxImageBytes()) {
      throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "Image file is too large");
    }

    String contentType = image.getContentType();
    if (contentType == null || !ALLOWED_CONTENT_TYPES.contains(contentType.toLowerCase(Locale.ROOT))) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Only JPEG, PNG, and WEBP images are supported");
    }
  }

  private String extensionFor(String contentType) {
    if (MediaType.IMAGE_PNG_VALUE.equals(contentType)) {
      return ".png";
    }
    if ("image/webp".equals(contentType)) {
      return ".webp";
    }
    return ".jpg";
  }
}
