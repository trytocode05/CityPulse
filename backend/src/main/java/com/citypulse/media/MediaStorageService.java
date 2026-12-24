package com.citypulse.media;

import com.citypulse.common.ApiException;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageOutputStream;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

@Service
public class MediaStorageService {
  private static final long RECOMPRESS_THRESHOLD_BYTES = 2L * 1024L * 1024L;
  private static final int MAX_DIMENSION = 1920;
  private static final List<String> ALLOWED_CONTENT_TYPES = List.of(
      MediaType.IMAGE_JPEG_VALUE,
      MediaType.IMAGE_PNG_VALUE,
      "image/webp");

  private final MediaStorageProperties properties;
  private final MediaStorageProvider provider;

  public MediaStorageService(MediaStorageProperties properties) {
    this(properties, new LocalMediaStorageProvider(properties));
  }

  @Autowired
  public MediaStorageService(MediaStorageProperties properties, MediaStorageProvider provider) {
    this.properties = properties;
    this.provider = provider == null ? new LocalMediaStorageProvider(properties) : provider;
  }

  public StoredMedia storeIncidentImage(UUID incidentId, MultipartFile image) {
    String normalizedContentType = validateImage(image);

    try {
      String relativeDir = "incidents/" + incidentId;
      String publicDir = properties.getPublicBasePath().replaceAll("/+$", "") + "/incidents/" + incidentId;
      return storeImage(relativeDir, publicDir, image, normalizedContentType);
    } catch (IOException exception) {
      throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to store incident image", exception);
    }
  }

  public StoredMedia storeCommentImage(UUID incidentId, UUID commentId, MultipartFile image) {
    String normalizedContentType = validateImage(image);

    try {
      String relativeDir = "comments/" + incidentId + "/" + commentId;
      String publicDir = properties.getPublicBasePath().replaceAll("/+$", "")
          + "/comments/" + incidentId + "/" + commentId;
      return storeImage(relativeDir, publicDir, image, normalizedContentType);
    } catch (IOException exception) {
      throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to store comment image", exception);
    }
  }

  public StoredMedia storeAvatarImage(UUID userId, MultipartFile image) {
    String normalizedContentType = validateImage(image);

    try {
      String relativeDir = "avatars/" + userId;
      String publicDir = properties.getPublicBasePath().replaceAll("/+$", "") + "/avatars/" + userId;
      return storeImage(relativeDir, publicDir, image, normalizedContentType);
    } catch (IOException exception) {
      throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to store avatar image", exception);
    }
  }

  private StoredMedia storeImage(
      String relativeDirectory,
      String publicDirectory,
      MultipartFile image,
      String contentType) throws IOException {
    byte[] rawBytes = image.getBytes();
    Dimensions dimensions = readDimensions(rawBytes);
    if (!"image/webp".equals(contentType) && dimensions == null) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid or corrupted image content");
    }

    byte[] finalBytes = rawBytes;
    String finalContentType = contentType;
    if (rawBytes.length > RECOMPRESS_THRESHOLD_BYTES && MediaType.IMAGE_JPEG_VALUE.equals(contentType)) {
      byte[] compressed = recompressJpeg(rawBytes);
      if (compressed != null && compressed.length < rawBytes.length) {
        finalBytes = compressed;
        dimensions = readDimensions(finalBytes);
      }
    }

    String extension = extensionFor(finalContentType);
    String filename = UUID.randomUUID() + extension;
    String storedUrl = provider.store(relativeDirectory, publicDirectory, filename, finalBytes, finalContentType);

