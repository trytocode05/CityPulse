package com.citypulse.geocoding;

import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/geocoding")
public class GeocodingController {
  private final GeocodingService geocodingService;

  public GeocodingController(GeocodingService geocodingService) {
    this.geocodingService = geocodingService;
  }

  @GetMapping("/search")
  public List<GeocodingSearchResult> search(
      @RequestParam String q,
      @RequestParam(required = false) String district,
      @RequestParam(required = false) Double latitude,
      @RequestParam(required = false) Double longitude,
      @RequestParam(required = false) Integer limit) {
    return geocodingService.search(q, district, latitude, longitude, limit);
  }

  @GetMapping("/reverse")
  public ReverseGeocodingResult reverse(
      @RequestParam double latitude,
      @RequestParam double longitude) {
    return geocodingService.reverse(latitude, longitude);
  }

  @GetMapping("/route")
  public RouteResponse route(
      @RequestParam double fromLat,
      @RequestParam double fromLon,
      @RequestParam double toLat,
      @RequestParam double toLon) {
    return geocodingService.route(fromLat, fromLon, toLat, toLon);
  }
}
