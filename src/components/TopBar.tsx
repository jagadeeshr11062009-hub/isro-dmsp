import { Loader2, Play } from 'lucide-react';

export type WorkspaceTab = 'map' | 'uav' | 'plan' | 'detections';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  onRunAssessment: () => void;
  isAssessing: boolean;
}

const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: 'map', label: 'Map' },
  { id: 'uav', label: 'UAV Feed' },
  { id: 'plan', label: 'Priority Plan' },
  { id: 'detections', label: 'Detections' },
];

export function TopBar({
  activeTab,
  onTabChange,
  onRunAssessment,
  isAssessing,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 h-[52px] lg:h-14 bg-[#090D16]/95 backdrop-blur-md border-b border-[#1F2937] px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
      {/* Zone 1: Single-element brand wordmark */}
      <a
        href="#top"
        onClick={(e) => {
          e.preventDefault();
          onTabChange('map');
        }}
        className="font-display text-base sm:text-lg font-bold tracking-tight text-[#F3F4F6] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38BDF8]"
      >
        ISRO DMSP
      </a>

      {/* Zone 2: Desktop single-line navigation links (mobile uses thumb-friendly bottom tabs) */}
      <nav
        aria-label="Primary workspace views"
        className="hidden lg:flex items-center gap-7"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onTabChange(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative py-2 px-0.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38BDF8] ${
                isActive
                  ? 'text-[#38BDF8]'
                  : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
              }`}
            >
              {item.label}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 -bottom-[9px] h-[2px] bg-[#38BDF8]"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single primary action CTA */}
      <div className="shrink-0">
        <button
          type="button"
          onClick={onRunAssessment}
          disabled={isAssessing}
          className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-[#090D16] bg-[#38BDF8] hover:bg-[#7DD3FC] disabled:opacity-60 rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-wait focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38BDF8]"
        >
          {isAssessing ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              <span>Analyzing</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              <span>Run Assessment</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
}
