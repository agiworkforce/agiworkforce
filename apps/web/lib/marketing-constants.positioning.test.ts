import { describe, expect, it } from 'vitest';

import {
  MARKETING,
  POSITIONING,
  RELEASED_SURFACES,
  SURFACE_STATUS,
  UNRELEASED_SURFACES,
} from './marketing-constants';

/**
 * WEB-POSITIONING-OVERCLAIMS-01: the lines the product shows say no more than the evidence in
 * docs/marketing/positioning.md. No local-model turn has run on a released surface, Free Auto
 * routing has never been driven, and two of the six surfaces read Coming soon.
 */
describe('the positioning lines in marketing-constants', () => {
  it('does not promise a local or own-key run from the CLI in the wedge', () => {
    expect(POSITIONING.wedge).not.toMatch(/local|byok|cli/iu);
  });

  it('does not claim local-first or multi-provider routing in the tagline', () => {
    expect(MARKETING.tagline).not.toMatch(/local-first|byok|routing|multi-provider/iu);
  });

  it('shows the platforms that are available, not the six the product is built for', () => {
    expect(MARKETING.surfaces.display).toBe(`${RELEASED_SURFACES.length}`);
    // The built-for count and the shown count differ for exactly as long as a surface reads Coming soon.
    expect(MARKETING.surfaces.count - Number(MARKETING.surfaces.display)).toBe(
      UNRELEASED_SURFACES.length,
    );
    expect(MARKETING.surfaces.label).toMatch(/available/iu);
    expect(RELEASED_SURFACES.every((surface) => SURFACE_STATUS[surface] === 'Available now')).toBe(
      true,
    );
  });
});
