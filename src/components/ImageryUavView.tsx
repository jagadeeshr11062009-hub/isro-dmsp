import { useState } from 'react';
import { SlidersHorizontal, Target } from 'lucide-react';
import type {
  DetectedObject,
  DisasterScenario,
  DmspAssessmentReport,
  UavTelemetry,
} from '../types/dmsp';
import { projectPixelToGround } from '../utils/photogrammetry';

interface ImageryUavViewProps {
  scenario: DisasterScenario;
  report: DmspAssessmentReport;
  telemetry: UavTelemetry;
  preSatImage: string | null;
  postSatImage: string | null;
  uavImage: string | null;
  onInspectObjectOnMap: (obj: DetectedObject) => void;
}

function SyntheticSarFrame({
  mode,
  regionName,
}: {
  mode: 'pre' | 'post' | 'uav';
  regionName: string;
}) {
  return (
    <div className="w-full h-full bg-[#090D16] text-[#F3F4F6] relative flex items-center justify-center overflow-hidden">
      <svg
        viewBox="0 0 800 450"
        className="w-full h-full object-cover"
        aria-label={`${mode.toUpperCase()} synthetic SAR radar visualization for ${regionName}`}
      >
        <defs>
          <pattern id={`sar-grid-${mode}`} width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#1F2937" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="800" height="450" fill="#090D16" />
        <rect width="800" height="450" fill={`url(#sar-grid-${mode})`} />
        <path
          d="M 0 110 Q 220 140 400 220 T 800 320"
          fill="none"
          stroke="#374151"
          strokeWidth="2"
        />
        <path
          d="M 0 165 Q 240 195 415 265 T 800 365"
          fill="none"
          stroke="#4B5563"
          strokeWidth="2"
        />
        <path
          d="M 120 450 Q 350 280 510 175 T 760 40"
          fill="none"
          stroke={mode === 'pre' ? '#10B981' : '#EF4444'}
          strokeWidth="4"
          strokeDasharray={mode === 'post' ? '10 6' : undefined}
        />
        {mode === 'post' && (
          <ellipse
            cx="420"
            cy="225"
            rx="115"
            ry="62"
            fill="rgba(239, 68, 68, 0.25)"
            stroke="#EF4444"
            strokeWidth="2"
          />
        )}
        {mode === 'uav' && (
          <>
            <path
              d="M 150 370 L 380 240 L 660 120"
              fill="none"
              stroke="#9CA3AF"
              strokeWidth="12"
              opacity="0.35"
            />
            <circle cx="430" cy="248" r="24" fill="rgba(245, 158, 11, 0.3)" stroke="#F59E0B" />
            <circle cx="310" cy="220" r="18" fill="rgba(56, 189, 248, 0.28)" stroke="#38BDF8" />
          </>
        )}
      </svg>
      <div className="absolute bottom-3 left-3 bg-[#111827]/90 border border-[#1F2937] px-3 py-1.5 rounded text-xs font-mono text-[#F3F4F6]">
        {mode === 'pre'
          ? 'RISAT-2B X-Band SAR · Pre-Event Coherence'
          : mode === 'post'
            ? 'RISAT-2B X-Band SAR · Post-Event Coherence Loss'
            : 'High-Altitude UAV Thermal/EO Composite'}
      </div>
    </div>
  );
}

