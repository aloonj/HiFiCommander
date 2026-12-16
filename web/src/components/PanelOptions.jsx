import { ChevronDown } from 'lucide-react';
import { DevicePicker } from '@/components/DevicePicker';
import { FINISHES, METERS, selectFinish, selectMeter, useFinish, useMeter } from '@/lib/panel';
import { cn } from '@/lib/utils';

const VIEWS = [
  { key: 'now', label: 'Now playing' },
  { key: 'library', label: 'Library' },
];
// More players than this won't fit as toggles; they go in a menu.
const MAX_PLAYER_TOGGLES = 3;

function Toggles({ label, options, value, onSelect, className }) {
  return (
    <div role="group" aria-label={label} className={cn('hifi-option', className)}>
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

// The row of toggles under the player, the same in both views.
export function PanelOptions({ expanded, onExpand, renderers, rendererUdn, rendererName, onRendererChange, onManageDevices }) {
  const finish = useFinish();
  const meter = useMeter();
  const players = renderers.filter((r) => r.online !== false || r.udn === rendererUdn);
  const asToggles = players.length <= MAX_PLAYER_TOGGLES;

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
      {asToggles && (
        <Toggles
          label="Player"
          className="hifi-players"
          options={players.map((r) => ({ key: r.udn, label: r.friendlyName }))}
          value={rendererUdn}
          onSelect={(udn) => udn !== rendererUdn && onRendererChange(udn)}
        />
      )}
      <div className={cn('hifi-option', asToggles && 'hifi-players-menu')}>
        <span className="hifi-option-label">Player</span>
        <DevicePicker
          devices={renderers}
          selectedUdn={rendererUdn}
          onSelect={onRendererChange}
          onManage={onManageDevices}
          emptyText="No players found"
          side="top"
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
