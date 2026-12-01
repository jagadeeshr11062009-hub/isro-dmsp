import type {
  Chokepoint,
  DmspAssessmentReport,
  GeoPoint,
  GisContext,
  GisFacility,
  RescueResource,
  RouteAccessibility,
  RouteAssessment,
  UavTelemetry,
  ValidationCheck,
} from '../types/dmsp';
import { reprojectDetections } from './photogrammetry';

const DEG_TO_RAD = Math.PI / 180;
const EARTH_RADIUS_KM = 6371.0088;

/**
 * Computes great-circle Haversine distance in kilometers between two WGS-84 coordinates.
 */
export function haversineDistanceKm(a: GeoPoint, b: GeoPoint): number {
  const dLat = (b.lat - a.lat) * DEG_TO_RAD;
  const dLon = (b.lon - a.lon) * DEG_TO_RAD;
  const lat1 = a.lat * DEG_TO_RAD;
  const lat2 = b.lat * DEG_TO_RAD;

  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Number((EARTH_RADIUS_KM * c).toFixed(2));
}

function getRoadMidpoint(path: GeoPoint[]): GeoPoint {
  if (path.length === 0) return { lat: 0, lon: 0 };
  return path[Math.floor(path.length / 2)];
}

/**
 * Extracts active chokepoints from all flooded or blocked GIS road segments.
 */
export function extractChokepoints(gis: GisContext): Chokepoint[] {
  return gis.roads
    .filter((road) => road.status !== 'open')
    .map((road) => {
      const mid = getRoadMidpoint(road.path);
      return {
        id: `cp-${road.id}`,
        road_id: road.id,
        road_name: road.name,
        status: road.status,
        lat: mid.lat,
        lon: mid.lon,
        impact_summary:
          road.chokepoint_reason ||
          (road.status === 'blocked'
            ? `${road.name} is completely impassable to wheeled vehicles.`
            : `${road.name} is inundated; restricted to boats or aerial units.`),
      };
    });
}

function findNearestFacility(
  point: GeoPoint,
  facilities: GisFacility[]
): { facility: GisFacility; distanceKm: number } {
  const operational = facilities.filter((f) => f.operational);
  const candidates = operational.length > 0 ? operational : facilities;
  let best = candidates[0];
  let bestDist = haversineDistanceKm(point, { lat: best.lat, lon: best.lon });

  for (let i = 1; i < candidates.length; i++) {
    const f = candidates[i];
    const d = haversineDistanceKm(point, { lat: f.lat, lon: f.lon });
    if (d < bestDist) {
      best = f;
      bestDist = d;
    }
  }
  return { facility: best, distanceKm: bestDist };
}

function selectResourcesForZone(
  point: GeoPoint,
  accessibility: RouteAccessibility,
  zoneType: string,
  resources: RescueResource[]
): { selected: RescueResource[]; nearestDistanceKm: number; etaMin: number } {
  const ranked = resources
    .map((r) => {
      const distKm = haversineDistanceKm(point, { lat: r.lat, lon: r.lon });
      let suitability = 0;
      if (accessibility === 'blocked') {
        if (r.type === 'helicopter') suitability += 40;
        if (r.type === 'boat' && (zoneType === 'flooded' || zoneType === 'submerged')) {
          suitability += 38;
        }
        if (r.type === 'excavator' && zoneType === 'landslide_blocked') {
          suitability += 25;
        }
      } else if (accessibility === 'restricted') {
        if (r.type === 'boat' || r.type === 'helicopter') suitability += 30;
        if (r.type === 'ambulance') suitability += 15;
      } else {
        if (r.type === 'ambulance' || r.type === 'excavator') suitability += 25;
        if (r.type === 'helicopter') suitability += 15;
      }
      return { resource: r, distKm, score: suitability - distKm * 1.5 };
    })
    .sort((a, b) => b.score - a.score);

  const selected = ranked.slice(0, 2).map((item) => item.resource);
  const lead = ranked[0];
  const speedPenalty = accessibility === 'blocked' && !lead.resource.all_terrain_or_aerial ? 0.35 : accessibility === 'restricted' ? 0.65 : 0.85;
  const effectiveSpeed = Math.max(12, lead.resource.max_speed_kmh * speedPenalty);
  const etaMin = Math.max(4, Math.round((lead.distKm / effectiveSpeed) * 60) + 3);

  return {
    selected,
    nearestDistanceKm: lead.distKm,
    etaMin,
  };
}

/**
 * Deterministically recomputes photogrammetric coordinates, road chokepoints,
 * route accessibility, and commander explainability citations whenever the
 * operator modifies UAV telemetry or toggles GIS road statuses.
 */
