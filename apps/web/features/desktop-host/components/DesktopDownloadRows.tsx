import type { HostPreferences } from '@agiworkforce/local-runtime-contract';
import { Switch } from '@agiworkforce/ui';
import { DESKTOP_SETTINGS_BUTTON_CLASS, DesktopSettingsRow as Row } from './DesktopSettingsRow';

const ASK_LABEL = 'Ask where to save downloads';
const ASK_HINT = 'Choose a place for each file you download in this app.';
const FOLDER_LABEL = 'Download folder';
const DEFAULT_FOLDER = 'Downloads';
const CHOOSE_FOLDER = 'Choose folder';
const USE_DEFAULT_FOLDER = 'Use Downloads';
const PAUSE_LABEL = 'Pause updates on low-data networks';
const PAUSE_HINT =
  'New versions download later while this Mac uses Low Data Mode or a personal hotspot.';
/** Any value but an empty one opens the app's folder window; the page never names a folder. */
const OPEN_FOLDER_WINDOW = 'choose';

export function DesktopDownloadRows({
  preferences,
  write,
}: {
  preferences: Partial<HostPreferences>;
  write: (patch: Partial<HostPreferences>) => void;
}) {
  const { askWhereToSave, downloadFolder = '', pauseUpdatesOnLowData } = preferences;

  return (
    <>
      {askWhereToSave !== undefined && (
        <Row label={ASK_LABEL} hint={ASK_HINT}>
          <Switch
            checked={askWhereToSave}
            onCheckedChange={(checked) => write({ askWhereToSave: checked })}
            aria-label={ASK_LABEL}
          />
        </Row>
      )}
      {askWhereToSave === false && (
        <Row
          label={FOLDER_LABEL}
          hint={<span className="break-all">{downloadFolder || DEFAULT_FOLDER}</span>}
        >
          <span className="flex shrink-0 flex-wrap justify-end gap-2">
            {downloadFolder !== '' && (
              <button
                type="button"
                className={DESKTOP_SETTINGS_BUTTON_CLASS}
                onClick={() => write({ downloadFolder: '' })}
              >
                {USE_DEFAULT_FOLDER}
              </button>
            )}
            <button
              type="button"
              className={DESKTOP_SETTINGS_BUTTON_CLASS}
              onClick={() => write({ downloadFolder: OPEN_FOLDER_WINDOW })}
            >
              {CHOOSE_FOLDER}
            </button>
          </span>
        </Row>
      )}
      {pauseUpdatesOnLowData !== undefined && (
        <Row label={PAUSE_LABEL} hint={PAUSE_HINT}>
          <Switch
            checked={pauseUpdatesOnLowData}
            onCheckedChange={(checked) => write({ pauseUpdatesOnLowData: checked })}
            aria-label={PAUSE_LABEL}
          />
        </Row>
      )}
    </>
  );
}
