import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Crosshair, Layers, Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import type {
  AffectedZone,
  Chokepoint,
  DetectedObject,
  DmspAssessmentReport,
  GeoPoint,
  GisContext,
  GisFacility,
  RescueResource,
  ResponseAction,
  UavTelemetry,
} from '../types/dmsp';

export type MapSelection =
  | { kind: 'object'; item: DetectedObject }
  | { kind: 'zone'; item: AffectedZone }
  | { kind: 'chokepoint'; item: Chokepoint }
  | { kind: 'facility'; item: GisFacility }
  | { kind: 'resource'; item: RescueResource }
  | { kind: 'action'; item: ResponseAction }
  | null;

interface TacticalMapViewProps {
  report: DmspAssessmentReport;
  gis: GisContext;
  telemetry: UavTelemetry;
  postSatImage: string | null;
  selection: MapSelection;
  onSelect: (sel: MapSelection) => void;
  onOpenResponsePlan: () => void;
}

const DARK_OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ESRI_DARK_GRAY_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}';

function zoneStyle(type: AffectedZone['zone_type']): {
  color: string;
  fillColor: string;
  dashArray?: string;
} {
  switch (type) {
    case 'landslide_blocked':
      return { color: '#F59E0B', fillColor: '#F59E0B' };
    case 'structurally_damaged':
      return { color: '#EF4444', fillColor: '#EF4444' };
    case 'submerged':
      return { color: '#38BDF8', fillColor: '#38BDF8' };
    case 'flooded':
    default:
      return { color: '#38BDF8', fillColor: '#0284C7', dashArray: '6 5' };
  }
}

function categoryColor(cat: DetectedObject['category']): string {
  switch (cat) {
    case 'person':
      return '#EF4444';
    case 'vehicle':
      return '#F59E0B';
    case 'building':
      return '#A78BFA';
    case 'infrastructure':
      return '#38BDF8';
  }
}

function severityPill(sev: string): { label: string; className: string } {
  if (sev === 'critical') {
    return {
      label: 'Critical',
      className: 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/40',
    };
  }
  if (sev === 'high') {
    return {
      label: 'High',
      className: 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/40',
    };
  }
  if (sev === 'moderate') {
    return {
      label: 'Moderate',
      className: 'bg-[#38BDF8]/15 text-[#38BDF8] border-[#38BDF8]/40',
    };
  }
  return {
    label: 'Low',
    className: 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/40',
  };
}