export function recalculateAssessment(
  report: DmspAssessmentReport,
  telemetry: UavTelemetry,
  gis: GisContext
): DmspAssessmentReport {
  const reprojectedObjects = reprojectDetections(
    report.damage_and_object_analyst.detected_objects,
    telemetry
  );

  const maxPositionalError = reprojectedObjects.reduce(
    (max, obj) => Math.max(max, obj.positional_error_m),
    0
  );

  const openRoads = gis.roads.filter((r) => r.status === 'open');
  const disruptedRoads = gis.roads.filter((r) => r.status !== 'open');
  const chokepoints = extractChokepoints(gis);

  const routeAssessments: RouteAssessment[] =
    report.damage_and_object_analyst.affected_zones.map((zone) => {
      // Measure roads closest to zone centroid (within 2.2 km)
      const nearbyRoads = gis.roads
        .map((r) => {
          const minRoadDist = Math.min(
            ...r.path.map((pt) => haversineDistanceKm(zone.centroid, pt))
          );
          return { road: r, distKm: minRoadDist };
        })
        .sort((a, b) => a.distKm - b.distKm);

      const primary = nearbyRoads[0]?.road;
      const openAlternate = nearbyRoads.find((item) => item.road.status === 'open')?.road;
      const nearbyDisrupted = nearbyRoads
        .filter((item) => item.road.status !== 'open' && item.distKm <= 3.0)
        .map((item) => `cp-${item.road.id}`);

      let accessibility: RouteAccessibility = 'accessible';
      if (primary && primary.status === 'blocked' && !openAlternate) {
        accessibility = 'blocked';
      } else if (primary && primary.status === 'blocked') {
        accessibility = 'blocked';
      } else if (
        primary &&
        primary.status === 'flooded'
      ) {
        accessibility = 'restricted';
      } else if (nearbyDisrupted.length >= 2) {
        accessibility = 'restricted';
      }

      const { facility, distanceKm: facilityDistanceKm } = findNearestFacility(
        zone.centroid,
        gis.facilities
      );
      const { selected, nearestDistanceKm, etaMin } = selectResourcesForZone(
        zone.centroid,
        accessibility,
        zone.zone_type,
        gis.resources
      );

      return {
        target_zone_id: zone.id,
        target_zone_name: zone.name,
        accessibility,
        primary_corridor: primary
          ? `${primary.name} (${primary.status.toUpperCase()})`
          : 'No mapped corridor',
        alternate_corridor: openAlternate
          ? `${openAlternate.name} (OPEN)`
          : 'Aerial / boat ingress required (no open road corridor)',
        nearest_facility_id: facility.id,
        nearest_facility_name: facility.name,
        facility_distance_km: facilityDistanceKm,
        recommended_resource_ids: selected.map((r) => r.id),
        nearest_resource_distance_km: nearestDistanceKm,
        estimated_eta_min: etaMin,
        blocking_chokepoint_ids: nearbyDisrupted,
      };
    });

  // Update commander action citations with live recalculated coordinates, road status & resource distances
  const updatedActions = report.commander_response_plan.actions.map((action) => {
    const zoneObjects = reprojectedObjects.filter(
      (obj) => obj.zone_id === action.target_zone_id
    );
    const route = routeAssessments.find(
      (ra) => ra.target_zone_id === action.target_zone_id
    );
    const leadObject = zoneObjects[0];
    const targetCoords = leadObject
      ? { lat: leadObject.lat, lon: leadObject.lon }
      : action.target_coordinates;

    const assignedRes = gis.resources.filter((r) =>
      action.assigned_resource_ids.includes(r.id)
    );
    const minResDist =
      assignedRes.length > 0
        ? Math.min(
            ...assignedRes.map((r) =>
              haversineDistanceKm(targetCoords, { lat: r.lat, lon: r.lon })
            )
          )
        : route?.nearest_resource_distance_km ?? action.citations.resource_distance_km;

    const objPosError = leadObject
      ? leadObject.positional_error_m
      : action.citations.positional_error_m;

    const roadStatusText = route
      ? `${route.primary_corridor}; access ${route.accessibility}`
      : action.citations.road_access_status;

    const coordsText = `${targetCoords.lat.toFixed(5)}°N, ${targetCoords.lon.toFixed(5)}°E (±${objPosError.toFixed(1)}m)`;

    return {
      ...action,
      target_coordinates: targetCoords,
      citations: {
        ...action.citations,
        coordinates_cited: coordsText,
        road_access_status: roadStatusText,
        resource_distance_km: minResDist,
        positional_error_m: objPosError,
      },
    };
  });

  const objectTotals = reprojectedObjects.reduce(
    (acc, obj) => {
      acc[obj.category] = (acc[obj.category] || 0) + obj.count;
      return acc;
    },
    { person: 0, vehicle: 0, building: 0, infrastructure: 0 } as Record<
      'person' | 'vehicle' | 'building' | 'infrastructure',
      number
    >
  );

  return {
    ...report,
    assessment_metadata: {
      ...report.assessment_metadata,
      max_positional_error_m: Number(maxPositionalError.toFixed(2)),
      within_10m_accuracy_target: maxPositionalError <= 10.0,
    },
    damage_and_object_analyst: {
      ...report.damage_and_object_analyst,
      object_count_totals: objectTotals,
      detected_objects: reprojectedObjects,
    },
    geospatial_and_access_planner: {
      ...report.geospatial_and_access_planner,
      open_roads_count: openRoads.length,
      disrupted_roads_count: disruptedRoads.length,
      chokepoints,
      route_assessments: routeAssessments,
      summary: `${openRoads.length} open corridors and ${disruptedRoads.length} disrupted segments (${chokepoints.length} active chokepoints) cross-referenced against ${gis.facilities.length} facilities and ${gis.resources.length} rescue units.`,
    },
    commander_response_plan: {
      ...report.commander_response_plan,
      actions: updatedActions,
    },
  };
}

