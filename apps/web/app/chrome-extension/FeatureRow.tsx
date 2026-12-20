import Image, { type StaticImageData } from 'next/image';
import { Reveal } from '@/features/marketing/components/Reveal';
import styles from './chrome-extension.module.css';

export interface FeatureRowItem {
  meta: string;
  title: string;
  body: string;
  image: { src: StaticImageData; alt: string };
}

export function FeatureRow({ item, flipped }: { item: FeatureRowItem; flipped: boolean }) {
  return (
    <Reveal
      as="article"
      className={flipped ? `${styles['row']} ${styles['rowFlipped']}` : styles['row']}
    >
      <div className={styles['rowCopy']}>
        <p className={styles['rowMeta']}>{item.meta}</p>
        <h3 className={styles['rowTitle']}>{item.title}</h3>
        <p className={styles['rowBody']}>{item.body}</p>
      </div>
      <figure className={styles['rowMedia']}>
        <Image
          src={item.image.src}
          alt={item.image.alt}
          sizes="(max-width: 719px) 270vw, (min-width: 960px) 60vw, calc(100vw - 2rem)"
          className={styles['rowImage']}
        />
      </figure>
    </Reveal>
  );
}
