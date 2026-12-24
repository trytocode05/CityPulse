package com.citypulse.geocoding;

import java.text.Normalizer;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

final class VietnamGazetteer {
  private static final List<Entry> ENTRIES = List.of(
      // Hà Nội
      new Entry("vn-hn-1", "Hồ Hoàn Kiếm, Phường Hàng Trống, Quận Hoàn Kiếm, Hà Nội", "Hoàn Kiếm", 21.0285, 105.8520),
      new Entry("vn-hn-2", "Ngã tư Tràng Tiền - Hàng Bài, Quận Hoàn Kiếm, Hà Nội", "Hoàn Kiếm", 21.0244, 105.8535),
      new Entry("vn-hn-3", "Quảng trường Ba Đình, Phường Điện Biên, Quận Ba Đình, Hà Nội", "Ba Đình", 21.0369, 105.8347),
      new Entry("vn-hn-4", "Đường Kim Mã, Phường Ngọc Khánh, Quận Ba Đình, Hà Nội", "Ba Đình", 21.0308, 105.8143),
      new Entry("vn-hn-5", "Phố Huế - Thái Phiên, Phường Lê Đại Hành, Quận Hai Bà Trưng, Hà Nội", "Hai Bà Trưng", 21.0117, 105.8505),
      new Entry("vn-hn-6", "Đường Giải Phóng, Phường Đồng Tâm, Quận Hai Bà Trưng, Hà Nội", "Hai Bà Trưng", 20.9998, 105.8414),
      new Entry("vn-hn-7", "Ngã tư Sở, Phường Ngã Tư Sở, Quận Đống Đa, Hà Nội", "Đống Đa", 21.0032, 105.8206),
      new Entry("vn-hn-8", "Đường Tây Sơn, Phường Quang Trung, Quận Đống Đa, Hà Nội", "Đống Đa", 21.0095, 105.8245),
      new Entry("vn-hn-9", "Đường Xuân Thủy, Phường Dịch Vọng Hậu, Quận Cầu Giấy, Hà Nội", "Cầu Giấy", 21.0368, 105.7834),
      new Entry("vn-hn-10", "Đường Trần Duy Hưng, Phường Trung Hòa, Quận Cầu Giấy, Hà Nội", "Cầu Giấy", 21.0092, 105.8005),
      new Entry("vn-hn-11", "Đường Nguyễn Trãi, Phường Thượng Đình, Quận Thanh Xuân, Hà Nội", "Thanh Xuân", 20.9951, 105.8087),
      new Entry("vn-hn-12", "Hồ Tây - Đường Lạc Long Quân, Phường Nhật Tân, Quận Tây Hồ, Hà Nội", "Tây Hồ", 21.0695, 105.8124),
      new Entry("vn-hn-13", "Đường Nguyễn Văn Cừ, Phường Bồ Đề, Quận Long Biên, Hà Nội", "Long Biên", 21.0457, 105.8758),
      new Entry("vn-hn-14", "Đường Lê Đức Thọ, Phường Mỹ Đình 2, Quận Nam Từ Liêm, Hà Nội", "Nam Từ Liêm", 21.0282, 105.7689),
      new Entry("vn-hn-15", "Khu đô thị Linh Đàm, Phường Hoàng Liệt, Quận Hoàng Mai, Hà Nội", "Hoàng Mai", 20.9675, 105.8286),
      new Entry("vn-hn-16", "Đường Quang Trung, Phường La Khê, Quận Hà Đông, Hà Nội", "Hà Đông", 20.9672, 105.7675),
      // TP. Hồ Chí Minh
      new Entry("vn-hcm-1", "Đường Nguyễn Huệ, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh", "Quận 1", 10.7745, 106.7035),
      new Entry("vn-hcm-2", "Chợ Bến Thành, Phường Bến Thành, Quận 1, TP. Hồ Chí Minh", "Quận 1", 10.7725, 106.6980),
      new Entry("vn-hcm-3", "Đường Võ Văn Tần, Phường Võ Thị Sáu, Quận 3, TP. Hồ Chí Minh", "Quận 3", 10.7778, 106.6904),
      new Entry("vn-hcm-4", "Đường Nguyễn Văn Linh, Phường Tân Phong, Quận 7, TP. Hồ Chí Minh", "Quận 7", 10.7294, 106.7069),
      new Entry("vn-hcm-5", "Ngã tư Hàng Xanh, Phường 25, Quận Bình Thạnh, TP. Hồ Chí Minh", "Bình Thạnh", 10.8012, 106.7115),
      new Entry("vn-hcm-6", "Đường Phan Đăng Lưu, Phường 3, Quận Phú Nhuận, TP. Hồ Chí Minh", "Phú Nhuận", 10.8019, 106.6836),
      new Entry("vn-hcm-7", "Đường Cộng Hòa, Phường 13, Quận Tân Bình, TP. Hồ Chí Minh", "Tân Bình", 10.8021, 106.6476),
      new Entry("vn-hcm-8", "Đường Võ Văn Ngân, Phường Linh Chiểu, TP. Thủ Đức, TP. Hồ Chí Minh", "Thủ Đức", 10.8506, 106.7621),
      new Entry("vn-hcm-9", "Đường Quang Trung, Phường 10, Quận Gò Vấp, TP. Hồ Chí Minh", "Gò Vấp", 10.8291, 106.6708),
      new Entry("vn-hcm-10", "Đường Kinh Dương Vương, Phường An Lạc, Quận Bình Tân, TP. Hồ Chí Minh", "Bình Tân", 10.7429, 106.6143),
      // Đà Nẵng & các đô thị lớn
      new Entry("vn-dn-1", "Cầu Rồng - Đường Nguyễn Văn Linh, Quận Hải Châu, Đà Nẵng", "Hải Châu", 16.0611, 108.2275),
      new Entry("vn-dn-2", "Bãi biển Mỹ Khê - Đường Võ Nguyên Giáp, Quận Sơn Trà, Đà Nẵng", "Sơn Trà", 16.0628, 108.2464),
      new Entry("vn-hp-1", "Nhà hát lớn Hải Phòng, Quận Hồng Bàng, Hải Phòng", "Hồng Bàng", 20.8569, 106.6828),
      new Entry("vn-ct-1", "Bến Ninh Kiều, Quận Ninh Kiều, Cần Thơ", "Ninh Kiều", 10.0329, 105.7885));

