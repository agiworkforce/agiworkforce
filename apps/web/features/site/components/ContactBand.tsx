import { AgiMark } from '@shared/components/agi/AgiMark';
import { UnlessEmbedded } from '@shared/components/layout/EmbeddedPage';
import { ContactField } from './ContactField';
import styles from './contact-band.module.css';

/** The last word of a public page, on the same dark ground as the footer beneath it. */
export function ContactBand() {
  return (
    <UnlessEmbedded>
      <section
        className={`s-coal ${styles['band']}`}
        data-site="part"
        aria-labelledby="site-contact-title"
      >
        <div className={`s-wrap ${styles['inner']}`}>
          <div className={styles['words']}>
            <h2 className="s-h1" id="site-contact-title">
              One AI workspace for your whole company
            </h2>
            <p className="s-lead">
              Leave your email and a person will write back about seats, security review, contract
              terms and the models your team needs.
            </p>
            <ContactField action="Contact sales" />
          </div>
          <div className={styles['figure']} aria-hidden="true">
            <AgiMark />
          </div>
        </div>
      </section>
    </UnlessEmbedded>
  );
}
