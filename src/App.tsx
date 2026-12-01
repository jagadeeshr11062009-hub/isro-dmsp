import { useCallback, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, SlidersHorizontal } from 'lucide-react';
import { DISASTER_SCENARIOS } from './data/scenarios';
import type {
  DetectedObject,
  DmspAssessmentReport,
  GisContext,
  ResponseAction,
  RoadStatus,
  UavTelemetry,
} from './types/dmsp';
import { recalculateAssessment } from './utils/geospatial';
import { TopBar, type WorkspaceTab } from './components/TopBar';
import { MobileBottomTabs } from './components/MobileBottomTabs';
import { TelemetryControlRail } from './components/TelemetryControlRail';
import { TacticalMapView, type MapSelection } from './components/TacticalMapView';
import { ImageryUavView } from './components/ImageryUavView';
import { ResponsePlanView } from './components/ResponsePlanView';
import { DetectionsExportView } from './components/DetectionsExportView';

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('map');
  const [scenarioId, setScenarioId] = useState<string>(DISASTER_SCENARIOS[0].id);
  const [mobileControlsOpen, setMobileControlsOpen] = useState(false);

  const activeScenario = useMemo(
    () =>
      DISASTER_SCENARIOS.find((s) => s.id === scenarioId) || DISASTER_SCENARIOS[0],
    [scenarioId]
  );

  const [telemetry, setTelemetry] = useState<UavTelemetry>(activeScenario.telemetry);
  const [gis, setGis] = useState<GisContext>(activeScenario.gis);
  const [report, setReport] = useState<DmspAssessmentReport>(
    activeScenario.baseline_report
  );
  const [selection, setSelection] = useState<MapSelection>(null);
  const [operatorNotes, setOperatorNotes] = useState<string>('');
  const [customImages, setCustomImages] = useState<{
    pre_sat: string | null;
    post_sat: string | null;
    uav: string | null;
  }>({ pre_sat: null, post_sat: null, uav: null });

  const [isAssessing, setIsAssessing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    kind: 'error' | 'success';
    text: string;
  } | null>(null);

  const effectivePreSat = customImages.pre_sat ?? activeScenario.pre_sat_image;
  const effectivePostSat = customImages.post_sat ?? activeScenario.post_sat_image;
  const effectiveUav = customImages.uav ?? activeScenario.uav_image;

  const handleSelectScenario = useCallback((nextId: string) => {
    const nextScenario =
      DISASTER_SCENARIOS.find((s) => s.id === nextId) || DISASTER_SCENARIOS[0];
    setScenarioId(nextScenario.id);
    setTelemetry(nextScenario.telemetry);
    setGis(nextScenario.gis);
    setReport(nextScenario.baseline_report);
    setCustomImages({ pre_sat: null, post_sat: null, uav: null });
    setOperatorNotes('');
    setSelection(null);
    setStatusMessage(null);
  }, []);

  const handleTelemetryChange = useCallback(
    (nextTelemetry: UavTelemetry) => {
      setTelemetry(nextTelemetry);
      setReport((prev) => recalculateAssessment(prev, nextTelemetry, gis));
    },
    [gis]
  );

  const handleResetTelemetry = useCallback(() => {
    setTelemetry(activeScenario.telemetry);
    setReport((prev) =>
      recalculateAssessment(prev, activeScenario.telemetry, gis)
    );
  }, [activeScenario.telemetry, gis]);

  const handleCycleRoadStatus = useCallback(
    (roadId: string, nextStatus: RoadStatus) => {
      setGis((prevGis) => {
        const nextGis: GisContext = {
          ...prevGis,
          roads: prevGis.roads.map((r) =>
            r.id === roadId
              ? {
                  ...r,
                  status: nextStatus,
                  chokepoint_reason:
                    nextStatus === 'open'
                      ? undefined
                      : nextStatus === 'flooded'
                        ? `${r.name} inundated by runoff; restricted to high-clearance, boat, or aerial assets.`
                        : `${r.name} severed/blocked; impassable to ground vehicles.`,
                }
              : r
          ),
        };
        setReport((prevRep) =>
          recalculateAssessment(prevRep, telemetry, nextGis)
        );
        return nextGis;
      });
    },
    [telemetry]
  );

  const handleUploadImage = useCallback(
    (slot: 'pre_sat' | 'post_sat' | 'uav', dataUrl: string) => {
      setCustomImages((prev) => ({ ...prev, [slot]: dataUrl }));
      setStatusMessage({
        kind: 'success',
        text: `Loaded custom ${slot.replace('_', ' ')} imagery. Click "Run Assessment" to analyze with the 3-agent Gemini engine.`,
      });
    },
    []
  );

  const handleRunAssessment = useCallback(async () => {
    setIsAssessing(true);
    setStatusMessage(null);
    try {
      const response = await fetch('/api/assess', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scenario_id: activeScenario.id,
          scenario_name: activeScenario.name,
          telemetry,
          gis,
          pre_sat_image: effectivePreSat,
          post_sat_image: effectivePostSat,
          uav_image: effectiveUav,
          operator_notes: operatorNotes,
          baseline_zones: report.damage_and_object_analyst.affected_zones.map((z) => ({
            id: z.id,
            name: z.name,
            centroid: z.centroid,
            polygon: z.polygon,
          })),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(
          data?.error || `Assessment API returned status ${response.status}.`
        );
      }

      if (!data?.report) {
        throw new Error('Server response missing assessment report payload.');
      }

      const verifiedReport = recalculateAssessment(
        data.report as DmspAssessmentReport,
        telemetry,
        gis
      );
      setReport(verifiedReport);
      setSelection(null);
      setStatusMessage({
        kind: 'success',
        text: `Completed live 3-agent assessment via ${verifiedReport.assessment_metadata.model_used} (${verifiedReport.commander_response_plan.actions.length} ranked directives, max error ±${verifiedReport.assessment_metadata.max_positional_error_m.toFixed(2)} m).`,
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Unable to reach assessment server.';
      setStatusMessage({
        kind: 'error',
        text: message,
      });
    } finally {
      setIsAssessing(false);
    }
  }, [
    activeScenario.id,
    activeScenario.name,
    effectivePostSat,
    effectivePreSat,
    effectiveUav,
    gis,
    operatorNotes,
    report.damage_and_object_analyst.affected_zones,
    telemetry,
  ]);

  const handleInspectObjectOnMap = useCallback((obj: DetectedObject) => {
    setSelection({ kind: 'object', item: obj });
    setActiveTab('map');
  }, []);

  const handleInspectActionOnMap = useCallback((act: ResponseAction) => {
    setSelection({ kind: 'action', item: act });
    setActiveTab('map');
  }, []);

  return (
    <div
      id="top"
      className="min-h-screen flex flex-col bg-[#090D16] text-[#F3F4F6] overflow-x-hidden"
    >
      <TopBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onRunAssessment={handleRunAssessment}
        isAssessing={isAssessing}
      />

      {/* Mobile Compact Mission & Telemetry Drawer Toggle Bar (< 1024px) */}
      <div className="lg:hidden px-4 py-2 bg-[#111827] border-b border-[#1F2937] flex items-center justify-between gap-3">
        <div className="min-w-0 flex items-center gap-2">
          <span className="text-xs font-semibold text-[#F3F4F6] truncate">
            {activeScenario.short_label}
          </span>
          <span
            className={`px-2 py-0.5 text-[10px] font-mono font-semibold rounded-full border shrink-0 ${
              report.assessment_metadata.within_10m_accuracy_target
                ? 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/40'
                : 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/40'
            }`}
          >
            ±{report.assessment_metadata.max_positional_error_m.toFixed(1)}m
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileControlsOpen((o) => !o)}
          aria-expanded={mobileControlsOpen}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-medium text-[#38BDF8] bg-[#090D16] border border-[#1F2937] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{mobileControlsOpen ? 'Hide Controls' : 'Telemetry & GIS'}</span>
        </button>
      </div>

      <div className="flex-1 flex flex-col lg:flex-row min-h-0 min-w-0">
        <TelemetryControlRail
          scenarios={DISASTER_SCENARIOS}
          activeScenarioId={activeScenario.id}
          onSelectScenario={handleSelectScenario}
          telemetry={telemetry}
          onTelemetryChange={handleTelemetryChange}
          onResetTelemetry={handleResetTelemetry}
          roads={gis.roads}
          onCycleRoadStatus={handleCycleRoadStatus}
          operatorNotes={operatorNotes}
          onOperatorNotesChange={setOperatorNotes}
          onUploadImage={handleUploadImage}
          hasCustomUploads={{
            pre_sat: Boolean(customImages.pre_sat),
            post_sat: Boolean(customImages.post_sat),
            uav: Boolean(customImages.uav),
          }}
          mobileOpen={mobileControlsOpen}
          onCloseMobile={() => setMobileControlsOpen(false)}
        />

        <main className="flex-1 min-w-0 p-4 sm:p-6 pb-[84px] lg:pb-6 overflow-x-hidden">
          {isAssessing && (
            <div
              role="status"
              aria-live="polite"
              className="mb-5 px-4 py-3 bg-[#38BDF8]/10 border border-[#38BDF8]/40 rounded-md flex items-center gap-3 text-xs text-[#F3F4F6]"
            >
              <Loader2 className="w-4 h-4 animate-spin text-[#38BDF8] shrink-0" aria-hidden="true" />
              <span>
                Orchestrating Agent 1 (Damage & Objects), Agent 2 (Geospatial & Access), and Agent 3 (Commander & Explainability) over satellite, UAV, and GIS data...
              </span>
            </div>
          )}

          {statusMessage && !isAssessing && (
            <div
              role={statusMessage.kind === 'error' ? 'alert' : 'status'}
              className={`mb-5 px-4 py-3 rounded-md border flex items-start justify-between gap-3 text-xs ${
                statusMessage.kind === 'error'
                  ? 'bg-[#EF4444]/15 border-[#EF4444]/40 text-[#F3F4F6]'
                  : 'bg-[#10B981]/15 border-[#10B981]/40 text-[#F3F4F6]'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                {statusMessage.kind === 'error' ? (
                  <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <span className="leading-relaxed">{statusMessage.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setStatusMessage(null)}
                className="text-xs font-medium text-[#38BDF8] underline shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {activeTab === 'map' && (
            <TacticalMapView
              report={report}
              gis={gis}
              telemetry={telemetry}
              postSatImage={effectivePostSat}
              selection={selection}
              onSelect={setSelection}
              onOpenResponsePlan={() => setActiveTab('plan')}
            />
          )}

          {activeTab === 'uav' && (
            <ImageryUavView
              scenario={activeScenario}
              report={report}
              telemetry={telemetry}
              preSatImage={effectivePreSat}
              postSatImage={effectivePostSat}
              uavImage={effectiveUav}
              onInspectObjectOnMap={handleInspectObjectOnMap}
            />
          )}

          {activeTab === 'plan' && (
            <ResponsePlanView
              report={report}
              onInspectActionOnMap={handleInspectActionOnMap}
            />
          )}

          {activeTab === 'detections' && (
            <DetectionsExportView
              report={report}
              gis={gis}
              onInspectObjectOnMap={handleInspectObjectOnMap}
            />
          )}
        </main>
      </div>

      <MobileBottomTabs activeTab={activeTab} onTabChange={setActiveTab} />
    </div>
  );
}