  private VietnamGazetteer() {
  }

  static List<GeocodingSearchResult> search(
      String query,
      String district,
      Double latitude,
      Double longitude,
      int limit) {
    String normQuery = fold(query);
    String normDistrict = fold(district);

    List<Entry> matched = ENTRIES.stream()
        .filter(entry -> {
          String hay = fold(entry.displayName() + " " + entry.district());
          boolean queryMatch = normQuery.isBlank()
              || hay.contains(normQuery)
              || containsAnyToken(hay, normQuery);
          boolean districtMatch = normDistrict.isBlank() || fold(entry.district()).contains(normDistrict);
          return queryMatch && districtMatch;
        })
        .sorted(Comparator.comparingDouble(entry -> scoreEntry(entry, normQuery, normDistrict, latitude, longitude)))
        .limit(limit)
        .toList();

    if (matched.isEmpty() && !normDistrict.isBlank()) {
      matched = ENTRIES.stream()
          .filter(entry -> fold(entry.district()).contains(normDistrict))
          .limit(limit)
          .toList();
    }

    if (matched.isEmpty()) {
      matched = ENTRIES.stream()
          .sorted(Comparator.comparingDouble(entry ->
              latitude != null && longitude != null ? distanceKm(latitude, longitude, entry.latitude(), entry.longitude()) : 0.0))
          .limit(Math.min(limit, 4))
          .toList();
    }

    return matched.stream()
        .map(entry -> new GeocodingSearchResult(
            entry.placeId(),
            entry.displayName(),
            entry.district(),
            entry.latitude(),
            entry.longitude(),
            query + " (dự phòng nội bộ)"))
        .toList();
  }

  static ReverseGeocodingResult reverse(double latitude, double longitude) {
    Entry nearest = ENTRIES.stream()
        .min(Comparator.comparingDouble(entry -> distanceKm(latitude, longitude, entry.latitude(), entry.longitude())))
        .orElse(ENTRIES.getFirst());

    double distKm = distanceKm(latitude, longitude, nearest.latitude(), nearest.longitude());
    if (distKm <= 35.0) {
      String displayName = String.format(
          Locale.ROOT,
          "Gần %s (%.5f, %.5f)",
          nearest.displayName(),
          latitude,
          longitude);
      return new ReverseGeocodingResult(displayName, nearest.district(), latitude, longitude);
    }

    String fallbackName = String.format(Locale.ROOT, "Vị trí %.5f, %.5f, Việt Nam", latitude, longitude);
    return new ReverseGeocodingResult(fallbackName, "Khác", latitude, longitude);
  }

  private static boolean containsAnyToken(String haystack, String query) {
    String[] tokens = query.split("\\s+");
    for (String token : tokens) {
      if (token.length() >= 2 && haystack.contains(token)) {
        return true;
      }
    }
    return false;
  }

  private static double scoreEntry(
      Entry entry,
      String normQuery,
      String normDistrict,
      Double latitude,
      Double longitude) {
    double score = 0.0;
    String hay = fold(entry.displayName());
    if (!normQuery.isBlank() && hay.contains(normQuery)) {
      score -= 100.0;
    }
    if (!normDistrict.isBlank() && fold(entry.district()).contains(normDistrict)) {
      score -= 50.0;
    }
    if (latitude != null && longitude != null) {
      score += distanceKm(latitude, longitude, entry.latitude(), entry.longitude());
    }
    return score;
  }

  private static double distanceKm(double lat1, double lon1, double lat2, double lon2) {
    double r = 6371.0;
    double dLat = Math.toRadians(lat2 - lat1);
    double dLon = Math.toRadians(lon2 - lon1);
    double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
        + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2))
            * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return r * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  private static String fold(String input) {
    if (input == null) {
      return "";
    }
    String normalized = Normalizer.normalize(input, Normalizer.Form.NFD)
        .replaceAll("\\p{M}+", "")
        .replace('đ', 'd')
        .replace('Đ', 'D');
    return normalized.toLowerCase(Locale.ROOT).trim();
  }

  private record Entry(String placeId, String displayName, String district, double latitude, double longitude) {
  }
}
