import { Spinner } from '@agiworkforce/ui';
import { RouteLoading } from '@shared/components/RouteLoading';
import './upgrade-welcome.css';

/**
 * The checkout return's server wait, drawn as the welcome's own shell: the
 * spinner sits in the mark's slot, so it stays put while the page streams in
 * and hands over to the welcome without a blank frame. The wait is announced
 * by the shared route loading component, kept off screen so the shell is the
 * only thing painted.
 */
export default function BillingLoading() {
  return (
    <main id="main-content" data-design="agi" className="uw" data-phase="loading">
      <div className="uw-column">
        <div className="uw-hero">
          <div className="uw-mark-slot">
            <Spinner className="uw-mark-spinner" aria-hidden="true" />
          </div>
          <div className="sr-only">
            <RouteLoading label="Loading your billing details" inline />
          </div>
        </div>
      </div>
    </main>
  );
}
