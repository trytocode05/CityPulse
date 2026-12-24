package com.citypulse.watchlist;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface WatchedAreaRepository extends JpaRepository<WatchedArea, UUID> {
  long countByUserId(UUID userId);

  List<WatchedArea> findByUserEmailIgnoreCaseOrderByCreatedAtDesc(String email);

  @Query(value = """
      select distinct wa.*
      from watched_areas wa
      where lower(trim(wa.district)) = lower(trim(:district))
         or (
           wa.latitude is not null
           and wa.longitude is not null
           and st_dwithin(
             st_setsrid(st_makepoint(wa.longitude::double precision, wa.latitude::double precision), 4326)::geography,
             st_setsrid(st_makepoint(:longitude, :latitude), 4326)::geography,
             wa.radius_meters
           )
         )
      """, nativeQuery = true)
  List<WatchedArea> findMatchingAreas(
      @Param("district") String district,
      @Param("latitude") double latitude,
      @Param("longitude") double longitude);
}
