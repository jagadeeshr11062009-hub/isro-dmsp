import type { DetectedObject, UavTelemetry } from '../types/dmsp';

const DEG_TO_RAD = Math.PI / 180;
const EARTH_RADIUS_M = 6_378_137;

export interface GroundProjectionResult {
  lat: number;
  lon: number;
  east_offset_m: number;
  north_offset_m: number;
  slant_range_m: number;
  gsd_m: number;
  positional_error_m: number;
  valid_ground_hit: boolean;
}

export interface FootprintMetrics {
  width_m: number;
  height_m: number;
  center_gsd_m: number;
  nominal_error_m: number;
  within_10m_target: boolean;
}

/**
 * Projects a pixel coordinate (u, v) from a calibrated pinhole UAV camera
 * onto a local flat-earth ground plane at z = -altitude_m below the UAV.
 *
 * Conventions:
 * - u in [0, image_width] left->right, v in [0, image_height] top->bottom
 * - yaw: degrees clockwise from True North (0 = North, 90 = East)
 * - pitch: degrees from horizontal (-90 = straight down nadir, -45 = oblique down)
 * - roll: degrees clockwise around forward optical axis
 *
 * Returns refined WGS-84 ground coordinates and RSS positional error (meters).
 */
export function projectPixelToGround(
  u: number,
  v: number,
  telemetry: UavTelemetry
): GroundProjectionResult {
  const cx = telemetry.image_width / 2;
  const cy = telemetry.image_height / 2;
  const f = Math.max(100, telemetry.focal_length_px);
  const alt = Math.max(10, telemetry.altitude_m);

  // Normalized camera coordinates: x_c right, y_c down, z_c forward along optical axis
  const xc = (u - cx) / f;
  const yc = (v - cy) / f;
  const zc = 1.0;

  // Apply roll around optical axis (z_c)
  const rollRad = telemetry.roll * DEG_TO_RAD;
  const xr = xc * Math.cos(rollRad) - yc * Math.sin(rollRad);
  const yr = xc * Math.sin(rollRad) + yc * Math.cos(rollRad);
  const zr = zc;

  // Camera pitch: -90 deg = nadir (optical axis points straight down in ENU: (0, 0, -1))
  // 0 deg = horizon (optical axis points North in ENU: (0, 1, 0))
  // For pitch = p (negative looking down):
  //   forward_enu (before yaw) = (0, cos(p), sin(p))
  //   right_enu   (before yaw) = (1, 0, 0)
  //   down_cam_enu (before yaw, perpendicular to forward in vertical plane)
  //     = (0, sin(p), -cos(p))  [when p = -90, down_cam = (0, -1, 0) = South; when p = 0, down_cam = (0, 0, -1) = Down]
  const pitchRad = telemetry.pitch * DEG_TO_RAD;
  const cosP = Math.cos(pitchRad);
  const sinP = Math.sin(pitchRad);

  const e0 = xr;
  const n0 = zr * cosP + yr * sinP;
  const u0 = zr * sinP - yr * cosP;

  // Rotate (e0, n0) clockwise by yaw around Up axis
  const yawRad = telemetry.yaw * DEG_TO_RAD;
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);

  const rayEast = e0 * cosY + n0 * sinY;
  const rayNorth = -e0 * sinY + n0 * cosY;
  const rayUp = u0;

  // Intersect ray with ground plane at delta_up = -altitude_m
  const validGroundHit = rayUp < -0.08;
  const effectiveUp = validGroundHit ? rayUp : -0.08;
  const scale = -alt / effectiveUp;

  const eastOffsetM = rayEast * scale;
  const northOffsetM = rayNorth * scale;
  const slantRangeM = Math.sqrt(
    eastOffsetM * eastOffsetM + northOffsetM * northOffsetM + alt * alt
  );

  // Convert local ENU meter offsets to WGS-84 lat/lon deltas
  const latRad = telemetry.lat * DEG_TO_RAD;
  const dLat = (northOffsetM / EARTH_RADIUS_M) * (180 / Math.PI);
  const dLon =
    (eastOffsetM / (EARTH_RADIUS_M * Math.max(0.15, Math.cos(latRad)))) *
    (180 / Math.PI);

  const groundLat = Number((telemetry.lat + dLat).toFixed(6));
  const groundLon = Number((telemetry.lon + dLon).toFixed(6));

  // Ground Sampling Distance (meters per pixel at slant range)
  const gsdM = Number((slantRangeM / f).toFixed(3));

  // Rigorous RSS Positional Error budget (meters):
  // 1) GNSS horizontal CEP (e.g. 1.2 - 2.5m for RTK/DGPS UAV)
  // 2) IMU attitude error (~0.45 deg combined yaw/pitch/roll uncertainty) amplified by slant range
  // 3) Barometric/DEM elevation uncertainty (~1.2m) amplified by obliqueness (tan(off-nadir))
  // 4) Sub-pixel detection uncertainty (~2.0 px * GSD)
  const imuSigmaRad = 0.45 * DEG_TO_RAD;
  const imuErrorM = slantRangeM * imuSigmaRad;
  const horizontalDistM = Math.hypot(eastOffsetM, northOffsetM);
  const offNadirTan = Math.min(2.5, horizontalDistM / alt);
  const demErrorM = 1.2 * offNadirTan;
  const pixelErrorM = 2.0 * gsdM;
  const gnssErrorM = Math.max(0.5, telemetry.gnss_cep_m);

  const rssErrorM = Math.sqrt(
    gnssErrorM * gnssErrorM +
      imuErrorM * imuErrorM +
      demErrorM * demErrorM +
      pixelErrorM * pixelErrorM
  );

  return {
    lat: groundLat,
    lon: groundLon,
    east_offset_m: Number(eastOffsetM.toFixed(2)),
    north_offset_m: Number(northOffsetM.toFixed(2)),
    slant_range_m: Number(slantRangeM.toFixed(2)),
    gsd_m: gsdM,
    positional_error_m: Number(rssErrorM.toFixed(2)),
    valid_ground_hit: validGroundHit,
  };
}

