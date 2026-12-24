package com.citypulse.geocoding;

import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

@Configuration
@EnableConfigurationProperties(GeocodingProperties.class)
public class GeocodingConfig {
  @Bean
  RestClient geocodingRestClient(GeocodingProperties properties) {
    return RestClient.builder()
        .baseUrl(properties.baseUrl())
        .defaultHeader(HttpHeaders.ACCEPT, MediaType.APPLICATION_JSON_VALUE)
        .defaultHeader(HttpHeaders.ACCEPT_LANGUAGE, "vi")
        .defaultHeader(
            HttpHeaders.USER_AGENT,
            "CityPulse/0.1 (geocoding proxy; contact=admin@citypulse.local)")
        .requestFactory(new SimpleClientHttpRequestFactory() {{
          setConnectTimeout(Duration.ofSeconds(5));
          setReadTimeout(Duration.ofSeconds(8));
        }})
        .build();
  }

  @Bean
  RestClient routingRestClient(
      @Value("${app.routing.osrm-base-url:https://router.project-osrm.org}") String osrmBaseUrl) {
    String cleanBaseUrl = osrmBaseUrl == null || osrmBaseUrl.isBlank()
        ? "https://router.project-osrm.org"
        : osrmBaseUrl.replaceAll("/+$", "");
    return RestClient.builder()
        .baseUrl(cleanBaseUrl)
        .defaultHeader(HttpHeaders.ACCEPT, MediaType.APPLICATION_JSON_VALUE)
        .defaultHeader(
            HttpHeaders.USER_AGENT,
            "CityPulse/0.1 (routing proxy; contact=admin@citypulse.local)")
        .requestFactory(new SimpleClientHttpRequestFactory() {{
          setConnectTimeout(Duration.ofSeconds(4));
          setReadTimeout(Duration.ofSeconds(4));
        }})
        .build();
  }
}
