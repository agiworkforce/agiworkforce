import { Spinner } from '@agiworkforce/ui';
import './upgrade-welcome.css';

/**
 * The checkout return's server wait, drawn as the welcome's own shell: the
 * spinner sits in the mark's slot, so it stays put while the page streams in
 * and hands over to the welcome without a blank frame.
 */
export default function BillingLoading() {
  return (
    <main id="main-content" data-design="agi" className="uw" data-phase="loading">
      <div className="uw-column">
        <div className="uw-hero">
          <div className="uw-mark-slot">
            <Spinner className="uw-mark-spinner" aria-label="Loading your billing details" />
          </div>
        </div>
      </div>
    </main>
  );
}