export function TacticalMapView({
  report,
  gis,
  telemetry,
  postSatImage,
  selection,
  onSelect,
  onOpenResponsePlan,
}: TacticalMapViewProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const overlayLayerRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const [zoomLevel, setZoomLevel] = useState(14);
  const [swathFocused, setSwathFocused] = useState(false);
  const [cursorGeo, setCursorGeo] = useState<GeoPoint | null>(null);
  const [layers, setLayers] = useState({
    satellite: false,
    zones: true,
    roads: true,
    objects: true,
    assets: true,
    vectors: true,
  });

  // Initialize Leaflet map once with CartoDB Dark Matter tiles
  useEffect(() => {
    const el = mapContainerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [telemetry.lat, telemetry.lon],
      zoom: 14,
      zoomControl: false,
      attributionControl: true,
      preferCanvas: false,
    });

    // Dark-mode basemap: dark-styled OpenStreetMap tiles with automatic fallback to Esri Dark Gray Canvas
    let switchedFallback = false;
    const primaryTiles = L.tileLayer(DARK_OSM_TILE_URL, {
      maxZoom: 20,
      maxNativeZoom: 19,
      className: 'dmsp-dark-tiles',
      attribution: '&copy; OpenStreetMap contributors · Dark Command Map',
    }).addTo(map);

    primaryTiles.on('tileerror', () => {
      if (switchedFallback) return;
      switchedFallback = true;
      map.removeLayer(primaryTiles);
      L.tileLayer(ESRI_DARK_GRAY_URL, {
        maxZoom: 20,
        maxNativeZoom: 16,
        attribution: '&copy; Esri Dark Gray Canvas',
      }).addTo(map);
    });

    const group = L.layerGroup().addTo(map);
    overlayLayerRef.current = group;
    mapRef.current = map;

    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      setCursorGeo({
        lat: Number(e.latlng.lat.toFixed(5)),
        lon: Number(e.latlng.lng.toFixed(5)),
      });
    });

    map.on('mouseout', () => {
      setCursorGeo(null);
    });

    map.on('zoomend', () => {
      setZoomLevel(map.getZoom());
    });

    return () => {
      map.remove();
      mapRef.current = null;
      overlayLayerRef.current = null;
    };
  }, []);

  // Re-fit bounds cleanly when active GIS region changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const bounds = L.latLngBounds(
      [gis.bounds.min_lat, gis.bounds.min_lon],
      [gis.bounds.max_lat, gis.bounds.max_lon]
    );
    map.fitBounds(bounds, { padding: [24, 24], animate: false });
    setSwathFocused(false);
    setZoomLevel(map.getZoom());
  }, [
    gis.bounds.min_lat,
    gis.bounds.max_lat,
    gis.bounds.min_lon,
    gis.bounds.max_lon,
  ]);

  // Synchronize GIS & AI vector layers onto Leaflet map
  useEffect(() => {
    const group = overlayLayerRef.current;
    const map = mapRef.current;
    if (!group || !map) return;

    group.clearLayers();

    // Optional Post-Disaster Satellite Overlay inside GIS bounds
    if (layers.satellite && postSatImage) {
      L.imageOverlay(
        postSatImage,
        [
          [gis.bounds.min_lat, gis.bounds.min_lon],
          [gis.bounds.max_lat, gis.bounds.max_lon],
        ],
        { opacity: 0.42 }
      ).addTo(group);
    }

    // Layer 1: Affected Disaster Zones
    if (layers.zones) {
      for (const zone of report.damage_and_object_analyst.affected_zones) {
        const style = zoneStyle(zone.zone_type);
        const isSel = selection?.kind === 'zone' && selection.item.id === zone.id;
        const poly = L.polygon(
          zone.polygon.map((p) => [p.lat, p.lon] as [number, number]),
          {
            color: style.color,
            fillColor: style.fillColor,
            fillOpacity: isSel ? 0.34 : 0.2,
            weight: isSel ? 3 : 1.75,
            dashArray: style.dashArray,
          }
        );
        poly.bindTooltip(
          `${zone.name} (${zone.change_severity.toUpperCase()})`,
          { className: 'dmsp-tooltip', sticky: true }
        );
        poly.on('click', () => onSelectRef.current({ kind: 'zone', item: zone }));
        poly.addTo(group);
      }
    }

    // Layer 2: GIS Road Network & Chokepoints
    if (layers.roads) {
      for (const road of gis.roads) {
        const stroke =
          road.status === 'open'
            ? '#10B981'
            : road.status === 'flooded'
              ? '#F59E0B'
              : '#EF4444';
        L.polyline(
          road.path.map((p) => [p.lat, p.lon] as [number, number]),
          {
            color: '#090D16',
            weight: 6.5,
            opacity: 0.8,
          }
        ).addTo(group);

        const roadLine = L.polyline(
          road.path.map((p) => [p.lat, p.lon] as [number, number]),
          {
            color: stroke,
            weight: 3.5,
            dashArray: road.status === 'flooded' ? '8 6' : undefined,
          }
        );
        roadLine.bindTooltip(
          `${road.name} · ${road.status.toUpperCase()}`,
          { className: 'dmsp-tooltip', sticky: true }
        );
        roadLine.addTo(group);
      }

      for (const cp of report.geospatial_and_access_planner.chokepoints) {
        const isSel =
          selection?.kind === 'chokepoint' && selection.item.id === cp.id;
        const bg = cp.status === 'blocked' ? '#EF4444' : '#F59E0B';
        const icon = L.divIcon({
          className: '',
          iconSize: [24, 24],
          iconAnchor: [12, 12],
          html: `<div style="width:24px;height:24px;border-radius:4px;background:${bg};color:#090D16;border:2px solid ${
            isSel ? '#38BDF8' : '#090D16'
          };display:flex;align-items:center;justify-content:center;font-family:'IBM Plex Mono',monospace;font-weight:700;font-size:12px;box-shadow:0 2px 8px rgba(0,0,0,0.6);">!</div>`,
        });
        const marker = L.marker([cp.lat, cp.lon], { icon });
        marker.bindTooltip(`Chokepoint: ${cp.road_name}`, {
          className: 'dmsp-tooltip',
          direction: 'top',
        });
        marker.on('click', () =>
          onSelectRef.current({ kind: 'chokepoint', item: cp })
        );
        marker.addTo(group);
      }
    }

    // Layer 3: Commander Dispatch Vectors
    if (layers.vectors) {
      for (const act of report.commander_response_plan.actions.slice(0, 2)) {
        const leadRes = gis.resources.find((r) =>
          act.assigned_resource_ids.includes(r.id)
        );
        if (!leadRes) continue;
        L.polyline(
          [
            [leadRes.lat, leadRes.lon],
            [act.target_coordinates.lat, act.target_coordinates.lon],
          ],
          {
            color: '#38BDF8',
            weight: 2,
            dashArray: '6 5',
            opacity: 0.9,
          }
        )
          .bindTooltip(`Priority ${act.priority_rank} Dispatch: ${leadRes.callsign}`, {
            className: 'dmsp-tooltip',
          })
          .on('click', () => onSelectRef.current({ kind: 'action', item: act }))
          .addTo(group);
      }
    }

    // Layer 4: Critical Facilities & Rescue Assets
    if (layers.assets) {
      for (const fac of gis.facilities) {
        const isSel =
          selection?.kind === 'facility' && selection.item.id === fac.id;
        const code =
          fac.type === 'hospital'
            ? 'H'
            : fac.type === 'ndrf_station'
              ? 'N'
              : fac.type === 'relief_shelter'
                ? 'S'
                : 'F';
        const icon = L.divIcon({
          className: '',
          iconSize: [24, 24],
          iconAnchor: [12, 12],
          html: `<div style="width:24px;height:24px;border-radius:4px;background:#111827;color:#F3F4F6;border:2px solid ${
            isSel ? '#38BDF8' : '#10B981'
          };display:flex;align-items:center;justify-content:center;font-family:'IBM Plex Mono',monospace;font-weight:700;font-size:11px;box-shadow:0 2px 8px rgba(0,0,0,0.65);">${code}</div>`,
        });
        L.marker([fac.lat, fac.lon], { icon })
          .bindTooltip(fac.name, { className: 'dmsp-tooltip', direction: 'top' })
          .on('click', () =>
            onSelectRef.current({ kind: 'facility', item: fac })
          )
          .addTo(group);
      }

      for (const res of gis.resources) {
        const isSel =
          selection?.kind === 'resource' && selection.item.id === res.id;
        const badge =
          res.type === 'helicopter'
            ? 'HL'
            : res.type === 'boat'
              ? 'BT'
              : res.type === 'ambulance'
                ? 'AM'
                : 'EX';
        const icon = L.divIcon({
          className: '',
          iconSize: [24, 24],
          iconAnchor: [-2, 22],
          html: `<div style="width:24px;height:24px;border-radius:9999px;background:#38BDF8;color:#090D16;border:2px solid ${
            isSel ? '#F3F4F6' : '#090D16'
          };display:flex;align-items:center;justify-content:center;font-family:'IBM Plex Mono',monospace;font-weight:700;font-size:9px;box-shadow:0 2px 8px rgba(0,0,0,0.65);">${badge}</div>`,
        });
        L.marker([res.lat, res.lon], { icon })
          .bindTooltip(`${res.callsign} (${res.units_available} ready)`, {
            className: 'dmsp-tooltip',
            direction: 'top',
          })
          .on('click', () =>
            onSelectRef.current({ kind: 'resource', item: res })
          )
          .addTo(group);
      }
    }

    // Layer 5: UAV Sensor Platform Position
    const uavIcon = L.divIcon({
      className: '',
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      html: `<div style="width:28px;height:28px;border-radius:9999px;border:1.5px dashed #38BDF8;display:flex;align-items:center;justify-content:center;background:rgba(56,189,248,0.12);"><div style="width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-bottom:11px solid #38BDF8;transform:rotate(${telemetry.yaw}deg);"></div></div>`,
    });
    L.marker([telemetry.lat, telemetry.lon], { icon: uavIcon })
      .bindTooltip(
        `${telemetry.platform_id} · Alt ${telemetry.altitude_m}m AGL`,
        { className: 'dmsp-tooltip', direction: 'top' }
      )
      .addTo(group);

    // Layer 6: Detected Objects + Real Meter Positional Accuracy Rings
    if (layers.objects) {
      const objs = report.damage_and_object_analyst.detected_objects;
      objs.forEach((obj, idx) => {
        const color = categoryColor(obj.category);
        const isSel =
          selection?.kind === 'object' && selection.item.id === obj.id;

        // Real WGS-84 metric error circle (radius in meters)
        L.circle([obj.lat, obj.lon], {
          radius: Math.max(4, obj.positional_error_m * 4),
          color,
          fillColor: color,
          fillOpacity: 0.16,
          weight: isSel ? 2.5 : 1.2,
        }).addTo(group);

        // Gentle radial pixel offset at regional zoom so tightly clustered UAV detections remain clickable
        const angle = (idx / Math.max(1, objs.length)) * Math.PI * 2 - Math.PI / 2;
        const offsetPx = zoomLevel < 16 ? 24 : 0;
        const anchorX = 11 - Math.round(Math.cos(angle) * offsetPx);
        const anchorY = 11 - Math.round(Math.sin(angle) * offsetPx);

        const pinIcon = L.divIcon({
          className: '',
          iconSize: [22, 22],
          iconAnchor: [anchorX, anchorY],
          html: `<div style="width:22px;height:22px;border-radius:9999px;background:${color};color:#090D16;border:2px solid ${
            isSel ? '#38BDF8' : '#F3F4F6'
          };display:flex;align-items:center;justify-content:center;font-family:'IBM Plex Mono',monospace;font-weight:700;font-size:10px;box-shadow:0 2px 8px rgba(0,0,0,0.7);">${obj.count}</div>`,
        });

        L.marker([obj.lat, obj.lon], { icon: pinIcon })
          .bindTooltip(
            `${obj.label} (×${obj.count} · ±${obj.positional_error_m.toFixed(1)}m)`,
            { className: 'dmsp-tooltip', direction: 'top' }
          )
          .on('click', () => onSelectRef.current({ kind: 'object', item: obj }))
          .addTo(group);
      });
    }
  }, [
    gis,
    layers,
    postSatImage,
    report,
    selection,
    telemetry.altitude_m,
    telemetry.lat,
    telemetry.lon,
    telemetry.platform_id,
    telemetry.yaw,
    zoomLevel,
  ]);

  const toggleLayer = (key: keyof typeof layers) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleToggleSwathFocus = () => {
    const map = mapRef.current;
    if (!map) return;
    if (swathFocused) {
      const bounds = L.latLngBounds(
        [gis.bounds.min_lat, gis.bounds.min_lon],
        [gis.bounds.max_lat, gis.bounds.max_lon]
      );
      map.fitBounds(bounds, { padding: [24, 24] });
      setSwathFocused(false);
    } else {
      map.setView([telemetry.lat, telemetry.lon], 17);
      setSwathFocused(true);
    }
  };

  const handleResetView = () => {
    const map = mapRef.current;
    if (!map) return;
    const bounds = L.latLngBounds(
      [gis.bounds.min_lat, gis.bounds.min_lon],
      [gis.bounds.max_lat, gis.bounds.max_lon]
    );
    map.fitBounds(bounds, { padding: [24, 24] });
    setSwathFocused(false);
  };

  const topAction = report.commander_response_plan.actions[0];
  const totals = report.damage_and_object_analyst.object_count_totals;
  const sevPill = severityPill(
    report.damage_and_object_analyst.overall_change_severity
  );

  return (
    <div className="flex flex-col gap-5 min-w-0">
      {/* Operational Header Strip */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-lg sm:text-2xl font-bold text-[#F3F4F6] tracking-tight text-balance">
              {gis.region_name}
            </h1>
            <span
              className={`px-2.5 py-0.5 text-[11px] font-mono font-semibold rounded-full border whitespace-nowrap ${sevPill.className}`}
            >
              {sevPill.label}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#9CA3AF]">
            <span>
              {gis.district}, {gis.state}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-[#38BDF8]">
              {telemetry.lat.toFixed(4)}°N, {telemetry.lon.toFixed(4)}°E
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {report.assessment_metadata.orchestration_mode ===
              'gemini_multi_agent'
                ? `Live AI (${report.assessment_metadata.model_used})`
                : 'Photogrammetry & GIS Baseline'}
            </span>
          </div>
        </div>

        {/* Layer & Zoom Controls */}
        <div className="flex flex-wrap items-center gap-2 max-w-full">
          <div
            role="group"
            aria-label="Map layer visibility"
            className="flex items-center gap-1 p-1 bg-[#111827] border border-[#1F2937] rounded-md overflow-x-auto max-w-full"
          >
            {(
              [
                { key: 'satellite', label: 'Sat' },
                { key: 'zones', label: 'Zones' },
                { key: 'roads', label: 'Roads' },
                { key: 'objects', label: 'Objects' },
                { key: 'assets', label: 'Assets' },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => toggleLayer(item.key)}
                aria-pressed={layers[item.key]}
                className={`min-h-[34px] px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  layers[item.key]
                    ? 'bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/40'
                    : 'text-[#9CA3AF] hover:text-[#F3F4F6] border border-transparent'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleToggleSwathFocus}
            className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              swathFocused
                ? 'bg-[#38BDF8] text-[#090D16] border-[#38BDF8] font-semibold'
                : 'bg-[#111827] text-[#F3F4F6] border-[#1F2937] hover:border-[#38BDF8]'
            }`}
          >
            {swathFocused ? 'Region View' : 'Focus UAV Swath'}
          </button>

          <div className="flex items-center border border-[#1F2937] rounded-md bg-[#111827] overflow-hidden">
            <button
              type="button"
              onClick={() => mapRef.current?.zoomOut()}
              aria-label="Zoom out map"
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center text-[#9CA3AF] hover:bg-[#1F2937]/60 hover:text-[#F3F4F6] cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleResetView}
              aria-label="Reset map zoom"
              className="min-h-[38px] px-2.5 text-xs font-mono tabular-nums text-[#F3F4F6] border-x border-[#1F2937] hover:bg-[#1F2937]/60 cursor-pointer"
            >
              Z{zoomLevel}
            </button>
            <button
              type="button"
              onClick={() => mapRef.current?.zoomIn()}
              aria-label="Zoom in map"
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center text-[#9CA3AF] hover:bg-[#1F2937]/60 hover:text-[#F3F4F6] cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Split: Dark Matter Leaflet Map Viewport + Entity Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-8 bg-[#111827] border border-[#1F2937] rounded-lg overflow-hidden flex flex-col min-w-0">
          <div className="relative h-[360px] sm:h-[440px] xl:h-[470px] w-full bg-[#090D16] overflow-hidden">
            <div
              ref={mapContainerRef}
              data-testid="tactical-map-canvas"
              className="w-full h-full z-0"
              aria-label={`Dark command tactical disaster map for ${gis.region_name}`}
            />

            {/* Live Cursor Coordinate Probe HUD */}
            <div className="pointer-events-none absolute top-3 right-3 z-[400] bg-[#111827]/95 border border-[#1F2937] rounded px-2.5 py-1.5 text-[11px] font-mono tabular-nums text-[#F3F4F6] flex items-center gap-2 max-w-[92%]">
              <Crosshair className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
              {cursorGeo ? (
                <span className="truncate">
                  {cursorGeo.lat.toFixed(5)}°N, {cursorGeo.lon.toFixed(5)}°E
                </span>
              ) : (
                <span className="truncate">
                  UAV {telemetry.lat.toFixed(5)}°N, {telemetry.lon.toFixed(5)}°E ·{' '}
                  {telemetry.altitude_m}m
                </span>
              )}
            </div>
          </div>

          {/* Crisp Cartographic Legend */}
          <div className="px-4 py-2.5 bg-[#090D16] border-t border-[#1F2937] flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs text-[#9CA3AF]">
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#EF4444] inline-block" />
                Person ({totals.person})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B] inline-block" />
                Vehicle ({totals.vehicle})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#A78BFA] inline-block" />
                Building ({totals.building})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#38BDF8] inline-block" />
                Infra ({totals.infrastructure})
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 font-mono text-[11px]">
              <span className="text-[#10B981]">— Open</span>
              <span className="text-[#F59E0B]">-- Flooded</span>
              <span className="text-[#EF4444]">— Blocked</span>
              <span className="text-[#38BDF8]">→ Dispatch</span>
            </div>
          </div>
        </div>

        {/* Right Side: Dark Command Entity Inspector */}
        <div className="xl:col-span-4 bg-[#111827] border border-[#1F2937] rounded-lg p-5 flex flex-col justify-between gap-4 min-w-0">
          {selection ? (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#38BDF8]">
                    {selection.kind === 'object'
                      ? 'Agent 1 · Detected Object'
                      : selection.kind === 'zone'
                        ? 'Agent 1 · Affected Zone'
                        : selection.kind === 'chokepoint'
                          ? 'Agent 2 · Route Chokepoint'
                          : selection.kind === 'facility'
                            ? 'GIS · Critical Facility'
                            : selection.kind === 'resource'
                              ? 'GIS · Rescue Asset'
                              : 'Agent 3 · Priority Action'}
                  </div>
                  <h2 className="mt-1 font-display text-base font-bold text-[#F3F4F6]">
                    {selection.kind === 'object' && selection.item.label}
                    {selection.kind === 'zone' && selection.item.name}
                    {selection.kind === 'chokepoint' && selection.item.road_name}
                    {selection.kind === 'facility' && selection.item.name}
                    {selection.kind === 'resource' && selection.item.callsign}
                    {selection.kind === 'action' &&
                      `Priority ${selection.item.priority_rank}: ${selection.item.title}`}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onSelect(null)}
                  className="min-h-[36px] text-xs font-medium text-[#9CA3AF] hover:text-[#F3F4F6] px-2.5 py-1 rounded hover:bg-[#1F2937] cursor-pointer shrink-0"
                >
                  Clear
                </button>
              </div>

              {selection.kind === 'object' && (
                <div className="space-y-3 text-xs">
                  <p className="text-[#9CA3AF] leading-relaxed">
                    {selection.item.condition}
                  </p>
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5 pt-3 border-t border-[#1F2937] font-mono tabular-nums">
                    <div>
                      <dt className="text-[#9CA3AF] font-sans">Category / Count</dt>
                      <dd className="text-[#F3F4F6] font-medium capitalize">
                        {selection.item.category} ({selection.item.count})
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#9CA3AF] font-sans">Positional Error</dt>
                      <dd
                        className={`font-semibold ${
                          selection.item.positional_error_m <= 10
                            ? 'text-[#10B981]'
                            : 'text-[#EF4444]'
                        }`}
                      >
                        ±{selection.item.positional_error_m.toFixed(2)} m
                      </dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-[#9CA3AF] font-sans">Refined WGS-84 Ground Coordinate</dt>
                      <dd className="text-[#38BDF8] font-medium">
                        {selection.item.lat.toFixed(6)}°N, {selection.item.lon.toFixed(6)}°E
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#9CA3AF] font-sans">UAV Pixel (u, v)</dt>
                      <dd className="text-[#F3F4F6]">
                        ({selection.item.pixel_u}, {selection.item.pixel_v}) px
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#9CA3AF] font-sans">Confidence</dt>
                      <dd className="text-[#F3F4F6]">
                        {(selection.item.confidence * 100).toFixed(0)}%
                      </dd>
                    </div>
                  </dl>
                </div>
              )}

              {selection.kind === 'zone' && (
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-3 py-2 border-y border-[#1F2937] font-mono tabular-nums">
                    <div>
                      <div className="text-[#9CA3AF] font-sans">Zone Area</div>
                      <div className="text-[#F3F4F6] font-medium">
                        {selection.item.area_sq_km.toFixed(2)} km²
                      </div>
                    </div>
                    <div>
                      <div className="text-[#9CA3AF] font-sans">Exposed Pop.</div>
                      <div className="text-[#F3F4F6] font-medium">
                        {selection.item.estimated_exposed_population.toLocaleString()}
                      </div>
                    </div>
                  </div>
                  <div>
                    <div className="font-semibold text-[#F3F4F6]">Pre-Disaster State</div>
                    <p className="mt-0.5 text-[#9CA3AF] leading-relaxed">
                      {selection.item.pre_disaster_state}
                    </p>
                  </div>
                  <div>
                    <div className="font-semibold text-[#F3F4F6]">Post-Disaster Change</div>
                    <p className="mt-0.5 text-[#F3F4F6]/90 leading-relaxed">
                      {selection.item.post_disaster_state}
                    </p>
                  </div>
                </div>
              )}

              {selection.kind === 'chokepoint' && (
                <div className="space-y-3 text-xs">
                  <p className="text-[#9CA3AF] leading-relaxed">
                    {selection.item.impact_summary}
                  </p>
                  <dl className="grid grid-cols-2 gap-3 pt-3 border-t border-[#1F2937] font-mono tabular-nums">
                    <div>
                      <dt className="text-[#9CA3AF] font-sans">Corridor Status</dt>
                      <dd className="text-[#EF4444] font-semibold uppercase">
                        {selection.item.status}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#9CA3AF] font-sans">Coordinates</dt>
                      <dd className="text-[#38BDF8]">
                        {selection.item.lat.toFixed(4)}°N, {selection.item.lon.toFixed(4)}°E
                      </dd>
                    </div>
                  </dl>
                </div>
              )}

              {selection.kind === 'facility' && (
                <div className="space-y-3 text-xs">
                  <p className="text-[#9CA3AF] leading-relaxed">
                    {selection.item.capacity_note}
                  </p>
                  <dl className="grid grid-cols-2 gap-3 pt-3 border-t border-[#1F2937] font-mono tabular-nums">
                    <div>
                      <dt className="text-[#9CA3AF] font-sans">Facility Type</dt>
                      <dd className="text-[#F3F4F6] capitalize">
                        {selection.item.type.replace('_', ' ')}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#9CA3AF] font-sans">Status</dt>
                      <dd className="text-[#10B981] font-semibold">
                        {selection.item.operational ? 'Operational' : 'Offline'}
                      </dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-[#9CA3AF] font-sans">Coordinates</dt>
                      <dd className="text-[#38BDF8]">
                        {selection.item.lat.toFixed(5)}°N, {selection.item.lon.toFixed(5)}°E
                      </dd>
                    </div>
                  </dl>
                </div>
              )}

              {selection.kind === 'resource' && (
                <div className="space-y-3 text-xs">
                  <dl className="grid grid-cols-2 gap-3 pt-2 border-t border-[#1F2937] font-mono tabular-nums">
                    <div>
                      <dt className="text-[#9CA3AF] font-sans">Asset Type</dt>
                      <dd className="text-[#F3F4F6] capitalize">{selection.item.type}</dd>
                    </div>
                    <div>
                      <dt className="text-[#9CA3AF] font-sans">Units Ready</dt>
                      <dd className="text-[#10B981] font-semibold">
                        {selection.item.units_available}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#9CA3AF] font-sans">Cruise Speed</dt>
                      <dd className="text-[#F3F4F6]">{selection.item.max_speed_kmh} km/h</dd>
                    </div>
                    <div>
                      <dt className="text-[#9CA3AF] font-sans">Bypass Roads</dt>
                      <dd className="text-[#F3F4F6]">
                        {selection.item.all_terrain_or_aerial ? 'Yes' : 'No'}
                      </dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-[#9CA3AF] font-sans">Staging Coordinates</dt>
                      <dd className="text-[#38BDF8]">
                        {selection.item.lat.toFixed(5)}°N, {selection.item.lon.toFixed(5)}°E
                      </dd>
                    </div>
                  </dl>
                </div>
              )}

              {selection.kind === 'action' && (
                <div className="space-y-3 text-xs">
                  <p className="text-[#9CA3AF] leading-relaxed">
                    {selection.item.explainability}
                  </p>
                  <dl className="space-y-2 pt-3 border-t border-[#1F2937]">
                    <div>
                      <dt className="text-[#9CA3AF]">Assigned Assets</dt>
                      <dd className="text-[#F3F4F6] font-medium">
                        {selection.item.assigned_resource_summary}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#9CA3AF]">Destination Facility</dt>
                      <dd className="text-[#F3F4F6] font-medium">
                        {selection.item.destination_facility_name}
                      </dd>
                    </div>
                    <div className="font-mono tabular-nums">
                      <dt className="text-[#9CA3AF] font-sans">Target & Resource Distance</dt>
                      <dd className="text-[#38BDF8]">
                        {selection.item.citations.coordinates_cited} ·{' '}
                        {selection.item.citations.resource_distance_km.toFixed(2)} km
                      </dd>
                    </div>
                  </dl>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#38BDF8]">
                    Commander Priority 1 Directive
                  </span>
                  <span className="px-2 py-0.5 text-[11px] font-mono font-semibold rounded-full border bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/40">
                    Critical
                  </span>
                </div>
                <h2 className="mt-1.5 font-display text-base font-bold text-[#F3F4F6] leading-snug">
                  {topAction?.title}
                </h2>
                <p className="mt-2 text-xs text-[#9CA3AF] leading-relaxed">
                  {topAction?.explainability}
                </p>
              </div>

              {topAction && (
                <dl className="space-y-2 pt-3 border-t border-[#1F2937] text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#9CA3AF]">Objects Cited</dt>
                    <dd className="text-[#F3F4F6] font-medium text-right">
                      {topAction.citations.object_counts_cited}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#9CA3AF]">Coordinates</dt>
                    <dd className="text-[#38BDF8] font-mono tabular-nums text-right">
                      {topAction.citations.coordinates_cited}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#9CA3AF]">Nearest Asset</dt>
                    <dd className="text-[#10B981] font-mono tabular-nums text-right font-semibold">
                      {topAction.citations.resource_distance_km.toFixed(2)} km
                    </dd>
                  </div>
                </dl>
              )}

              <div className="pt-2 border-t border-[#1F2937]">
                <div className="text-xs font-semibold text-[#F3F4F6] mb-2">
                  Quick Inspect Detected Objects
                </div>
                <div className="space-y-1">
                  {report.damage_and_object_analyst.detected_objects.map((obj) => (
                    <button
                      key={obj.id}
                      type="button"
                      onClick={() => onSelect({ kind: 'object', item: obj })}
                      className="w-full min-h-[38px] px-2.5 py-1.5 text-left text-xs rounded hover:bg-[#1F2937]/70 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                    >
                      <span className="font-medium text-[#F3F4F6] truncate">
                        {obj.label}
                      </span>
                      <span className="font-mono tabular-nums text-[#10B981] shrink-0">
                        ×{obj.count} · ±{obj.positional_error_m.toFixed(1)}m
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-[#1F2937] flex items-center justify-between gap-2">
            <span className="text-[11px] text-[#9CA3AF] flex items-center gap-1.5 min-w-0 truncate">
              <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Tap map pin or zone to inspect</span>
            </span>
            <button
              type="button"
              onClick={onOpenResponsePlan}
              className="inline-flex items-center gap-1 min-h-[36px] text-xs font-semibold text-[#38BDF8] hover:text-[#7DD3FC] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Full Plan</span>
              <Maximize2 className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* 3-Agent Orchestration Summary Grid */}
      <section
        aria-label="Three-agent operational synthesis"
        className="grid grid-cols-1 md:grid-cols-3 bg-[#111827] border border-[#1F2937] rounded-lg divide-y md:divide-y-0 md:divide-x divide-[#1F2937]"
      >
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[#F3F4F6]">
              01. Damage & Object Analyst
            </h3>
            <span className="px-2 py-0.5 text-[11px] font-mono tabular-nums rounded-full border bg-[#10B981]/15 text-[#10B981] border-[#10B981]/40">
              ±{report.assessment_metadata.max_positional_error_m.toFixed(1)}m
            </span>
          </div>
          <p className="mt-2 text-xs text-[#9CA3AF] leading-relaxed">
            {report.damage_and_object_analyst.summary}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono tabular-nums text-[#F3F4F6]">
            <span>{totals.person} persons</span>
            <span aria-hidden="true" className="text-[#9CA3AF]">·</span>
            <span>{totals.vehicle} vehicles</span>
            <span aria-hidden="true" className="text-[#9CA3AF]">·</span>
            <span>{totals.building} buildings</span>
            <span aria-hidden="true" className="text-[#9CA3AF]">·</span>
            <span>{totals.infrastructure} infra</span>
          </div>
        </div>

        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[#F3F4F6]">
              02. Geospatial & Access Planner
            </h3>
            <span className="px-2 py-0.5 text-[11px] font-mono tabular-nums rounded-full border bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/40">
              {report.geospatial_and_access_planner.chokepoints.length} chokepoints
            </span>
          </div>
          <p className="mt-2 text-xs text-[#9CA3AF] leading-relaxed">
            {report.geospatial_and_access_planner.summary}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono tabular-nums">
            <span className="text-[#10B981]">
              {report.geospatial_and_access_planner.open_roads_count} open roads
            </span>
            <span aria-hidden="true" className="text-[#9CA3AF]">·</span>
            <span className="text-[#EF4444]">
              {report.geospatial_and_access_planner.disrupted_roads_count} disrupted
            </span>
          </div>
        </div>

        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[#F3F4F6]">
              03. Commander & Explainability
            </h3>
            <span className="px-2 py-0.5 text-[11px] font-mono tabular-nums rounded-full border bg-[#38BDF8]/15 text-[#38BDF8] border-[#38BDF8]/40">
              {report.commander_response_plan.actions.length} actions
            </span>
          </div>
          <p className="mt-2 text-xs text-[#9CA3AF] leading-relaxed">
            {report.commander_response_plan.executive_brief}
          </p>
          <div className="mt-3 text-xs text-[#9CA3AF]">
            {report.commander_response_plan.prioritization_policy}
          </div>
        </div>
      </section>
    </div>
  );
}
