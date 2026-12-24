package com.citypulse.incidents;

import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface IncidentRepository extends JpaRepository<Incident, UUID> {
  long countByStatus(IncidentStatus status);

  long countByReporterId(UUID reporterId);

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
      select category, count(*) as total
      from incidents
      group by category
      order by total desc, category asc
      """, nativeQuery = true)
  List<Object[]> countByCategory();

  @Query(value = """
      select district, count(*) as total, count(*) filter (where status = 'RESOLVED') as resolved
      from incidents
      group by district
      order by total desc, district asc
      limit 10
      """, nativeQuery = true)
  List<Object[]> countDistrictActivity();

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
      @Param("latitude") double latitude,
      @Param("longitude") double longitude,
      @Param("radiusMeters") double radiusMeters);

  @Query(value = """
      select *
      from incidents
      where status not in ('RESOLVED', 'REJECTED')
        and st_dwithin(
          location,
          st_setsrid(st_makepoint(:longitude, :latitude), 4326)::geography,
          :radiusMeters
        )
      order by
        case when :category is not null and lower(category) = lower(:category) then 0 else 1 end,
        st_distance(location, st_setsrid(st_makepoint(:longitude, :latitude), 4326)::geography) asc,
        created_at desc
      limit 10
      """, nativeQuery = true)
  List<Incident> findOpenDuplicates(
      @Param("latitude") double latitude,
      @Param("longitude") double longitude,
      @Param("radiusMeters") double radiusMeters,
      @Param("category") String category);

  @Query(value = """
      select
        st_y(location::geometry) as latitude,
        st_x(location::geometry) as longitude,
        count(*) as intensity
      from incidents
      where status <> 'RESOLVED'
      group by st_snaptogrid(location::geometry, :gridSize)
      """, nativeQuery = true)
  List<Object[]> heatmap(@Param("gridSize") double gridSize);
}
