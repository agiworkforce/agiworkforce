/* eslint-disable @typescript-eslint/no-require-imports */
import fs from 'fs';
import path from 'path';
import { agiEntryRadii, agiMobileEntryColors } from '@agiworkforce/design-tokens';

interface StyleItem {
  $: { name: string };
  _: string;
}
interface Styles {
  resources: { style?: Array<{ $: { name: string }; item?: StyleItem[] }> };
}

const { addDialogLook } = require('../native/android/withAGIDialogLook.cjs') as {
  addDialogLook: (styles: Styles) => Styles;
};

const DIALOG_DIR = path.join(__dirname, '..', 'native', 'android', 'dialog');
const read = (name: string) => fs.readFileSync(path.join(DIALOG_DIR, name), 'utf8');

describe('withAGIDialogLook', () => {
  it('gives the app theme one dialog look, however often it runs', () => {
    const styles: Styles = {
      resources: {
        style: [
          { $: { name: 'AppTheme' }, item: [{ $: { name: 'colorAccent' }, _: '@color/old' }] },
        ],
      },
    };
    const items = addDialogLook(addDialogLook(styles)).resources.style?.[0]?.item;

    expect(items?.map((item) => [item.$.name, item._])).toEqual([
      ['alertDialogTheme', '@style/AGIDialog'],
      ['android:windowTitleStyle', '@style/AGIDialogTitle'],
      ['colorAccent', '@color/agi_dialog_link'],
    ]);
  });

  it('refuses styles without the app theme instead of shipping the system look', () => {
    expect(() => addDialogLook({ resources: { style: [] } })).toThrow(/AppTheme/);
  });

  it.each([
    ['light', 'agi_dialog_colors.xml'],
    ['dark', 'agi_dialog_colors_night.xml'],
  ] as const)('draws the %s dialog in the colours of the entry card', (scheme, file) => {
    const { card, line, ink, text, link } = agiMobileEntryColors[scheme];
    const declared = [...read(file).matchAll(/name="agi_dialog_([a-z]+)">([^<]+)</g)].map(
      ([, name, value]) => [name, value],
    );

    expect(Object.fromEntries(declared)).toEqual({ card, line, ink, text, link });
    expect(read('agi_dialog_background.xml')).toContain(`android:radius="${agiEntryRadii.box}dp"`);
  });
});
