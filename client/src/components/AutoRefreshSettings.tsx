import { useId, useState } from "react";
import {
  DEFAULT_AUTO_REFRESH,
  estimatedRefreshesPerDay,
  type AutoRefreshConfig,
} from "../lib/autoRefresh";

interface AutoRefreshSettingsProps {
  config: AutoRefreshConfig;
  onChange: (next: AutoRefreshConfig) => void;
}

/** Configures one screen's auto-refresh: a recurring active-window + interval schedule, plus any
 * number of one-off "refresh at HH:mm" times. Rendered once per screen in Access Control →
 * "Refresh schedules" (the admin portal). Filter changes on a screen never hit the server at all
 * once that screen's data is cached — this panel only controls how often the cached copy itself
 * gets refreshed. */
export function AutoRefreshSettings({ config, onChange }: AutoRefreshSettingsProps) {
  const perDay = estimatedRefreshesPerDay(config);
  const oneTimeTimes = config.oneTimeTimes ?? [];
  const [draftTime, setDraftTime] = useState("11:30");
  const idPrefix = useId();

  function addOneTimeTime() {
    if (!draftTime) return;
    const next = Array.from(new Set([...oneTimeTimes, draftTime])).sort();
    onChange({ ...config, oneTimeTimes: next });
  }
  function removeOneTimeTime(time: string) {
    onChange({ ...config, oneTimeTimes: oneTimeTimes.filter((t) => t !== time) });
  }

  return (
    <div className="auto-refresh">
      <label className="auto-refresh__toggle">
        <input
          type="checkbox"
          checked={config.enabled}
          onChange={(e) => onChange({ ...config, enabled: e.target.checked })}
        />
        Auto-refresh from DB
      </label>

      {config.enabled && (
        <div className="auto-refresh__fields">
          <div className="field" style={{ marginBottom: 6 }}>
            <label className="field__label" htmlFor={`${idPrefix}-from`}>Active from (UTC)</label>
            <input
              id={`${idPrefix}-from`}
              type="time"
              value={config.fromTime}
              onChange={(e) => onChange({ ...config, fromTime: e.target.value })}
            />
          </div>
          <div className="field" style={{ marginBottom: 6 }}>
            <label className="field__label" htmlFor={`${idPrefix}-to`}>Active to (UTC)</label>
            <input
              id={`${idPrefix}-to`}
              type="time"
              value={config.toTime}
              onChange={(e) => onChange({ ...config, toTime: e.target.value })}
            />
          </div>
          <div className="field" style={{ marginBottom: 6 }}>
            <label className="field__label" htmlFor={`${idPrefix}-interval`}>Every (minutes)</label>
            <input
              id={`${idPrefix}-interval`}
              type="number"
              min={1}
              max={480}
              value={config.intervalMinutes}
              onChange={(e) => onChange({ ...config, intervalMinutes: Math.max(1, Number(e.target.value) || 1) })}
            />
          </div>
          <p className="auto-refresh__estimate">
            ≈ {perDay} automatic refresh{perDay === 1 ? "" : "es"} / day — outside the active window, data only
            updates on manual Refresh (or a one-time time below).
          </p>
        </div>
      )}

      {!config.enabled && (
        <p className="auto-refresh__estimate">
          Recurring schedule off — data only updates on manual Refresh, or a one-time time below.
        </p>
      )}

      <p className="auto-refresh__subhead">One-time refresh times</p>
      {oneTimeTimes.length > 0 && (
        <ul className="auto-refresh__one-time-list">
          {oneTimeTimes.map((t) => (
            <li key={t} className="auto-refresh__one-time-row">
              <span className="mono">{t} UTC</span>
              <button type="button" className="btn btn--ghost" onClick={() => removeOneTimeTime(t)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="auto-refresh__one-time-add">
        <input
          type="time"
          aria-label="One-time refresh time (UTC)"
          value={draftTime}
          onChange={(e) => setDraftTime(e.target.value)}
        />
        <button type="button" className="btn" onClick={addOneTimeTime} disabled={!draftTime || oneTimeTimes.includes(draftTime)}>
          Add
        </button>
      </div>
      <p className="auto-refresh__estimate">
        Fires once on its scheduled minute (a few minutes' grace if the browser wasn't open right
        then), independent of the recurring schedule above.
      </p>

      <button type="button" className="btn" style={{ marginTop: 6 }} onClick={() => onChange({ ...DEFAULT_AUTO_REFRESH })}>
        Reset to defaults
      </button>
    </div>
  );
}
