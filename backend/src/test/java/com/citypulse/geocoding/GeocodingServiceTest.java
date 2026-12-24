package com.citypulse.geocoding;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withTooManyRequests;

import com.citypulse.common.ApiException;
import java.util.List;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class GeocodingServiceTest {
  private MockRestServiceServer server;
  private MockRestServiceServer routingServer;
  private GeocodingService geocodingService;

  @BeforeEach
  void setUp() {
    RestClient.Builder builder = RestClient.builder().baseUrl("https://nominatim.test");
    server = MockRestServiceServer.bindTo(builder).build();
    RestClient.Builder routingBuilder = RestClient.builder().baseUrl("https://osrm.test");
    routingServer = MockRestServiceServer.bindTo(routingBuilder).build();
    GeocodingProperties props = new GeocodingProperties(
        "https://nominatim.test",
        "vn",
        "Việt Nam",
        "Hà Nội",
        8);
    geocodingService = new GeocodingService(builder.build(), props, routingBuilder.build());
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

  @Test
  void routeTranslatesOsrmStepsToVietnameseAndFallsBackDeterministicallyOnFailure() {
    String osrmJson = """
        {
          "code": "Ok",
          "routes": [{
            "distance": 1250.4,
            "duration": 210.8,
            "geometry": {
              "coordinates": [[105.8542, 21.0285], [105.8560, 21.0295], [105.8580, 21.0310]]
            },
            "legs": [{
              "steps": [
                {"name": "Đinh Tiên Hoàng", "distance": 450.0, "duration": 75.0, "maneuver": {"type": "depart", "modifier": "straight"}},
                {"name": "Hàng Bài", "distance": 800.4, "duration": 135.8, "maneuver": {"type": "turn", "modifier": "right"}},
                {"name": "Tràng Tiền", "distance": 0.0, "duration": 0.0, "maneuver": {"type": "arrive"}}
              ]
            }]
          }]
        }
        """;
    routingServer.expect(requestTo(Matchers.containsString("/route/v1/driving/")))
        .andRespond(withSuccess(osrmJson, MediaType.APPLICATION_JSON));

    RouteResponse osrmRoute = geocodingService.route(21.0285, 105.8542, 21.0310, 105.8580);
    assertThat(osrmRoute.mode()).isEqualTo("osrm");
    assertThat(osrmRoute.geometry()).hasSize(3);
    assertThat(osrmRoute.steps()).extracting(RouteResponse.RouteStep::instruction)
        .containsExactly(
            "Xuất phát trên Đinh Tiên Hoàng",
            "Rẽ phải vào Hàng Bài",
            "Đã đến điểm sự cố tại Tràng Tiền");
    routingServer.verify();

    routingServer.reset();
    routingServer.expect(requestTo(Matchers.containsString("/route/v1/driving/")))
        .andRespond(withServerError());

    RouteResponse fallback = geocodingService.route(21.0244, 105.8535, 21.0369, 105.8347);
    assertThat(fallback.mode()).isEqualTo("fallback");
    assertThat(fallback.distanceMeters()).isGreaterThan(0);
    assertThat(fallback.durationSeconds()).isGreaterThan(0);
    assertThat(fallback.geometry().size()).isGreaterThanOrEqualTo(2);
    assertThat(fallback.steps()).isNotEmpty();

    assertThatThrownBy(() -> geocodingService.route(Double.NaN, 105.85, 21.03, 105.86))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);
    assertThatThrownBy(() -> geocodingService.route(91.0, 105.85, 21.03, 105.86))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);

    RouteResponse zeroRoute = geocodingService.route(21.0285, 105.8542, 21.0285, 105.8542);
    assertThat(zeroRoute.distanceMeters()).isZero();
    assertThat(zeroRoute.durationSeconds()).isZero();
    assertThat(zeroRoute.steps()).hasSize(1);
    assertThat(zeroRoute.steps().getFirst().distanceMeters()).isZero();

    assertThatThrownBy(() -> geocodingService.search("Hồ Gươm", "Hoàn Kiếm", Double.NaN, 105.85, 5))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);
    assertThatThrownBy(() -> geocodingService.search("Hồ Gươm", "Hoàn Kiếm", 21.02, 181.0, 5))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.BAD_REQUEST);
  }
}