/**
 * Computes approximate ground footprint dimensions and center accuracy metrics
 * for the current UAV telemetry configuration.
 */
export function computeGroundFootprint(telemetry: UavTelemetry): FootprintMetrics {
  const center = projectPixelToGround(
    telemetry.image_width / 2,
    telemetry.image_height / 2,
    telemetry
  );
  const left = projectPixelToGround(0, telemetry.image_height / 2, telemetry);
  const right = projectPixelToGround(
    telemetry.image_width,
    telemetry.image_height / 2,
    telemetry
  );
  const top = projectPixelToGround(telemetry.image_width / 2, 0, telemetry);
  const bottom = projectPixelToGround(
    telemetry.image_width / 2,
    telemetry.image_height,
    telemetry
  );

  const widthM = Math.hypot(
    right.east_offset_m - left.east_offset_m,
    right.north_offset_m - left.north_offset_m
  );
  const heightM = Math.hypot(
    top.east_offset_m - bottom.east_offset_m,
    top.north_offset_m - bottom.north_offset_m
  );

  return {
    width_m: Number(widthM.toFixed(1)),
    height_m: Number(heightM.toFixed(1)),
    center_gsd_m: center.gsd_m,
    nominal_error_m: center.positional_error_m,
    within_10m_target: center.positional_error_m <= 10.0,
  };
}

/**
 * Reprojects a list of detected UAV objects whenever the operator edits
 * GNSS/camera telemetry parameters.
 */
export function reprojectDetections(
  detections: DetectedObject[],
  telemetry: UavTelemetry
): DetectedObject[] {
  return detections.map((det) => {
    const projected = projectPixelToGround(det.pixel_u, det.pixel_v, telemetry);
    return {
      ...det,
      lat: projected.lat,
      lon: projected.lon,
      positional_error_m: projected.positional_error_m,
      coordinate_source: 'telemetry_projected',
    };
  });
}
