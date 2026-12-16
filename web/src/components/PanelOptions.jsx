import { ChevronDown } from 'lucide-react';
import { DevicePicker } from '@/components/DevicePicker';
import { FINISHES, METERS, selectFinish, selectMeter, useFinish, useMeter } from '@/lib/panel';

const VIEWS = [
  { key: 'now', label: 'Now playing' },
  { key: 'library', label: 'Library' },
];

function Toggles({ label, options, value, onSelect }) {
  return (
    <div role="group" aria-label={label} className="hifi-option">
      <span className="hifi-option-label">{label}</span>
      <div className="hifi-toggles">
        {options.map((o) => (
          <button key={o.key} type="button" aria-pressed={o.key === value} onClick={() => onSelect(o.key)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

// The row of buttons along the bottom of the panel, the same in both views.
export function PanelOptions({ expanded, onExpand, renderers, rendererUdn, rendererName, onRendererChange, onManageDevices }) {
  const finish = useFinish();
  const meter = useMeter();

  return (
    <div className="hifi-options">
      <Toggles
        label="View"
        options={VIEWS}
        value={expanded ? 'now' : 'library'}
        onSelect={(key) => onExpand(key === 'now')}
      />
      <Toggles label="Finish" options={FINISHES} value={finish} onSelect={selectFinish} />
      <Toggles label="Meters" options={METERS} value={meter} onSelect={selectMeter} />
      <div className="hifi-option hifi-player-option">
        <span className="hifi-option-label">Player</span>
        <DevicePicker
          devices={renderers}
          selectedUdn={rendererUdn}
          onSelect={onRendererChange}
          onManage={onManageDevices}
          emptyText="No players found"
          side="top"
          align="end"
        >
          <button type="button" className="hifi-menu-button">
            <span className="truncate">{rendererName ?? 'No player'}</span>
            <ChevronDown className="size-3 shrink-0" />
          </button>
        </DevicePicker>
      </div>
    </div>
  );
}
