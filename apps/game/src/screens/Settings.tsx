import type { Settings as SettingsValue } from "../game/settings.js";
import { t } from "../i18n/index.js";

const ROWS: { key: keyof SettingsValue; label: Parameters<typeof t>[0] }[] = [
  { key: "sfx", label: "soundEffects" },
  { key: "music", label: "music" },
  { key: "vibration", label: "haptics" },
  { key: "reduceMotion", label: "reduceMotion" },
  { key: "highContrast", label: "highContrast" },
];

export function Settings(props: {
  settings: SettingsValue;
  onChange: (next: SettingsValue) => void;
  onClose: () => void;
}) {
  return (
    <section className="panel settings-panel" role="dialog" aria-label={t("settings")}>
      <h2>{t("settings")}</h2>
      <ul className="settings-list">
        {ROWS.map((row) => {
          const on = props.settings[row.key];
          return (
            <li key={row.key}>
              <span id={`setting-${row.key}`}>{t(row.label)}</span>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-labelledby={`setting-${row.key}`}
                className={`switch${on ? " on" : ""}`}
                onClick={() => props.onChange({ ...props.settings, [row.key]: !on })}
              >
                <span className="switch-knob" />
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" className="primary-btn" onClick={props.onClose} autoFocus>
        {t("done")}
      </button>
    </section>
  );
}
