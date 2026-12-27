'use client';

import { GitBranch, Monitor, type Icon } from '@agiworkforce/icons';
import {
  LOCAL_PLACEMENTS,
  LOCAL_PLACEMENT_HEADING,
  LOCAL_PLACEMENT_HINTS,
  LOCAL_PLACEMENT_LABELS,
  type LocalPlacement,
} from '../local-code';
import { CodePermissionMenu } from './CodePermissionMenu';

const PLACEMENT_GLYPH: Record<LocalPlacement, Icon> = {
  local: Monitor,
  worktree: GitBranch,
  'worktree-with-changes': GitBranch,
};

/** The folder itself, or a worktree of it. */
export function PlacementChoice({
  placement,
  disabled,
  onChange,
}: {
  placement: LocalPlacement;
  disabled: boolean;
  onChange: (placement: LocalPlacement) => void;
}) {
  return (
    <CodePermissionMenu
      place
      heading={LOCAL_PLACEMENT_HEADING}
      rows={LOCAL_PLACEMENTS.map((choice) => ({
        value: choice,
        label: LOCAL_PLACEMENT_LABELS[choice],
        hint: LOCAL_PLACEMENT_HINTS[choice],
        icon: PLACEMENT_GLYPH[choice],
      }))}
      value={placement}
      name={`${LOCAL_PLACEMENT_HEADING}: ${LOCAL_PLACEMENT_LABELS[placement]}`}
      disabled={disabled}
      onChange={onChange}
    />
  );
}
