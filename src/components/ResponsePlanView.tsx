import { useMemo, useState } from 'react';
import { MapPin, Search } from 'lucide-react';
import type {
  ActionDomain,
  DmspAssessmentReport,
  ResponseAction,
} from '../types/dmsp';

interface ResponsePlanViewProps {
  report: DmspAssessmentReport;
  onInspectActionOnMap: (action: ResponseAction) => void;
}

type DomainFilter = 'all' | ActionDomain;

function domainLabel(domain: ActionDomain): string {
  switch (domain) {
    case 'life_safety':
      return 'Human Life Safety';
    case 'critical_infrastructure':
      return 'Critical Infrastructure';
    case 'access_restoration':
      return 'Access Restoration';
  }
}

function urgencyPill(urgency: string): { label: string; className: string } {
  if (urgency === 'critical') {
    return {
      label: 'Critical',
      className: 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/40',
    };
  }
  if (urgency === 'high') {
    return {
      label: 'High',
      className: 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/40',
    };
  }
  if (urgency === 'moderate') {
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

export function ResponsePlanView({
  report,
  onInspectActionOnMap,
}: ResponsePlanViewProps) {
  const [domainFilter, setDomainFilter] = useState<DomainFilter>('all');
  const [query, setQuery] = useState('');

  const filteredActions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return report.commander_response_plan.actions.filter((act) => {
      if (domainFilter !== 'all' && act.domain !== domainFilter) return false;
      if (!q) return true;
      return (
        act.title.toLowerCase().includes(q) ||
        act.explainability.toLowerCase().includes(q) ||
        act.assigned_resource_summary.toLowerCase().includes(q) ||
        act.destination_facility_name.toLowerCase().includes(q)
      );
    });
  }, [report.commander_response_plan.actions, domainFilter, query]);

  return (
    <div className="space-y-5 min-w-0">
      {/* Executive Commander Header & Filter Toolbar */}
      <section className="bg-[#111827] border border-[#1F2937] rounded-lg p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl min-w-0">
            <h1 className="font-display text-lg sm:text-xl font-bold text-[#F3F4F6]">
              Prioritized Emergency Response Plan
            </h1>
            <p className="mt-1.5 text-xs sm:text-sm text-[#9CA3AF] leading-relaxed">
              {report.commander_response_plan.executive_brief}
            </p>
            <div className="mt-2 text-xs text-[#9CA3AF]">
              Policy: {report.commander_response_plan.prioritization_policy}
            </div>
          </div>

          <div className="flex sm:flex-col items-center sm:items-end gap-2 font-mono tabular-nums text-xs shrink-0">
            <span className="px-2.5 py-1 rounded-full border bg-[#38BDF8]/15 text-[#38BDF8] border-[#38BDF8]/40 font-semibold">
              {report.commander_response_plan.actions.length} Ranked Directives
            </span>
            <span className="px-2.5 py-1 rounded-full border bg-[#10B981]/15 text-[#10B981] border-[#10B981]/40 font-semibold">
              Max ±{report.assessment_metadata.max_positional_error_m.toFixed(2)} m
            </span>
          </div>
        </div>

        <div className="mt-4 pt-4 border-t border-[#1F2937] flex flex-wrap items-center justify-between gap-3">
          {/* Interactive Domain Filter Tabs */}
          <div
            role="group"
            aria-label="Filter response actions by domain"
            className="flex items-center gap-1 p-1 bg-[#090D16] border border-[#1F2937] rounded-md overflow-x-auto max-w-full"
          >
            {(
              [
                { id: 'all', label: 'All Actions' },
                { id: 'life_safety', label: 'Life Safety' },
                { id: 'critical_infrastructure', label: 'Infrastructure' },
                { id: 'access_restoration', label: 'Access' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDomainFilter(tab.id)}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  domainFilter === tab.id
                    ? 'bg-[#38BDF8] text-[#090D16] font-semibold'
                    : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search Input */}
          <div className="relative w-full sm:w-[270px]">
            <Search
              className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="plan-search" className="sr-only">
              Search response actions
            </label>
            <input
              id="plan-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search directives, units, facilities"
              className="w-full min-h-[40px] pl-8 pr-3 text-xs text-[#F3F4F6] placeholder-[#9CA3AF]/70 bg-[#090D16] border border-[#1F2937] rounded-md focus:outline-none focus:border-[#38BDF8]"
            />
          </div>
        </div>
      </section>

      {/* Ranked Action Queue */}
      {filteredActions.length === 0 ? (
        <div className="bg-[#111827] border border-[#1F2937] rounded-lg p-8 text-center">
          <p className="text-sm font-medium text-[#F3F4F6]">
            No response actions match the current filter.
          </p>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            Clear your search term or switch back to All Actions to inspect the full commander queue.
          </p>
          <button
            type="button"
            onClick={() => {
              setDomainFilter('all');
              setQuery('');
            }}
            className="mt-4 min-h-[44px] px-4 py-2 text-xs font-semibold text-[#090D16] bg-[#38BDF8] hover:bg-[#7DD3FC] rounded-md cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredActions.map((act) => {
            const urg = urgencyPill(act.urgency);
            return (
              <article
                key={act.action_id}
                className="bg-[#111827] border border-[#1F2937] rounded-lg p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="px-2 py-0.5 font-mono font-semibold tabular-nums rounded-full border bg-[#38BDF8]/15 text-[#38BDF8] border-[#38BDF8]/40">
                        Priority {act.priority_rank}
                      </span>
                      <span
                        className={`px-2 py-0.5 font-mono font-semibold rounded-full border ${urg.className}`}
                      >
                        {urg.label}
                      </span>
                      <span className="text-[#9CA3AF] font-medium">
                        {domainLabel(act.domain)}
                      </span>
                      <span aria-hidden="true" className="text-[#9CA3AF]">·</span>
                      <span className="font-mono tabular-nums text-[#38BDF8]">
                        {act.citations.coordinates_cited}
                      </span>
                    </div>

                    <h2 className="mt-2 font-display text-base font-bold text-[#F3F4F6]">
                      {act.title}
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={() => onInspectActionOnMap(act)}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-medium text-[#F3F4F6] bg-[#090D16] hover:border-[#38BDF8] border border-[#1F2937] rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    <MapPin className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
                    <span>Inspect on Map</span>
                  </button>
                </div>

                {/* Operational Directives */}
                <ul className="mt-3 space-y-1.5 text-xs text-[#F3F4F6]/90 list-disc pl-4">
                  {act.operational_directives.map((dir, i) => (
                    <li key={i} className="leading-relaxed">
                      {dir}
                    </li>
                  ))}
                </ul>

                {/* Auditable Explainability & Grounded Citations */}
                <div className="mt-4 pt-4 border-t border-[#1F2937] grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-6">
                    <div className="text-xs font-semibold text-[#F3F4F6]">
                      Auditable Explainability
                    </div>
                    <p className="mt-1 text-xs text-[#9CA3AF] leading-relaxed">
                      {act.explainability}
                    </p>
                  </div>

                  <dl className="lg:col-span-6 lg:border-l lg:border-[#1F2937] lg:pl-5 grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                    <div className="col-span-2">
                      <dt className="text-[11px] text-[#9CA3AF]">Assigned Rescue Assets</dt>
                      <dd className="text-[#F3F4F6] font-medium">
                        {act.assigned_resource_summary}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[#9CA3AF]">Objects Cited</dt>
                      <dd className="text-[#F3F4F6]">{act.citations.object_counts_cited}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[#9CA3AF]">Asset Distance</dt>
                      <dd className="text-[#10B981] font-mono tabular-nums font-semibold">
                        {act.citations.resource_distance_km.toFixed(2)} km
                      </dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-[11px] text-[#9CA3AF]">Road / Corridor Access Status</dt>
                      <dd className="text-[#F3F4F6]">{act.citations.road_access_status}</dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-[11px] text-[#9CA3AF]">Destination Facility</dt>
                      <dd className="text-[#F3F4F6] font-medium">
                        {act.destination_facility_name}
                      </dd>
                    </div>
                  </dl>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
