export type ObjectCategory = 'person' | 'vehicle' | 'building' | 'infrastructure';
export type DisasterZoneType =
  | 'flooded'
  | 'submerged'
  | 'structurally_damaged'
  | 'landslide_blocked';
export type ChangeSeverity = 'low' | 'moderate' | 'high' | 'critical';
export type RoadStatus = 'open' | 'flooded' | 'blocked';
export type FacilityType = 'hospital' | 'relief_shelter' | 'ndrf_station' | 'fire_station';
export type ResourceType = 'boat' | 'helicopter' | 'ambulance' | 'excavator';
export type RouteAccessibility = 'accessible' | 'restricted' | 'blocked';
export type ActionDomain =
  | 'life_safety'
  | 'critical_infrastructure'
  | 'access_restoration';

export interface GeoPoint {
  lat: number;
  lon: number;
}

export interface UavTelemetry {
  platform_id: string;
  capture_timestamp_utc: string;
  lat: number;
  lon: number;
  altitude_m: number;
  yaw: number; // degrees clockwise from true north (0..360)
  pitch: number; // degrees from horizontal (-90 = nadir, 0 = horizon)
  roll: number; // degrees right-wing down
  focal_length_px: number;
  image_width: number;
  image_height: number;
  gnss_cep_m: number; // GNSS horizontal circular error probable
}

export interface PixelBbox {
  x_min: number; // normalized 0..1
  y_min: number; // normalized 0..1
  x_max: number; // normalized 0..1
  y_max: number; // normalized 0..1
}

export interface DetectedObject {
  id: string;
  category: ObjectCategory;
  label: string;
  count: number;
  confidence: number; // 0..1
  condition: string;
  pixel_u: number;
  pixel_v: number;
  pixel_bbox: PixelBbox;
  lat: number;
  lon: number;
  positional_error_m: number;
  coordinate_source: 'telemetry_projected' | 'gis_verified';
  change_severity: ChangeSeverity;
  zone_id: string;
}

export interface AffectedZone {
  id: string;
  name: string;
  zone_type: DisasterZoneType;
  change_severity: ChangeSeverity;
  area_sq_km: number;
  pre_disaster_state: string;
  post_disaster_state: string;
  centroid: GeoPoint;
  polygon: GeoPoint[];
  estimated_exposed_population: number;
}

export interface GisRoad {
  id: string;
  name: string;
  road_class: 'national_highway' | 'state_highway' | 'district_road' | 'bridge';
  status: RoadStatus;
  chokepoint_reason?: string;
  path: GeoPoint[];
}

export interface GisFacility {
  id: string;
  name: string;
  type: FacilityType;
  lat: number;
  lon: number;
  capacity_note: string;
  operational: boolean;
}

export interface RescueResource {
  id: string;
  callsign: string;
  type: ResourceType;
  units_available: number;
  base_facility_id: string;
  lat: number;
  lon: number;
  max_speed_kmh: number;
  all_terrain_or_aerial: boolean;
}

export interface PopulationDensityCluster {
  id: string;
  sector_name: string;
  density_per_sq_km: number;
  estimated_residents: number;
  centroid: GeoPoint;
}

export interface GisContext {
  region_name: string;
  district: string;
  state: string;
  bounds: {
    min_lat: number;
    max_lat: number;
    min_lon: number;
    max_lon: number;
  };
  roads: GisRoad[];
  facilities: GisFacility[];
  resources: RescueResource[];
  population_clusters: PopulationDensityCluster[];
}

export interface Chokepoint {
  id: string;
  road_id: string;
  road_name: string;
  status: RoadStatus;
  lat: number;
  lon: number;
  impact_summary: string;
}

export interface RouteAssessment {
  target_zone_id: string;
  target_zone_name: string;
  accessibility: RouteAccessibility;
  primary_corridor: string;
  alternate_corridor: string;
  nearest_facility_id: string;
  nearest_facility_name: string;
  facility_distance_km: number;
  recommended_resource_ids: string[];
  nearest_resource_distance_km: number;
  estimated_eta_min: number;
  blocking_chokepoint_ids: string[];
}

export interface ExplainabilityCitation {
  object_counts_cited: string;
  coordinates_cited: string;
  road_access_status: string;
  resource_distance_km: number;
  positional_error_m: number;
}

export interface ResponseAction {
  priority_rank: number;
  action_id: string;
  domain: ActionDomain;
  urgency: ChangeSeverity;
  title: string;
  target_zone_id: string;
  target_coordinates: GeoPoint;
  assigned_resource_ids: string[];
  assigned_resource_summary: string;
  destination_facility_id: string;
  destination_facility_name: string;
  operational_directives: string[];
  explainability: string;
  citations: ExplainabilityCitation;
}

export interface DmspAssessmentReport {
  assessment_metadata: {
    scenario_id: string;
    program: string;
    assessed_at_utc: string;
    orchestration_mode: 'deterministic_baseline' | 'gemini_multi_agent';
    model_used: string;
    region: string;
    max_positional_error_m: number;
    within_10m_accuracy_target: boolean;
  };
  damage_and_object_analyst: {
    summary: string;
    overall_change_severity: ChangeSeverity;
    object_count_totals: Record<ObjectCategory, number>;
    detected_objects: DetectedObject[];
    affected_zones: AffectedZone[];
  };
  geospatial_and_access_planner: {
    summary: string;
    open_roads_count: number;
    disrupted_roads_count: number;
    chokepoints: Chokepoint[];
    route_assessments: RouteAssessment[];
  };
  commander_response_plan: {
    executive_brief: string;
    prioritization_policy: string;
    actions: ResponseAction[];
  };
}

export interface DisasterScenario {
  id: string;
  name: string;
  short_label: string;
  event_type: string;
  satellite_sensor: string;
  pre_sat_date: string;
  post_sat_date: string;
  pre_sat_image: string | null;
  post_sat_image: string | null;
  uav_image: string | null;
  sar_synthetic_mode?: boolean;
  telemetry: UavTelemetry;
  gis: GisContext;
  baseline_report: DmspAssessmentReport;
}

export interface ValidationCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}