    return new StoredMedia(
        storedUrl,
        image.getOriginalFilename(),
        finalContentType,
        finalBytes.length,
        dimensions == null ? null : dimensions.width(),
        dimensions == null ? null : dimensions.height());
  }

  private String validateImage(MultipartFile image) {
    if (image == null || image.isEmpty()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Image file is empty");
    }

    if (image.getSize() > properties.getMaxImageBytes()) {
      throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "Image file is too large");
    }

    String normalized = normalizeContentType(image.getContentType());
    if (normalized == null || !ALLOWED_CONTENT_TYPES.contains(normalized)) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Only JPEG, PNG, and WEBP images are supported");
    }

    byte[] bytes;
    try {
      bytes = image.getBytes();
    } catch (IOException exception) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Unable to read uploaded image", exception);
    }

    if (!matchesMagicBytes(normalized, bytes)) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid image file signature");
    }
    return normalized;
  }

  private boolean matchesMagicBytes(String contentType, byte[] bytes) {
    if (bytes == null || bytes.length == 0) {
      return false;
    }
    if (MediaType.IMAGE_JPEG_VALUE.equals(contentType)) {
      return bytes.length >= 3
          && (bytes[0] & 0xFF) == 0xFF
          && (bytes[1] & 0xFF) == 0xD8
          && (bytes[2] & 0xFF) == 0xFF;
    }
    if (MediaType.IMAGE_PNG_VALUE.equals(contentType)) {
      return bytes.length >= 8
          && (bytes[0] & 0xFF) == 0x89
          && bytes[1] == 0x50
          && bytes[2] == 0x4E
          && bytes[3] == 0x47
          && bytes[4] == 0x0D
          && bytes[5] == 0x0A
          && bytes[6] == 0x1A
          && bytes[7] == 0x0A;
    }
    if ("image/webp".equals(contentType)) {
      return bytes.length >= 12
          && bytes[0] == 'R'
          && bytes[1] == 'I'
          && bytes[2] == 'F'
          && bytes[3] == 'F'
          && bytes[8] == 'W'
          && bytes[9] == 'E'
          && bytes[10] == 'B'
          && bytes[11] == 'P';
    }
    return false;
  }

  private String normalizeContentType(String contentType) {
    if (contentType == null) {
      return null;
    }
    String lower = contentType.split(";")[0].trim().toLowerCase(Locale.ROOT);
    if ("image/jpg".equals(lower)) {
      return MediaType.IMAGE_JPEG_VALUE;
    }
    return lower;
  }

  private Dimensions readDimensions(byte[] bytes) {
    try {
      BufferedImage buffered = ImageIO.read(new ByteArrayInputStream(bytes));
      if (buffered != null) {
        return new Dimensions(buffered.getWidth(), buffered.getHeight());
      }
    } catch (Exception ignored) {
      // Non-standard or WebP without ImageIO plugin falls back to null dimensions.
    }
    return null;
  }

  private byte[] recompressJpeg(byte[] bytes) {
    try {
      BufferedImage source = ImageIO.read(new ByteArrayInputStream(bytes));
      if (source == null) {
        return null;
      }

      BufferedImage target = source;
      int width = source.getWidth();
      int height = source.getHeight();
      if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
        double scale = Math.min((double) MAX_DIMENSION / width, (double) MAX_DIMENSION / height);
        int newWidth = Math.max(1, (int) Math.round(width * scale));
        int newHeight = Math.max(1, (int) Math.round(height * scale));
        BufferedImage resized = new BufferedImage(newWidth, newHeight, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = resized.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
        g.drawImage(source, 0, 0, newWidth, newHeight, null);
        g.dispose();
        target = resized;
      }

      Iterator<ImageWriter> writers = ImageIO.getImageWritersByFormatName("jpeg");
      if (!writers.hasNext()) {
        return null;
      }
      ImageWriter writer = writers.next();
      ByteArrayOutputStream output = new ByteArrayOutputStream();
      try (ImageOutputStream ios = ImageIO.createImageOutputStream(output)) {
        writer.setOutput(ios);
        ImageWriteParam param = writer.getDefaultWriteParam();
        if (param.canWriteCompressed()) {
          param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
          param.setCompressionQuality(0.82f);
        }
        writer.write(null, new IIOImage(target, null, null), param);
      } finally {
        writer.dispose();
      }
      return output.toByteArray();
    } catch (Exception ignored) {
      return null;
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

  private record Dimensions(int width, int height) {
  }
}
