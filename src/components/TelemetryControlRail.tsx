import { useState } from 'react';
import { ChevronDown, ChevronRight, RotateCcw, Upload, X } from 'lucide-react';
import type {
  DisasterScenario,
  GisRoad,
  RoadStatus,
  UavTelemetry,
} from '../types/dmsp';
import { computeGroundFootprint } from '../utils/photogrammetry';

interface TelemetryControlRailProps {
  scenarios: DisasterScenario[];
  activeScenarioId: string;
  onSelectScenario: (id: string) => void;
  telemetry: UavTelemetry;
  onTelemetryChange: (next: UavTelemetry) => void;
  onResetTelemetry: () => void;
  roads: GisRoad[];
  onCycleRoadStatus: (roadId: string, nextStatus: RoadStatus) => void;
  operatorNotes: string;
  onOperatorNotesChange: (notes: string) => void;
  onUploadImage: (slot: 'pre_sat' | 'post_sat' | 'uav', dataUrl: string) => void;
  hasCustomUploads: { pre_sat: boolean; post_sat: boolean; uav: boolean };
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

const ROAD_STATUS_CYCLE: RoadStatus[] = ['open', 'flooded', 'blocked'];

function roadPillClass(status: RoadStatus): string {
  if (status === 'open') {
    return 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/40';
  }
  if (status === 'flooded') {
    return 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/40';
  }
  return 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/40';
}

function roadStatusLabel(status: RoadStatus): string {
  if (status === 'open') return 'Open';
  if (status === 'flooded') return 'Flooded';
  return 'Blocked';
}

export function TelemetryControlRail({
  scenarios,
  activeScenarioId,
  onSelectScenario,
  telemetry,
  onTelemetryChange,
  onResetTelemetry,
  roads,
  onCycleRoadStatus,
  operatorNotes,
  onOperatorNotesChange,
  onUploadImage,
  hasCustomUploads,
  mobileOpen = false,
  onCloseMobile,
}: TelemetryControlRailProps) {
  const [openSection, setOpenSection] = useState<'telemetry' | 'roads' | 'uploads'>('telemetry');
  const footprint = computeGroundFootprint(telemetry);

  const updateNum = (field: keyof UavTelemetry, raw: string) => {
    const val = Number(raw);
    if (!Number.isFinite(val)) return;
    onTelemetryChange({ ...telemetry, [field]: val });
  };

  const handleFileChange = (
    slot: 'pre_sat' | 'post_sat' | 'uav',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUploadImage(slot, reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <aside
      aria-label="Mission parameters and telemetry controls"
      className={`${
        mobileOpen ? 'flex' : 'hidden'
      } lg:flex w-full lg:w-[340px] shrink-0 bg-[#111827] border-b lg:border-b-0 lg:border-r border-[#1F2937] flex-col`}
    >
      {/* Mobile Drawer Close Header */}
      {mobileOpen && onCloseMobile && (
        <div className="lg:hidden px-4 py-3 border-b border-[#1F2937] flex items-center justify-between bg-[#090D16]">
          <span className="text-xs font-semibold text-[#F3F4F6]">
            Mission Telemetry & GIS Controls
          </span>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close telemetry controls"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-[#9CA3AF] hover:text-[#F3F4F6] cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Scenario Selector */}
      <div className="p-4 border-b border-[#1F2937]">
        <label
          htmlFor="dmsp-scenario-select"
          className="block text-xs font-semibold text-[#F3F4F6] mb-2"
        >
          Active DMSP Incident Dataset
        </label>
        <select
          id="dmsp-scenario-select"
          value={activeScenarioId}
          onChange={(e) => onSelectScenario(e.target.value)}
          className="w-full min-h-[44px] lg:min-h-[40px] px-3 text-sm font-medium text-[#F3F4F6] bg-[#090D16] border border-[#1F2937] rounded-md focus:outline-none focus:border-[#38BDF8]"
        >
          {scenarios.map((sc) => (
            <option key={sc.id} value={sc.id} className="bg-[#111827] text-[#F3F4F6]">
              {sc.name}
            </option>
          ))}
        </select>
        <div className="mt-2.5 flex items-center justify-between text-xs text-[#9CA3AF]">
          <span className="truncate">{telemetry.platform_id}</span>
        </div>
      </div>

      {/* Live Photogrammetric Calibration Summary */}
      <div className="px-4 py-3.5 bg-[#090D16]/70 border-b border-[#1F2937]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[#9CA3AF]">
            Estimated Ground Error
          </span>
          <span
            className={`px-2 py-0.5 text-[11px] font-mono font-semibold rounded-full border tabular-nums ${
              footprint.within_10m_target
                ? 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/40'
                : 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/40'
            }`}
          >
            {footprint.within_10m_target ? '≤ 10m Safe' : '> 10m Alert'}
          </span>
        </div>
        <div className="mt-1.5 flex items-baseline gap-1.5">
          <span className="text-2xl font-mono font-semibold text-[#F3F4F6] tabular-nums">
            ±{footprint.nominal_error_m.toFixed(2)}
          </span>
          <span className="text-xs font-mono text-[#9CA3AF]">m RSS</span>
        </div>
        <div className="mt-1.5 flex items-center gap-2 text-xs font-mono text-[#9CA3AF] tabular-nums">
          <span>GSD {(footprint.center_gsd_m * 100).toFixed(1)} cm/px</span>
          <span aria-hidden="true">·</span>
          <span>
            Swath {footprint.width_m.toFixed(0)}×{footprint.height_m.toFixed(0)} m
          </span>
        </div>
      </div>

      {/* Accordion 1: UAV GNSS & Camera Intrinsics */}
      <div className="border-b border-[#1F2937]">
        <button
          type="button"
          onClick={() =>
            setOpenSection(openSection === 'telemetry' ? 'roads' : 'telemetry')
          }
          aria-expanded={openSection === 'telemetry'}
          className="w-full min-h-[44px] px-4 py-3 flex items-center justify-between text-left hover:bg-[#1F2937]/40 transition-colors cursor-pointer"
        >
          <span className="text-sm font-semibold text-[#F3F4F6]">
            UAV GNSS & Camera Intrinsics
          </span>
          {openSection === 'telemetry' ? (
            <ChevronDown className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
          ) : (
            <ChevronRight className="w-4 h-4 text-[#9CA3AF]" aria-hidden="true" />
          )}
        </button>

        {openSection === 'telemetry' && (
          <div className="px-4 pb-4 space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="uav-lat"
                  className="block text-xs text-[#9CA3AF] mb-1"
                >
                  Latitude (°N)
                </label>
                <input
                  id="uav-lat"
                  type="number"
                  step="0.0005"
                  value={telemetry.lat}
                  onChange={(e) => updateNum('lat', e.target.value)}
                  className="w-full min-h-[40px] px-2.5 text-xs font-mono tabular-nums text-[#F3F4F6] bg-[#090D16] border border-[#1F2937] rounded focus:outline-none focus:border-[#38BDF8]"
                />
              </div>
              <div>
                <label
                  htmlFor="uav-lon"
                  className="block text-xs text-[#9CA3AF] mb-1"
                >
                  Longitude (°E)
                </label>
                <input
                  id="uav-lon"
                  type="number"
                  step="0.0005"
                  value={telemetry.lon}
                  onChange={(e) => updateNum('lon', e.target.value)}
                  className="w-full min-h-[40px] px-2.5 text-xs font-mono tabular-nums text-[#F3F4F6] bg-[#090D16] border border-[#1F2937] rounded focus:outline-none focus:border-[#38BDF8]"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="uav-altitude" className="text-[#9CA3AF]">
                  Altitude AGL
                </label>
                <span className="font-mono font-medium text-[#38BDF8] tabular-nums">
                  {telemetry.altitude_m} m
                </span>
              </div>
              <input
                id="uav-altitude"
                type="range"
                min={40}
                max={350}
                step={2}
                value={telemetry.altitude_m}
                onChange={(e) => updateNum('altitude_m', e.target.value)}
                className="w-full accent-[#38BDF8] cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label htmlFor="uav-yaw" className="block text-xs text-[#9CA3AF] mb-1">
                  Yaw (°)
                </label>
                <input
                  id="uav-yaw"
                  type="number"
                  min={0}
                  max={360}
                  value={telemetry.yaw}
                  onChange={(e) => updateNum('yaw', e.target.value)}
                  className="w-full min-h-[40px] px-2 text-xs font-mono tabular-nums text-[#F3F4F6] bg-[#090D16] border border-[#1F2937] rounded focus:outline-none focus:border-[#38BDF8]"
                />
              </div>
              <div>
                <label htmlFor="uav-pitch" className="block text-xs text-[#9CA3AF] mb-1">
                  Pitch (°)
                </label>
                <input
                  id="uav-pitch"
                  type="number"
                  min={-90}
                  max={-15}
                  value={telemetry.pitch}
                  onChange={(e) => updateNum('pitch', e.target.value)}
                  className="w-full min-h-[40px] px-2 text-xs font-mono tabular-nums text-[#F3F4F6] bg-[#090D16] border border-[#1F2937] rounded focus:outline-none focus:border-[#38BDF8]"
                />
              </div>
              <div>
                <label htmlFor="uav-roll" className="block text-xs text-[#9CA3AF] mb-1">
                  Roll (°)
                </label>
                <input
                  id="uav-roll"
                  type="number"
                  min={-25}
                  max={25}
                  step={0.5}
                  value={telemetry.roll}
                  onChange={(e) => updateNum('roll', e.target.value)}
                  className="w-full min-h-[40px] px-2 text-xs font-mono tabular-nums text-[#F3F4F6] bg-[#090D16] border border-[#1F2937] rounded focus:outline-none focus:border-[#38BDF8]"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label htmlFor="uav-focal" className="block text-xs text-[#9CA3AF] mb-1">
                  Focal (px)
                </label>
                <input
                  id="uav-focal"
                  type="number"
                  min={400}
                  max={4000}
                  step={20}
                  value={telemetry.focal_length_px}
                  onChange={(e) => updateNum('focal_length_px', e.target.value)}
                  className="w-full min-h-[40px] px-2 text-xs font-mono tabular-nums text-[#F3F4F6] bg-[#090D16] border border-[#1F2937] rounded focus:outline-none focus:border-[#38BDF8]"
                />
              </div>
              <div>
                <label htmlFor="uav-width" className="block text-xs text-[#9CA3AF] mb-1">
                  Width (px)
                </label>
                <input
                  id="uav-width"
                  type="number"
                  min={640}
                  max={7680}
                  step={10}
                  value={telemetry.image_width}
                  onChange={(e) => updateNum('image_width', e.target.value)}
                  className="w-full min-h-[40px] px-2 text-xs font-mono tabular-nums text-[#F3F4F6] bg-[#090D16] border border-[#1F2937] rounded focus:outline-none focus:border-[#38BDF8]"
                />
              </div>
              <div>
                <label htmlFor="uav-height" className="block text-xs text-[#9CA3AF] mb-1">
                  Height (px)
                </label>
                <input
                  id="uav-height"
                  type="number"
                  min={480}
                  max={4320}
                  step={10}
                  value={telemetry.image_height}
                  onChange={(e) => updateNum('image_height', e.target.value)}
                  className="w-full min-h-[40px] px-2 text-xs font-mono tabular-nums text-[#F3F4F6] bg-[#090D16] border border-[#1F2937] rounded focus:outline-none focus:border-[#38BDF8]"
                />
              </div>
            </div>

            <div className="pt-1 flex justify-end">
              <button
                type="button"
                onClick={onResetTelemetry}
                className="inline-flex items-center gap-1.5 min-h-[36px] text-xs font-medium text-[#9CA3AF] hover:text-[#38BDF8] py-1 px-2.5 rounded hover:bg-[#1F2937]/60 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reset Calibration</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Accordion 2: Live GIS Road Network Status */}
      <div className="border-b border-[#1F2937]">
        <button
          type="button"
          onClick={() =>
            setOpenSection(openSection === 'roads' ? 'uploads' : 'roads')
          }
          aria-expanded={openSection === 'roads'}
          className="w-full min-h-[44px] px-4 py-3 flex items-center justify-between text-left hover:bg-[#1F2937]/40 transition-colors cursor-pointer"
        >
          <span className="text-sm font-semibold text-[#F3F4F6]">
            GIS Road Network Status
          </span>
          {openSection === 'roads' ? (
            <ChevronDown className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
          ) : (
            <ChevronRight className="w-4 h-4 text-[#9CA3AF]" aria-hidden="true" />
          )}
        </button>

        {openSection === 'roads' && (
          <div className="px-4 pb-4 space-y-2">
            <p className="text-xs text-[#9CA3AF] leading-relaxed">
              Toggle corridor states to simulate secondary landslides or bridge washouts and recompute route chokepoints.
            </p>
            {roads.map((road) => {
              const nextIdx =
                (ROAD_STATUS_CYCLE.indexOf(road.status) + 1) %
                ROAD_STATUS_CYCLE.length;
              const nextStatus = ROAD_STATUS_CYCLE[nextIdx];
              return (
                <div
                  key={road.id}
                  className="py-2 border-t border-[#1F2937] first:border-t-0 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#F3F4F6] truncate">
                      {road.name}
                    </div>
                    <div className="text-[11px] text-[#9CA3AF] capitalize">
                      {road.road_class.replace('_', ' ')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onCycleRoadStatus(road.id, nextStatus)}
                    aria-label={`Change status of ${road.name}, currently ${road.status}`}
                    className={`min-h-[36px] px-2.5 py-1 text-xs font-mono font-semibold rounded-full border whitespace-nowrap shrink-0 cursor-pointer transition-opacity hover:opacity-90 ${roadPillClass(
                      road.status
                    )}`}
                  >
                    {roadStatusLabel(road.status)}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Accordion 3: Custom Sensor Imagery & Field Brief */}
      <div className="flex-1 flex flex-col">
        <button
          type="button"
          onClick={() =>
            setOpenSection(openSection === 'uploads' ? 'telemetry' : 'uploads')
          }
          aria-expanded={openSection === 'uploads'}
          className="w-full min-h-[44px] px-4 py-3 flex items-center justify-between text-left hover:bg-[#1F2937]/40 transition-colors cursor-pointer"
        >
          <span className="text-sm font-semibold text-[#F3F4F6]">
            Sensor Uploads & Field Notes
          </span>
          {openSection === 'uploads' ? (
            <ChevronDown className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
          ) : (
            <ChevronRight className="w-4 h-4 text-[#9CA3AF]" aria-hidden="true" />
          )}
        </button>

        {openSection === 'uploads' && (
          <div className="px-4 pb-4 space-y-3">
            {(
              [
                { id: 'pre_sat', label: 'Pre-Disaster Satellite' },
                { id: 'post_sat', label: 'Post-Disaster Satellite' },
                { id: 'uav', label: 'Post-Disaster UAV Frame' },
              ] as const
            ).map((slot) => (
              <div
                key={slot.id}
                className="flex items-center justify-between gap-2 py-1.5 border-b border-[#1F2937] last:border-b-0"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#F3F4F6]">
                    {slot.label}
                  </div>
                  <div className="text-[11px] text-[#9CA3AF]">
                    {hasCustomUploads[slot.id]
                      ? 'Custom file loaded'
                      : 'Scenario reference image'}
                  </div>
                </div>
                <label className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-medium text-[#F3F4F6] bg-[#090D16] hover:border-[#38BDF8] border border-[#1F2937] rounded cursor-pointer whitespace-nowrap shrink-0 transition-colors">
                  <Upload className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
                  <span>Upload</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => handleFileChange(slot.id, e)}
                    className="sr-only"
                  />
                </label>
              </div>
            ))}

            <div>
              <label
                htmlFor="dmsp-field-notes"
                className="block text-xs font-medium text-[#9CA3AF] mb-1"
              >
                Field Intelligence Notes (sent to Gemini)
              </label>
              <textarea
                id="dmsp-field-notes"
                rows={3}
                value={operatorNotes}
                onChange={(e) => onOperatorNotesChange(e.target.value)}
                placeholder="Add field radio reports, rainfall surge alerts, or asset constraints..."
                className="w-full p-2.5 text-xs text-[#F3F4F6] placeholder-[#9CA3AF]/60 bg-[#090D16] border border-[#1F2937] rounded focus:outline-none focus:border-[#38BDF8] resize-none"
              />
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
