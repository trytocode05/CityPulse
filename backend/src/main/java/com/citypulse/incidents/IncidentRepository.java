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
        st_y(snapped) as latitude,
        st_x(snapped) as longitude,
        count(*) as intensity
      from (
        select st_snaptogrid(location::geometry, :gridSize) as snapped
        from incidents
        where status <> 'RESOLVED'
      ) cells
      group by snapped
      """, nativeQuery = true)
  List<Object[]> heatmap(@Param("gridSize") double gridSize);

  @Query("""
      select count(i) from Incident i
      where i.status not in (com.citypulse.incidents.IncidentStatus.RESOLVED, com.citypulse.incidents.IncidentStatus.REJECTED)
        and lower(trim(i.district)) = lower(trim(:district))
      """)
  long countOpenByDistrict(@Param("district") String district);

  @Query(value = """
      select count(*)
      from incidents
      where status not in ('RESOLVED', 'REJECTED')
        and (
          lower(trim(district)) = lower(trim(:district))
          or st_dwithin(
            location,
            st_setsrid(st_makepoint(:longitude, :latitude), 4326)::geography,
            :radiusMeters
          )
        )
      """, nativeQuery = true)
  long countOpenMatchingAreaWithCoordinates(
      @Param("district") String district,
      @Param("latitude") double latitude,
      @Param("longitude") double longitude,
      @Param("radiusMeters") int radiusMeters);

  @Query(value = """
      select
        count(*) as total_incidents,
        count(*) filter (where status not in ('RESOLVED', 'REJECTED')) as open_incidents,
        count(*) filter (where status = 'RESOLVED') as resolved_incidents,
        coalesce(
          avg(
            case
              when status = 'RESOLVED' and resolved_at is not null and created_at is not null
              then greatest(0.0, extract(epoch from (resolved_at - created_at)) / 3600.0)
            end
          ),
          0.0
        ) as avg_resolution_hours,
        count(*) filter (
          where status = 'RESOLVED'
            and (sla_due_at is null or resolved_at is null or resolved_at <= sla_due_at)
        ) as resolved_within_sla,
        count(*) filter (where citizen_verified is true) as recent_verified_count
      from incidents
      """, nativeQuery = true)
  List<Object[]> fetchCivicInsightsSummary();

  @Query(value = """
      with open_by_district as (
        select
          coalesce(nullif(trim(district), ''), 'Khác') as district,
          count(*) as open_count,
          count(*) filter (where severity = 'CRITICAL') as critical_count
        from incidents
        where status not in ('RESOLVED', 'REJECTED')
        group by coalesce(nullif(trim(district), ''), 'Khác')
        order by open_count desc, critical_count desc, district asc
        limit 5
      ),
      top_cat as (
        select distinct on (coalesce(nullif(trim(district), ''), 'Khác'))
          coalesce(nullif(trim(district), ''), 'Khác') as district,
          category
        from incidents
        where status not in ('RESOLVED', 'REJECTED')
        group by coalesce(nullif(trim(district), ''), 'Khác'), category
        order by coalesce(nullif(trim(district), ''), 'Khác'), count(*) desc, category asc
      )
      select d.district, d.open_count, d.critical_count, coalesce(tc.category, 'other') as top_category
      from open_by_district d
      left join top_cat tc on tc.district = d.district
      order by d.open_count desc, d.critical_count desc, d.district asc
      """, nativeQuery = true)
  List<Object[]> fetchTopOpenDistrictHotspots();
}
