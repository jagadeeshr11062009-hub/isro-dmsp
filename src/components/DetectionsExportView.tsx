import { useMemo, useState } from 'react';
import { Check, Copy, Download, FileJson, FileSpreadsheet, MapPin } from 'lucide-react';
import type {
  DetectedObject,
  DmspAssessmentReport,
  GisContext,
} from '../types/dmsp';
import { validateAssessmentReport } from '../utils/geospatial';
import { actionsToCsv, detectionsToCsv, reportToGeoJson } from '../utils/export';

interface DetectionsExportViewProps {
  report: DmspAssessmentReport;
  gis: GisContext;
  onInspectObjectOnMap: (obj: DetectedObject) => void;
}

function downloadFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function accessPill(acc: string): { label: string; className: string } {
  if (acc === 'blocked') {
    return {
      label: 'Blocked',
      className: 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/40',
    };
  }
  if (acc === 'restricted') {
    return {
      label: 'Restricted',
      className: 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/40',
    };
  }
  return {
    label: 'Accessible',
    className: 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/40',
  };
}

export function DetectionsExportView({
  report,
  gis,
  onInspectObjectOnMap,
}: DetectionsExportViewProps) {
  const [copied, setCopied] = useState(false);

  const formattedJson = useMemo(() => JSON.stringify(report, null, 2), [report]);
  const checks = useMemo(() => validateAssessmentReport(report, gis), [report, gis]);
  const allPassed = checks.every((c) => c.passed);

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(formattedJson);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = formattedJson;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleExportGeoJson = () => {
    const geojson = reportToGeoJson(report, gis);
    downloadFile(
      `dmsp-${report.assessment_metadata.scenario_id}.geojson`,
      JSON.stringify(geojson, null, 2),
      'application/geo+json'
    );
  };

  const handleExportDetectionsCsv = () => {
    downloadFile(
      `dmsp-detections-${report.assessment_metadata.scenario_id}.csv`,
      detectionsToCsv(report),
      'text/csv;charset=utf-8'
    );
  };

  const handleExportActionsCsv = () => {
    downloadFile(
      `dmsp-priority-plan-${report.assessment_metadata.scenario_id}.csv`,
      actionsToCsv(report),
      'text/csv;charset=utf-8'
    );
  };

  const handleDownloadJson = () => {
    downloadFile(
      `dmsp-assessment-${report.assessment_metadata.scenario_id}.json`,
      formattedJson,
      'application/json'
    );
  };

  return (
    <div className="space-y-5 min-w-0">
      {/* Header & GeoJSON / CSV / JSON Export Action Bar */}
      <section className="bg-[#111827] border border-[#1F2937] rounded-lg p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-lg sm:text-xl font-bold text-[#F3F4F6]">
              Detections Ledger, Geospatial Export & JSON Audit
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[#9CA3AF]">
              <span
                className={`px-2 py-0.5 font-mono font-semibold rounded-full border ${
                  allPassed
                    ? 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/40'
                    : 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/40'
                }`}
              >
                {allPassed ? '4/4 Audit Checks Passed' : 'Audit Review Needed'}
              </span>
              <span className="font-mono tabular-nums">
                {report.damage_and_object_analyst.detected_objects.length} clusters ·{' '}
                {report.geospatial_and_access_planner.route_assessments.length} zones
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportGeoJson}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 text-xs font-semibold text-[#090D16] bg-[#38BDF8] hover:bg-[#7DD3FC] rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <FileJson className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export GeoJSON</span>
            </button>
            <button
              type="button"
              onClick={handleExportDetectionsCsv}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 text-xs font-medium text-[#F3F4F6] bg-[#090D16] hover:border-[#38BDF8] border border-[#1F2937] rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
              <span>Detections CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportActionsCsv}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 text-xs font-medium text-[#F3F4F6] bg-[#090D16] hover:border-[#38BDF8] border border-[#1F2937] rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#F59E0B]" aria-hidden="true" />
              <span>Plan CSV</span>
            </button>
            <button
              type="button"
              onClick={handleCopyJson}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 text-xs font-medium text-[#F3F4F6] bg-[#090D16] hover:border-[#38BDF8] border border-[#1F2937] rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-[#9CA3AF]" aria-hidden="true" />
                  <span>Copy JSON</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 text-xs font-medium text-[#F3F4F6] bg-[#090D16] hover:border-[#38BDF8] border border-[#1F2937] rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-[#9CA3AF]" aria-hidden="true" />
              <span>JSON</span>
            </button>
          </div>
        </div>

        {/* 4-Point Grounding Audit Row */}
        <div className="mt-4 pt-4 border-t border-[#1F2937] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {checks.map((check) => (
            <div key={check.id} className="space-y-1">
              <div
                className={`text-xs font-semibold ${
                  check.passed ? 'text-[#10B981]' : 'text-[#EF4444]'
                }`}
              >
                {check.passed ? '● ' : '✖ '}
                {check.label}
              </div>
              <p className="text-xs text-[#9CA3AF] leading-relaxed">{check.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Agent 1 Detections & Agent 2 Route Accessibility Tables */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <section className="bg-[#111827] border border-[#1F2937] rounded-lg overflow-hidden min-w-0">
          <div className="px-4 sm:px-5 py-3.5 border-b border-[#1F2937]">
            <h2 className="font-display text-sm font-bold text-[#F3F4F6]">
              Agent 1 · Detected Critical Objects Ledger
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#1F2937] bg-[#090D16] text-[#9CA3AF]">
                  <th className="py-2.5 px-4 font-semibold">Object Cluster</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Count</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Ground Coord</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Error</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F2937]">
                {report.damage_and_object_analyst.detected_objects.map((obj) => (
                  <tr key={obj.id} className="hover:bg-[#1F2937]/40">
                    <td className="py-2.5 px-4">
                      <button
                        type="button"
                        onClick={() => onInspectObjectOnMap(obj)}
                        className="text-left group cursor-pointer"
                      >
                        <div className="font-medium text-[#F3F4F6] group-hover:text-[#38BDF8] inline-flex items-center gap-1">
                          <span>{obj.label}</span>
                          <MapPin className="w-3 h-3 text-[#38BDF8] opacity-70" aria-hidden="true" />
                        </div>
                        <div className="text-[11px] text-[#9CA3AF] capitalize">
                          {obj.category} · {obj.change_severity}
                        </div>
                      </button>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#F3F4F6]">
                      {obj.count}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#38BDF8] whitespace-nowrap">
                      {obj.lat.toFixed(4)}°N, {obj.lon.toFixed(4)}°E
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 font-mono tabular-nums font-semibold rounded-full border ${
                          obj.positional_error_m <= 10
                            ? 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/40'
                            : 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/40'
                        }`}
                      >
                        ±{obj.positional_error_m.toFixed(2)} m
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="bg-[#111827] border border-[#1F2937] rounded-lg overflow-hidden min-w-0">
          <div className="px-4 sm:px-5 py-3.5 border-b border-[#1F2937]">
            <h2 className="font-display text-sm font-bold text-[#F3F4F6]">
              Agent 2 · Zone Route Accessibility & Chokepoints
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#1F2937] bg-[#090D16] text-[#9CA3AF]">
                  <th className="py-2.5 px-4 font-semibold">Affected Zone</th>
                  <th className="py-2.5 px-3 font-semibold">Access</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Dist</th>
                  <th className="py-2.5 px-4 font-semibold text-right">ETA</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F2937]">
                {report.geospatial_and_access_planner.route_assessments.map((ra) => {
                  const pill = accessPill(ra.accessibility);
                  return (
                    <tr key={ra.target_zone_id} className="hover:bg-[#1F2937]/40">
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-[#F3F4F6]">
                          {ra.target_zone_name}
                        </div>
                        <div className="text-[11px] text-[#9CA3AF]">
                          {ra.primary_corridor}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 text-[11px] font-mono font-semibold rounded-full border ${pill.className}`}
                        >
                          {pill.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#F3F4F6] whitespace-nowrap">
                        {ra.nearest_resource_distance_km.toFixed(2)} km
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#38BDF8] whitespace-nowrap">
                        {ra.estimated_eta_min} min
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Strict JSON Output Inspector */}
      <section className="bg-[#090D16] border border-[#1F2937] rounded-lg overflow-hidden">
        <div className="px-4 py-2.5 bg-[#111827] border-b border-[#1F2937] flex items-center justify-between gap-2 text-xs font-mono text-[#9CA3AF]">
          <span className="truncate">dmsp-assessment-{report.assessment_metadata.scenario_id}.json</span>
          <span className="tabular-nums shrink-0 text-[#38BDF8]">
            {(new Blob([formattedJson]).size / 1024).toFixed(1)} KB · JSON
          </span>
        </div>
        <pre
          data-testid="dmsp-json-output"
          className="p-4 text-xs font-mono text-[#F3F4F6] leading-relaxed overflow-x-auto max-h-[480px] overflow-y-auto tabular-nums"
        >
          <code>{formattedJson}</code>
        </pre>
      </section>
    </div>
  );
}
