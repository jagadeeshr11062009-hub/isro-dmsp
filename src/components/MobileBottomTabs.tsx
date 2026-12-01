import { Camera, ClipboardList, Crosshair, Map } from 'lucide-react';
import type { WorkspaceTab } from './TopBar';

interface MobileBottomTabsProps {
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
}

const MOBILE_TABS: Array<{
  id: WorkspaceTab;
  label: string;
  Icon: typeof Map;
}> = [
  { id: 'map', label: 'Map', Icon: Map },
  { id: 'uav', label: 'UAV Feed', Icon: Camera },
  { id: 'plan', label: 'Priority Plan', Icon: ClipboardList },
  { id: 'detections', label: 'Detections', Icon: Crosshair },
];

export function MobileBottomTabs({
  activeTab,
  onTabChange,
}: MobileBottomTabsProps) {
  return (
    <nav
      aria-label="Mobile workspace switcher"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#111827]/95 backdrop-blur-md border-t border-[#1F2937] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-4 items-center">
        {MOBILE_TABS.map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onTabChange(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center min-h-[54px] min-w-[44px] py-1.5 px-1 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#38BDF8] ${
                isActive
                  ? 'text-[#38BDF8]'
                  : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-3 right-3 h-[2px] bg-[#38BDF8]"
                />
              )}
              <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span className="mt-1 text-[11px] font-medium leading-none whitespace-nowrap">
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
