import { enterpriseSsoReleased } from '@agiworkforce/types';

/** The line under Identity in the workspace console, and in the picture of it on the public site. */
export function workspaceIdentityHint(released: boolean = enterpriseSsoReleased()): string {
  return released ? 'SSO, domains, SCIM provisioning' : 'Domains, SCIM provisioning';
}
