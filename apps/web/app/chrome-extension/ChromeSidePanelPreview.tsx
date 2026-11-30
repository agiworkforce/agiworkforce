import Image from 'next/image';
import chromeSidePanel from '@agiworkforce/design-tokens/chrome-side-panel.webp';
import styles from './chrome-extension.module.css';

export function ChromeSidePanelPreview() {
  return (
    <figure className={styles['preview']} aria-labelledby="chrome-extension-preview-caption">
      <Image
        src={chromeSidePanel}
        alt="Chrome shows a travel policy on the left and the pinned AGI Extension answering from it in the native side panel on the right."
        width={2560}
        height={1600}
        sizes="(max-width: 1280px) calc(100vw - 2rem), 1280px"
        className={styles['previewImage']}
      />
      <figcaption id="chrome-extension-preview-caption" className={styles['caption']}>
        A 1280 × 800 Chrome window with AGI open in a 360 px side panel
      </figcaption>
    </figure>
  );
}
