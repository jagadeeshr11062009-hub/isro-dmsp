import type { DmspAssessmentReport, GisContext } from '../types/dmsp';

export interface GeoJsonFeature {
  type: 'Feature';
  id: string;
  geometry:
    | { type: 'Point'; coordinates: [number, number] }
    | { type: 'LineString'; coordinates: Array<[number, number]> }
    | { type: 'Polygon'; coordinates: Array<Array<[number, number]>> };
  properties: Record<string, string | number | boolean | null>;
}

export interface GeoJsonFeatureCollection {
  type: 'FeatureCollection';
  name: string;
  metadata: {
    scenario_id: string;
    region: string;
    assessed_at_utc: string;
    max_positional_error_m: number;
    within_10m_accuracy_target: boolean;
  };
  features: GeoJsonFeature[];
}

/**
 * Converts a DMSP Assessment Report and GIS Context into an RFC 7946 GeoJSON
 * FeatureCollection with [lon, lat] WGS-84 coordinates.
 */
export function reportToGeoJson(
  report: DmspAssessmentReport,
  gis: GisContext
): GeoJsonFeatureCollection {
  const features: GeoJsonFeature[] = [];

  // 1. Affected Disaster Zones (Polygons)
  for (const zone of report.damage_and_object_analyst.affected_zones) {
    const ring: Array<[number, number]> = zone.polygon.map((p) => [p.lon, p.lat]);
    if (
      ring.length > 0 &&
      (ring[0][0] !== ring[ring.length - 1][0] ||
        ring[0][1] !== ring[ring.length - 1][1])
    ) {
      ring.push([ring[0][0], ring[0][1]]);
    }
    features.push({
      type: 'Feature',
      id: zone.id,
      geometry: {
        type: 'Polygon',
        coordinates: [ring],
      },
      properties: {
        feature_kind: 'affected_zone',
        name: zone.name,
        zone_type: zone.zone_type,
        change_severity: zone.change_severity,
        area_sq_km: zone.area_sq_km,
        estimated_exposed_population: zone.estimated_exposed_population,
      },
    });
  }

  // 2. GIS Road Corridors (LineStrings)
  for (const road of gis.roads) {
    features.push({
      type: 'Feature',
      id: road.id,
      geometry: {
        type: 'LineString',
        coordinates: road.path.map((p) => [p.lon, p.lat]),
      },
      properties: {
        feature_kind: 'road',
        name: road.name,
        road_class: road.road_class,
        status: road.status,
        chokepoint_reason: road.chokepoint_reason ?? null,
      },
    });
  }

  // 3. Detected Critical Objects (Points)
  for (const obj of report.damage_and_object_analyst.detected_objects) {
    features.push({
      type: 'Feature',
      id: obj.id,
      geometry: {
        type: 'Point',
        coordinates: [obj.lon, obj.lat],
      },
      properties: {
        feature_kind: 'detected_object',
        category: obj.category,
        label: obj.label,
        count: obj.count,
        confidence: obj.confidence,
        positional_error_m: obj.positional_error_m,
        change_severity: obj.change_severity,
        zone_id: obj.zone_id,
        condition: obj.condition,
      },
    });
  }

  // 4. Critical Facilities (Points)
  for (const fac of gis.facilities) {
    features.push({
      type: 'Feature',
      id: fac.id,
      geometry: {
        type: 'Point',
        coordinates: [fac.lon, fac.lat],
      },
      properties: {
        feature_kind: 'facility',
        name: fac.name,
        facility_type: fac.type,
        operational: fac.operational,
        capacity_note: fac.capacity_note,
      },
    });
  }

  // 5. Rescue Resources (Points)
  for (const res of gis.resources) {
    features.push({
      type: 'Feature',
      id: res.id,
      geometry: {
        type: 'Point',
        coordinates: [res.lon, res.lat],
      },
      properties: {
        feature_kind: 'rescue_resource',
        callsign: res.callsign,
        resource_type: res.type,
        units_available: res.units_available,
        max_speed_kmh: res.max_speed_kmh,
      },
    });
  }

  return {
    type: 'FeatureCollection',
    name: `dmsp-${report.assessment_metadata.scenario_id}`,
    metadata: {
      scenario_id: report.assessment_metadata.scenario_id,
      region: report.assessment_metadata.region,
      assessed_at_utc: report.assessment_metadata.assessed_at_utc,
      max_positional_error_m: report.assessment_metadata.max_positional_error_m,
      within_10m_accuracy_target:
        report.assessment_metadata.within_10m_accuracy_target,
    },
    features,
  };
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Exports all detected critical objects as an RFC 4180 CSV string.
 */
export function detectionsToCsv(report: DmspAssessmentReport): string {
  const headers = [
    'id',
    'category',
    'label',
    'count',
    'confidence',
    'lat',
    'lon',
    'positional_error_m',
    'pixel_u',
    'pixel_v',
    'change_severity',
    'zone_id',
    'condition',
  ];
  const rows = report.damage_and_object_analyst.detected_objects.map((o) =>
    [
      o.id,
      o.category,
      o.label,
      o.count,
      o.confidence,
      o.lat.toFixed(6),
      o.lon.toFixed(6),
      o.positional_error_m.toFixed(2),
      o.pixel_u,
      o.pixel_v,
      o.change_severity,
      o.zone_id,
      o.condition,
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}

/**
 * Exports the prioritized Commander Response Plan as an RFC 4180 CSV string.
 */
export function actionsToCsv(report: DmspAssessmentReport): string {
  const headers = [
    'priority_rank',
    'action_id',
    'domain',
    'urgency',
    'title',
    'target_lat',
    'target_lon',
    'positional_error_m',
    'resource_distance_km',
    'assigned_resources',
    'destination_facility',
    'road_access_status',
    'explainability',
  ];
  const rows = report.commander_response_plan.actions.map((a) =>
    [
      a.priority_rank,
      a.action_id,
      a.domain,
      a.urgency,
      a.title,
      a.target_coordinates.lat.toFixed(6),
      a.target_coordinates.lon.toFixed(6),
      a.citations.positional_error_m.toFixed(2),
      a.citations.resource_distance_km.toFixed(2),
      a.assigned_resource_summary,
      a.destination_facility_name,
      a.citations.road_access_status,
      a.explainability,
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}
