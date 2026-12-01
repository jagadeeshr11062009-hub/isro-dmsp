import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeGroundFootprint,
  projectPixelToGround,
  reprojectDetections,
} from './photogrammetry';
import {
  extractChokepoints,
  haversineDistanceKm,
  recalculateAssessment,
  validateAssessmentReport,
} from './geospatial';
import { actionsToCsv, detectionsToCsv, reportToGeoJson } from './export';
import { DISASTER_SCENARIOS } from '../data/scenarios';

test('nadir center pixel projects directly beneath UAV with low positional error', () => {
  const telemetry = {
    platform_id: 'TEST-UAV',
    capture_timestamp_utc: '2026-07-30T00:00:00Z',
    lat: 11.4912,
    lon: 76.1328,
    altitude_m: 100,
    yaw: 0,
    pitch: -90,
    roll: 0,
    focal_length_px: 1600,
    image_width: 1920,
    image_height: 1080,
    gnss_cep_m: 1.4,
  };

  const result = projectPixelToGround(960, 540, telemetry);
  assert.equal(result.valid_ground_hit, true);
  assert.ok(Math.abs(result.east_offset_m) < 0.01);
  assert.ok(Math.abs(result.north_offset_m) < 0.01);
  assert.equal(result.lat, 11.4912);
  assert.equal(result.lon, 76.1328);
  assert.ok(result.positional_error_m <= 10.0, `Expected <= 10m, got ${result.positional_error_m}`);
});

test('oblique pitch facing north shifts center projection north of UAV', () => {
  const telemetry = {
    platform_id: 'TEST-UAV',
    capture_timestamp_utc: '2026-07-30T00:00:00Z',
    lat: 11.4912,
    lon: 76.1328,
    altitude_m: 100,
    yaw: 0,
    pitch: -45,
    roll: 0,
    focal_length_px: 1600,
    image_width: 1920,
    image_height: 1080,
    gnss_cep_m: 1.4,
  };

  const result = projectPixelToGround(960, 540, telemetry);
  assert.equal(result.valid_ground_hit, true);
  assert.ok(result.north_offset_m > 95 && result.north_offset_m < 105);
  assert.ok(result.lat > telemetry.lat);
  assert.ok(result.positional_error_m <= 10.0);
});

test('ground footprint scales proportionally with UAV altitude', () => {
  const scenario = DISASTER_SCENARIOS[0];
  const lowFootprint = computeGroundFootprint({ ...scenario.telemetry, altitude_m: 80 });
  const highFootprint = computeGroundFootprint({ ...scenario.telemetry, altitude_m: 160 });

  assert.ok(highFootprint.width_m > lowFootprint.width_m * 1.9);
  assert.ok(highFootprint.nominal_error_m > lowFootprint.nominal_error_m);
});

test('haversine distance matches expected km scale in Wayanad', () => {
  const d = haversineDistanceKm(
    { lat: 11.4912, lon: 76.1328 },
    { lat: 11.5088, lon: 76.1201 }
  );
  // Roughly 2.4 km NW
  assert.ok(d > 2.1 && d < 2.7, `Expected ~2.4km, got ${d}km`);
});

test('toggling road status dynamically updates chokepoints and open/disrupted counts', () => {
  const scenario = DISASTER_SCENARIOS[0];
  const initialChokepoints = extractChokepoints(scenario.gis);

  const modifiedGis = {
    ...scenario.gis,
    roads: scenario.gis.roads.map((r) =>
      r.id === 'rd-meppadi-main' ? { ...r, status: 'blocked' as const } : r
    ),
  };

  const recalculated = recalculateAssessment(
    scenario.baseline_report,
    scenario.telemetry,
    modifiedGis
  );

  assert.equal(
    recalculated.geospatial_and_access_planner.chokepoints.length,
    initialChokepoints.length + 1
  );
  assert.equal(recalculated.geospatial_and_access_planner.open_roads_count, 1);
  assert.equal(recalculated.geospatial_and_access_planner.disrupted_roads_count, 3);
});

test('all built-in DMSP scenarios pass strict positional accuracy and audit validation', () => {
  for (const scenario of DISASTER_SCENARIOS) {
    const checks = validateAssessmentReport(scenario.baseline_report, scenario.gis);
    assert.equal(checks.length, 4);
    for (const check of checks) {
      assert.equal(
        check.passed,
        true,
        `Scenario ${scenario.id} failed check "${check.label}": ${check.detail}`
      );
    }
  }
});

test('reprojecting detections updates coordinates when UAV lat/lon shifts', () => {
  const scenario = DISASTER_SCENARIOS[0];
  const shiftedTelemetry = {
    ...scenario.telemetry,
    lat: scenario.telemetry.lat + 0.005,
  };
  const updated = reprojectDetections(
    scenario.baseline_report.damage_and_object_analyst.detected_objects,
    shiftedTelemetry
  );

  assert.ok(
    updated[0].lat >
      scenario.baseline_report.damage_and_object_analyst.detected_objects[0].lat + 0.004
  );
});

test('reportToGeoJson produces valid RFC 7946 FeatureCollection with closed polygons', () => {
  const scenario = DISASTER_SCENARIOS[0];
  const geojson = reportToGeoJson(scenario.baseline_report, scenario.gis);
  assert.equal(geojson.type, 'FeatureCollection');
  assert.ok(geojson.features.length >= 15);
  const polyFeature = geojson.features.find((f) => f.geometry.type === 'Polygon');
  assert.ok(polyFeature && polyFeature.geometry.type === 'Polygon');
  const ring = polyFeature.geometry.coordinates[0];
  assert.deepEqual(ring[0], ring[ring.length - 1]);
});

test('detectionsToCsv and actionsToCsv format header and all rows cleanly', () => {
  const scenario = DISASTER_SCENARIOS[0];
  const detCsv = detectionsToCsv(scenario.baseline_report);
  const detLines = detCsv.split('\n');
  assert.equal(detLines[0].startsWith('id,category,label,count,confidence'), true);
  assert.equal(
    detLines.length,
    scenario.baseline_report.damage_and_object_analyst.detected_objects.length + 1
  );

  const actCsv = actionsToCsv(scenario.baseline_report);
  const actLines = actCsv.split('\n');
  assert.equal(actLines[0].startsWith('priority_rank,action_id,domain,urgency'), true);
  assert.equal(
    actLines.length,
    scenario.baseline_report.commander_response_plan.actions.length + 1
  );
});