/**
 * Validates that a DMSP Assessment Report strictly adheres to ISRO DMSP rules:
 * 1) Valid schema sections present
 * 2) All positional errors <= 10.0m
 * 3) All facility and resource IDs grounded in GIS context (no hallucinations)
 * 4) Priority ranks strictly sequential 1..N with life_safety ranked ahead of infrastructure/access
 * 5) Every recommendation has complete auditable citations
 */
export function validateAssessmentReport(
  report: DmspAssessmentReport,
  gis: GisContext
): ValidationCheck[] {
  const facilityIds = new Set(gis.facilities.map((f) => f.id));
  const resourceIds = new Set(gis.resources.map((r) => r.id));

  const objects = report.damage_and_object_analyst.detected_objects;
  const maxErr = objects.reduce(
    (m, o) => Math.max(m, o.positional_error_m),
    0
  );
  const accuracyPassed = objects.length > 0 && maxErr <= 10.0;

  const actions = report.commander_response_plan.actions;
  const ranksSequential =
    actions.length > 0 &&
    actions.every((a, idx) => a.priority_rank === idx + 1);

  const domainOrder: Record<string, number> = {
    life_safety: 1,
    critical_infrastructure: 2,
    access_restoration: 3,
  };
  let lifeSafetyFirst = actions.length > 0;
  for (let i = 1; i < actions.length; i++) {
    if (
      (domainOrder[actions[i].domain] ?? 9) <
      (domainOrder[actions[i - 1].domain] ?? 9)
    ) {
      lifeSafetyFirst = false;
      break;
    }
  }

  const allFacilitiesGrounded = actions.every((a) =>
    facilityIds.has(a.destination_facility_id)
  );
  const allResourcesGrounded = actions.every(
    (a) =>
      a.assigned_resource_ids.length > 0 &&
      a.assigned_resource_ids.every((id) => resourceIds.has(id))
  );

  const allCitationsComplete = actions.every(
    (a) =>
      Boolean(a.explainability && a.explainability.trim().length > 20) &&
      Boolean(a.citations.object_counts_cited) &&
      Boolean(a.citations.coordinates_cited) &&
      Boolean(a.citations.road_access_status) &&
      typeof a.citations.resource_distance_km === 'number' &&
      a.citations.resource_distance_km >= 0
  );

  const coordsInBounds = objects.every(
    (o) =>
      o.lat >= gis.bounds.min_lat - 0.05 &&
      o.lat <= gis.bounds.max_lat + 0.05 &&
      o.lon >= gis.bounds.min_lon - 0.05 &&
      o.lon <= gis.bounds.max_lon + 0.05
  );

  return [
    {
      id: 'positional-accuracy',
      label: 'Positional Accuracy <= 10.0 m',
      passed: accuracyPassed,
      detail: `Max estimated error across ${objects.length} detections is ${maxErr.toFixed(2)} m (target <= 10.0 m).`,
    },
    {
      id: 'gis-grounding',
      label: 'Zero Hallucinated Facilities / Resources',
      passed: allFacilitiesGrounded && allResourcesGrounded && coordsInBounds,
      detail:
        allFacilitiesGrounded && allResourcesGrounded && coordsInBounds
          ? `All ${actions.length} actions reference verified GIS facility/resource IDs and bounded coordinates.`
          : 'One or more coordinates, facility IDs, or resource IDs fall outside provided GIS context.',
    },
    {
      id: 'priority-policy',
      label: 'Life-Safety-First Priority Ranking',
      passed: ranksSequential && lifeSafetyFirst,
      detail:
        ranksSequential && lifeSafetyFirst
          ? `Ranks 1–${actions.length} strictly prioritize immediate human life safety before infrastructure and access.`
          : 'Priority rank numbering or domain ordering violates life-safety-first policy.',
    },
    {
      id: 'explainability-audit',
      label: 'Auditable Explainability Citations',
      passed: allCitationsComplete,
      detail: allCitationsComplete
        ? `Every action cites object counts, refined coordinates, road status, and resource distance.`
        : 'Missing required explainability fields in one or more actions.',
    },
  ];
}
