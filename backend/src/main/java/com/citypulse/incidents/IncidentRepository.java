package com.citypulse.incidents;

import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface IncidentRepository extends JpaRepository<Incident, UUID> {
  long countByStatus(IncidentStatus status);

  List<Incident> findByReporterEmailIgnoreCase(String email, Sort sort);

  List<Incident> findByStatus(IncidentStatus status, Sort sort);

  List<Incident> findByDistrictIgnoreCase(String district, Sort sort);

  List<Incident> findByStatusAndDistrictIgnoreCase(IncidentStatus status, String district, Sort sort);

  @Query(value = """
      select cast(created_at as date) as day, count(*) as total
      from incidents
      group by cast(created_at as date)
      order by day
      """, nativeQuery = true)
  List<Object[]> countDailyTrend();

  @Query(value = """
      select district, count(*) as total
      from incidents
      group by district
      order by total desc, district asc
      limit 5
      """, nativeQuery = true)
  List<Object[]> countTopDistricts();

  @Query(value = """
      select *
      from incidents
      where st_dwithin(
        location,
        st_setsrid(st_makepoint(:longitude, :latitude), 4326)::geography,
        :radiusMeters
      )
      order by created_at desc
      """, nativeQuery = true)
  List<Incident> findNearby(
      @org.springframework.data.repository.query.Param("latitude") double latitude,
      @org.springframework.data.repository.query.Param("longitude") double longitude,
      @org.springframework.data.repository.query.Param("radiusMeters") double radiusMeters);

  @Query(value = """
      select
        st_y(location::geometry) as latitude,
        st_x(location::geometry) as longitude,
        count(*) as intensity
      from incidents
      where status <> 'RESOLVED'
      group by st_snaptogrid(location::geometry, :gridSize)
      """, nativeQuery = true)
  List<Object[]> heatmap(@org.springframework.data.repository.query.Param("gridSize") double gridSize);
}
