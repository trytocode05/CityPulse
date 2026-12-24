package com.citypulse.geocoding;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withTooManyRequests;

import com.citypulse.common.ApiException;
import java.util.List;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class GeocodingServiceTest {
  private MockRestServiceServer server;
  private GeocodingService geocodingService;

  @BeforeEach
  void setUp() {
    RestClient.Builder builder = RestClient.builder().baseUrl("https://nominatim.test");
    server = MockRestServiceServer.bindTo(builder).build();
    GeocodingProperties props = new GeocodingProperties(
        "https://nominatim.test",
        "vn",
        "Việt Nam",
        "Hà Nội",
        8);
    geocodingService = new GeocodingService(builder.build(), props);
  }

  @Test
  void searchFallsBackToVietnamGazetteerWhenNominatimRateLimits() {
    server.expect(requestTo(Matchers.containsString("/search")))
        .andRespond(withTooManyRequests());

    List<GeocodingSearchResult> results = geocodingService.search("Nguyễn Huệ", "Quận 1", null, null, 5);

    assertThat(results).isNotEmpty();
    assertThat(results.getFirst().district()).isEqualTo("Quận 1");
    assertThat(results.getFirst().displayName()).contains("Nguyễn Huệ");
    server.verify();
  }

  @Test
  void reverseFallsBackToVietnamGazetteerWhenNominatimFailsAndValidatesCoordinates() {
    server.expect(requestTo(Matchers.containsString("/reverse")))
        .andRespond(withTooManyRequests());

    ReverseGeocodingResult result = geocodingService.reverse(21.0285, 105.8520);

    assertThat(result.district()).isEqualTo("Hoàn Kiếm");
    assertThat(result.displayName()).contains("Hoàn Kiếm");
    server.verify();

    assertThatThrownBy(() -> geocodingService.reverse(100.0, 105.0))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);
  }
}
