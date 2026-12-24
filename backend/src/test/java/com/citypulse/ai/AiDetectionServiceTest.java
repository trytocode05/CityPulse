package com.citypulse.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.citypulse.common.ApiException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;

class AiDetectionServiceTest {
  private final ObjectMapper objectMapper = new ObjectMapper();

  @Test
  void detectUsesLocalFallbackWhenServiceDisabledAndFallbackEnabled() {
    AiDetectionProperties props = new AiDetectionProperties();
    props.setEnabled(false);
    props.setFallbackToMock(true);

    AiDetectionService service = new AiDetectionService(props, objectMapper);
    MockMultipartFile file = new MockMultipartFile(
        "image", "flood-street.jpg", "image/jpg", new byte[] {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0});

    AiDetectionResponse response = service.detect(file);

    assertThat(response.category()).isEqualTo("flood");
    assertThat(response.severity()).isEqualTo("CRITICAL");
    assertThat(response.mockMode()).isTrue();
    assertThat(response.modelVersion()).isEqualTo("citypulse-backend-fallback-v1");
    assertThat(response.detections()).hasSize(1);
    assertThat(response.imageWidth()).isEqualTo(640);
    assertThat(response.imageHeight()).isEqualTo(480);
  }

  @Test
  void detectFallsBackWhenAiServiceReturns503AndFallbackEnabled() throws IOException {
    HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext("/detect", exchange -> {
      byte[] body = "unavailable".getBytes(StandardCharsets.UTF_8);
      exchange.sendResponseHeaders(503, body.length);
      exchange.getResponseBody().write(body);
      exchange.close();
    });
    server.start();

    try {
      AiDetectionProperties props = new AiDetectionProperties();
      props.setEnabled(true);
      props.setFallbackToMock(true);
      props.setTimeout(Duration.ofSeconds(3));
      props.setServiceUrl("http://127.0.0.1:" + server.getAddress().getPort());

      AiDetectionService service = new AiDetectionService(props, objectMapper);
      MockMultipartFile file = new MockMultipartFile(
          "image", "trash-bin.png", "image/png",
          new byte[] {(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A});

      AiDetectionResponse response = service.detect(file);
      assertThat(response.category()).isEqualTo("garbage");
      assertThat(response.mockMode()).isTrue();
      assertThat(response.detections()).isNotEmpty();
    } finally {
      server.stop(0);
    }
  }

  @Test
  void detectRejectsInvalidImagesAndThrows503WhenDisabledWithoutFallback() {
    AiDetectionProperties props = new AiDetectionProperties();
    props.setEnabled(false);
    props.setFallbackToMock(false);
    AiDetectionService service = new AiDetectionService(props, objectMapper);

    MockMultipartFile empty = new MockMultipartFile("image", "empty.jpg", "image/jpeg", new byte[0]);
    assertThatThrownBy(() -> service.detect(empty))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);

    MockMultipartFile text = new MockMultipartFile("image", "note.txt", "text/plain", "hello".getBytes(StandardCharsets.UTF_8));
    assertThatThrownBy(() -> service.detect(text))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);

    MockMultipartFile spoofedBytes = new MockMultipartFile("image", "fake.jpg", "image/jpeg", new byte[] {1, 2, 3});
    assertThatThrownBy(() -> service.detect(spoofedBytes))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);

    MockMultipartFile valid = new MockMultipartFile(
        "image", "road.jpg", "image/jpeg", new byte[] {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0});
    assertThatThrownBy(() -> service.detect(valid))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
  }
}
