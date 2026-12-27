import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const downloads = mkdtempSync(path.join(os.tmpdir(), 'agi-downloads-'));
const notifications: Array<{ title: string; body: string; click?: () => void }> = [];
const showItemInFolder = vi.fn();

vi.mock('electron', () => ({
  app: { getPath: (name: string) => (name === 'downloads' ? downloads : '/nowhere') },
  shell: { showItemInFolder: (file: string) => showItemInFolder(file) },
  Notification: Object.assign(
    function Notification(options: { title: string; body: string }) {
      const shown: (typeof notifications)[number] = { ...options };
      return {
        on: (_event: string, listener: () => void) => {
          shown.click = listener;
        },
        show: () => notifications.push(shown),
      };
    },
    { isSupported: () => true },
  ),
}));

const { askWhereToSave, followDownloadChoice } = await import('../appDownloads');

class FakeDownload extends EventEmitter {
  savePath = '';
  cancelled = false;
  constructor(
    private readonly name: string,
    private readonly initiator = 'https://agiworkforce.com',
  ) {
    super();
  }
  getFilename = () => this.name;
  getURL = () => `blob:https://agiworkforce.com/${this.name}`;
  getInitiatorOrigin = () => this.initiator;
  setSavePath = (file: string) => {
    this.savePath = file;
  };
  cancel = () => {
    this.cancelled = true;
    this.emit('done', {}, 'cancelled');
  };
}

const started: FakeDownload[] = [];
let choice = { ask: false, folder: '' };
const session = new EventEmitter();
followDownloadChoice(session as unknown as Electron.Session, () => choice);

function start(name: string, initiator?: string): FakeDownload {
  const item = new FakeDownload(name, initiator);
  started.push(item);
  session.emit('will-download', {}, item, {});
  return item;
}

describe('downloads from the app windows', () => {
  beforeEach(() => {
    choice = { ask: false, folder: '' };
    for (const item of started.splice(0)) item.emit('done', {}, 'cancelled');
    notifications.length = 0;
    showItemInFolder.mockClear();
    for (const entry of readdirSync(downloads)) {
      rmSync(path.join(downloads, entry), { recursive: true });
    }
  });

  it('leaves the save panel to the system while asking is on', () => {
    choice = { ask: true, folder: downloads };

    expect(start('report.pdf').savePath).toBe('');
  });

  it('saves in Downloads, or in the chosen folder, without asking', () => {
    expect(start('report.pdf').savePath).toBe(path.join(downloads, 'report.pdf'));

    const chosen = path.join(downloads, 'Work');
    mkdirSync(chosen);
    choice = { ask: false, folder: chosen };
    expect(start('notes.pdf').savePath).toBe(path.join(chosen, 'notes.pdf'));
  });

  it('numbers a name that exists, as a file, a link to nothing or another download under way', () => {
    writeFileSync(path.join(downloads, 'report.pdf'), 'mine');
    symlinkSync('/nowhere/gone', path.join(downloads, 'report (1).pdf'));

    const first = start('report.pdf');
    const second = start('report.pdf');

    expect(first.savePath).toBe(path.join(downloads, 'report (2).pdf'));
    expect(second.savePath).toBe(path.join(downloads, 'report (3).pdf'));
    first.emit('done', {}, 'cancelled');
    expect(start('report.pdf').savePath).toBe(path.join(downloads, 'report (2).pdf'));
  });

  it.each(['../../escape.sh', '..', ''])('keeps a file named %j inside the folder', (name) => {
    expect(path.dirname(start(name).savePath)).toBe(downloads);
  });

  it('asks when the chosen folder is gone', () => {
    choice = { ask: false, folder: path.join(downloads, 'unplugged') };

    expect(start('report.pdf').savePath).toBe('');
  });

  it('asks for a file a person chose to save as, which no page started', () => {
    expect(start('cat.png', '').savePath).toBe('');
  });

  it('asks once for a picture saved with Save Image As, also when the page starts it', () => {
    askWhereToSave('blob:https://agiworkforce.com/chart.png');
    expect(start('chart.png').savePath).toBe('');
    expect(start('chart.png').savePath).toBe(path.join(downloads, 'chart.png'));
  });

  it('says where the file went and shows it when that is clicked', () => {
    const item = start('report.pdf');
    item.emit('done', {}, 'completed');

    expect(notifications).toHaveLength(1);
    expect(notifications[0]?.body).toContain('report.pdf');
    expect(notifications[0]?.body).toContain(path.basename(downloads));
    notifications[0]?.click?.();
    expect(showItemInFolder).toHaveBeenCalledWith(item.savePath);
  });

  it('gives up on a download that was cut off, and says so once', () => {
    const item = start('report.pdf');

    item.emit('updated', {}, 'interrupted');

    expect(item.cancelled).toBe(true);
    expect(notifications.map((entry) => entry.title)).toEqual(['Download failed']);
  });
});