function bboxColor(category: DetectedObject['category']): string {
  switch (category) {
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

function severityPillClass(sev: string): string {
  if (sev === 'critical') return 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/40';
  if (sev === 'high') return 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/40';
  return 'bg-[#38BDF8]/15 text-[#38BDF8] border-[#38BDF8]/40';
}

export function ImageryUavView({
  scenario,
  report,
  telemetry,
  preSatImage,
  postSatImage,
  uavImage,
  onInspectObjectOnMap,
}: ImageryUavViewProps) {
  const [swipePercent, setSwipePercent] = useState(50);
  const [selectedObjId, setSelectedObjId] = useState<string>(
    report.damage_and_object_analyst.detected_objects[0]?.id ?? ''
  );

  const objects = report.damage_and_object_analyst.detected_objects;
  const activeObj =
    objects.find((o) => o.id === selectedObjId) || objects[0] || null;
  const liveProjection = activeObj
    ? projectPixelToGround(activeObj.pixel_u, activeObj.pixel_v, telemetry)
    : null;

  return (
    <div className="space-y-6 min-w-0">
      {/* Section 1: UAV Optical Frame & Photogrammetric Ground Projection */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-8 bg-[#111827] border border-[#1F2937] rounded-lg overflow-hidden flex flex-col min-w-0">
          <div className="px-4 sm:px-5 py-3.5 border-b border-[#1F2937] flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-bold text-[#F3F4F6]">
                UAV Feed Detection & Pixel-to-Ground Projection
              </h1>
              <div className="text-xs font-mono tabular-nums text-[#9CA3AF] mt-0.5">
                {telemetry.image_width}×{telemetry.image_height} px · f={telemetry.focal_length_px} px · Alt {telemetry.altitude_m} m · Pitch {telemetry.pitch}° · Yaw {telemetry.yaw}°
              </div>
            </div>
          </div>

          <div className="relative aspect-[16/9] w-full bg-[#090D16] overflow-hidden">
            {uavImage ? (
              <img
                src={uavImage}
                alt={`Post-disaster UAV frame over ${scenario.gis.region_name}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <SyntheticSarFrame mode="uav" regionName={scenario.gis.region_name} />
            )}

            <svg
              viewBox="0 0 1000 562.5"
              className="absolute inset-0 w-full h-full"
              role="group"
              aria-label="Detected object bounding boxes on UAV frame"
            >
              {objects.map((obj) => {
                const x = obj.pixel_bbox.x_min * 1000;
                const y = obj.pixel_bbox.y_min * 562.5;
                const w = Math.max(24, (obj.pixel_bbox.x_max - obj.pixel_bbox.x_min) * 1000);
                const h = Math.max(24, (obj.pixel_bbox.y_max - obj.pixel_bbox.y_min) * 562.5);
                const color = bboxColor(obj.category);
                const isActive = activeObj?.id === obj.id;
                return (
                  <g
                    key={obj.id}
                    onClick={() => setSelectedObjId(obj.id)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={x}
                      y={y}
                      width={w}
                      height={h}
                      fill={isActive ? color : 'transparent'}
                      fillOpacity={isActive ? 0.2 : 0}
                      stroke={isActive ? '#38BDF8' : color}
                      strokeWidth={isActive ? 3.5 : 2.2}
                    />
                    <rect
                      x={x}
                      y={Math.max(4, y - 21)}
                      width={Math.min(240, obj.label.length * 6.5 + 54)}
                      height="20"
                      rx="3"
                      fill="rgba(9, 13, 22, 0.9)"
                      stroke={color}
                      strokeWidth="1"
                    />
                    <text
                      x={x + 6}
                      y={Math.max(18, y - 7)}
                      fontSize="11"
                      fontFamily="IBM Plex Mono, monospace"
                      fill="#F3F4F6"
                    >
                      {obj.category.toUpperCase()} ×{obj.count} · ±{obj.positional_error_m.toFixed(1)}m
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Photogrammetric Ray Readout Panel */}
        <div className="xl:col-span-4 bg-[#111827] border border-[#1F2937] rounded-lg p-5 flex flex-col justify-between gap-4 min-w-0">
          {activeObj && liveProjection ? (
            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#38BDF8]">
                    Selected UAV Detection
                  </span>
                  <span
                    className={`px-2 py-0.5 text-[11px] font-mono font-semibold rounded-full border ${
                      liveProjection.positional_error_m <= 10
                        ? 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/40'
                        : 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/40'
                    }`}
                  >
                    ±{liveProjection.positional_error_m.toFixed(2)}m
                  </span>
                </div>
                <h2 className="mt-1 font-display text-base font-bold text-[#F3F4F6]">
                  {activeObj.label}
                </h2>
                <p className="mt-1.5 text-xs text-[#9CA3AF] leading-relaxed">
                  {activeObj.condition}
                </p>
              </div>

              <dl className="grid grid-cols-2 gap-3 pt-3 border-t border-[#1F2937] text-xs font-mono tabular-nums">
                <div>
                  <dt className="text-[#9CA3AF] font-sans">Pixel Center (u, v)</dt>
                  <dd className="text-[#F3F4F6] font-medium">
                    {activeObj.pixel_u}, {activeObj.pixel_v} px
                  </dd>
                </div>
                <div>
                  <dt className="text-[#9CA3AF] font-sans">Slant Range</dt>
                  <dd className="text-[#F3F4F6] font-medium">
                    {liveProjection.slant_range_m.toFixed(1)} m
                  </dd>
                </div>
                <div>
                  <dt className="text-[#9CA3AF] font-sans">ENU Offset (E, N)</dt>
                  <dd className="text-[#F3F4F6]">
                    {liveProjection.east_offset_m >= 0 ? '+' : ''}
                    {liveProjection.east_offset_m}m,{' '}
                    {liveProjection.north_offset_m >= 0 ? '+' : ''}
                    {liveProjection.north_offset_m}m
                  </dd>
                </div>
                <div>
                  <dt className="text-[#9CA3AF] font-sans">Confidence</dt>
                  <dd className="text-[#10B981] font-semibold">
                    {(activeObj.confidence * 100).toFixed(0)}%
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-[#9CA3AF] font-sans">Refined WGS-84 Ground Coordinate</dt>
                  <dd className="text-[#38BDF8] font-semibold">
                    {liveProjection.lat.toFixed(6)}°N, {liveProjection.lon.toFixed(6)}°E
                  </dd>
                </div>
              </dl>

              <div className="pt-2 border-t border-[#1F2937] space-y-1">
                <div className="text-xs font-semibold text-[#F3F4F6] mb-1.5">
                  All Frame Detections
                </div>
                {objects.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setSelectedObjId(o.id)}
                    className={`w-full min-h-[40px] px-2.5 py-1.5 rounded text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      o.id === activeObj.id
                        ? 'bg-[#38BDF8]/15 text-[#38BDF8] font-semibold border border-[#38BDF8]/40'
                        : 'text-[#F3F4F6] hover:bg-[#1F2937]/70 border border-transparent'
                    }`}
                  >
                    <span className="truncate">{o.label}</span>
                    <span className="font-mono tabular-nums shrink-0">
                      ×{o.count}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-xs text-[#9CA3AF]">
              No detections available in current frame.
            </p>
          )}

          {activeObj && (
            <button
              type="button"
              onClick={() => onInspectObjectOnMap(activeObj)}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-[#090D16] bg-[#38BDF8] hover:bg-[#7DD3FC] rounded-md transition-colors cursor-pointer"
            >
              <Target className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Locate on Tactical Map</span>
            </button>
          )}
        </div>
      </section>

      {/* Section 2: Multi-Temporal Satellite Pre vs Post Comparator */}
      <section className="bg-[#111827] border border-[#1F2937] rounded-lg overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-[#1F2937] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold text-[#F3F4F6]">
              Multi-Temporal Satellite Change Comparison
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#9CA3AF]">
              <span>{scenario.satellite_sensor}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">Pre: {scenario.pre_sat_date}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">Post: {scenario.post_sat_date}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 min-w-[200px]">
            <SlidersHorizontal className="w-4 h-4 text-[#38BDF8] shrink-0" aria-hidden="true" />
            <label htmlFor="sat-swipe-slider" className="text-xs font-medium text-[#F3F4F6] whitespace-nowrap font-mono tabular-nums">
              Split {swipePercent}%
            </label>
            <input
              id="sat-swipe-slider"
              type="range"
              min={5}
              max={95}
              value={swipePercent}
              onChange={(e) => setSwipePercent(Number(e.target.value))}
              className="w-28 sm:w-36 accent-[#38BDF8] cursor-pointer"
            />
          </div>
        </div>

        <div className="relative aspect-[16/9] max-h-[420px] w-full bg-[#090D16] overflow-hidden select-none">
          <div className="absolute inset-0">
            {postSatImage ? (
              <img
                src={postSatImage}
                alt={`Post-disaster satellite imagery of ${scenario.gis.region_name}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <SyntheticSarFrame mode="post" regionName={scenario.gis.region_name} />
            )}
          </div>

          <div
            className="absolute inset-0"
            style={{ clipPath: `inset(0 ${100 - swipePercent}% 0 0)` }}
          >
            {preSatImage ? (
              <img
                src={preSatImage}
                alt={`Pre-disaster satellite imagery of ${scenario.gis.region_name}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <SyntheticSarFrame mode="pre" regionName={scenario.gis.region_name} />
            )}
          </div>

          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-[#38BDF8] shadow"
            style={{ left: `${swipePercent}%` }}
          />

          <div className="pointer-events-none absolute top-3 left-3 bg-[#090D16]/85 border border-[#1F2937] text-[#F3F4F6] px-2.5 py-1 rounded text-[11px] font-mono">
            PRE · {scenario.pre_sat_date}
          </div>
          <div className="pointer-events-none absolute top-3 right-3 bg-[#090D16]/85 border border-[#1F2937] text-[#F3F4F6] px-2.5 py-1 rounded text-[11px] font-mono">
            POST · {scenario.post_sat_date}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#1F2937] border-t border-[#1F2937]">
          {report.damage_and_object_analyst.affected_zones.map((zone) => (
            <div key={zone.id} className="p-4 text-xs space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#F3F4F6]">{zone.name}</span>
                <span
                  className={`px-2 py-0.5 text-[10px] font-mono font-semibold uppercase rounded-full border shrink-0 ${severityPillClass(
                    zone.change_severity
                  )}`}
                >
                  {zone.change_severity}
                </span>
              </div>
              <p className="text-[#9CA3AF]">
                <strong className="font-medium text-[#F3F4F6]">Pre:</strong>{' '}
                {zone.pre_disaster_state}
              </p>
              <p className="text-[#9CA3AF]">
                <strong className="font-medium text-[#F3F4F6]">Post:</strong>{' '}
                {zone.post_disaster_state}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
