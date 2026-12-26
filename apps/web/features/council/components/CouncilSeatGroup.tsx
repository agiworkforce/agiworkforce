'use client';

import {
  COUNCIL_CUSTOM_ROLE,
  COUNCIL_LIMITS,
  type CouncilConfig,
  type CouncilFunction,
  type CouncilResolvedSeat,
  type CouncilRole,
  type CouncilSeat,
} from '@agiworkforce/cloud-contracts';
import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  useUiTranslation,
} from '@agiworkforce/ui';
import { Plus, TriangleAlert, X } from '@agiworkforce/icons';

import {
  addSeat,
  canAddSeat,
  canRemoveSeat,
  removeSeat,
  rolesFor,
  seatMaximum,
  seatsOf,
  updateSeat,
  type CouncilBounds,
} from '../lib/council-config';
import { FUNCTION_DUTY, FUNCTION_NAME, roleName, say } from '../lib/council-copy';
import { textDirection } from '../lib/text-direction';
import { CouncilModelPicker, type CouncilModelChoices } from './CouncilModelPicker';

interface SeatGroupProps {
  fn: CouncilFunction;
  config: CouncilConfig;
  roles: readonly CouncilRole[];
  bounds: CouncilBounds;
  resolved: ReadonlyMap<string, CouncilResolvedSeat>;
  choices: CouncilModelChoices;
  /** Seats whose missing name should be pointed at now. */
  flagged: ReadonlySet<string>;
  onChange: (config: CouncilConfig) => void;
}

function SeatIssue({
  seat,
  resolved,
  onUse,
}: {
  seat: CouncilSeat;
  resolved: CouncilResolvedSeat | undefined;
  onUse: (model: string) => void;
}) {
  const { t } = useUiTranslation('chat');
  const issue = resolved?.issue;
  if (!issue || (seat.model !== null && resolved.model !== null && resolved.model !== seat.model)) {
    return null;
  }
  const { suggestedModel, suggestedModelName } = issue;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2 pb-2 text-xs text-warning-text">
      <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1 basis-40">{issue.message}</span>
      {suggestedModel && suggestedModelName ? (
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => onUse(suggestedModel)}
          className="max-w-full pointer-coarse:min-h-11"
        >
          <span className="truncate">
            {t('council.seat.useSuggested', 'Use {{model}}', { model: suggestedModelName })}
          </span>
        </Button>
      ) : null}
    </div>
  );
}

function SeatRow({
  seat,
  name,
  ...props
}: Omit<SeatGroupProps, 'fn'> & { seat: CouncilSeat; name: string }) {
  const { t } = useUiTranslation('chat');
  const { config, roles, resolved, choices, flagged, onChange } = props;
  const options = rolesFor(seat.function, roles);
  const removable = canRemoveSeat(config, seat.function);
  const custom = seat.role === COUNCIL_CUSTOM_ROLE;
  const nameMissing = flagged.has(seat.id);
  const change = (patch: Parameters<typeof updateSeat>[2]) =>
    onChange(updateSeat(config, seat.id, patch));

  return (
    <li data-testid="council-seat" data-seat={seat.id}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-1 py-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.25rem]">
        {options.length > 1 ? (
          <Select
            dir={textDirection()}
            value={seat.role}
            onValueChange={(role) => change({ role })}
          >
            <SelectTrigger
              aria-label={t('council.seat.role', 'Role')}
              className="h-9 min-w-0 border-0 bg-transparent px-2 hover:bg-muted/60 focus:ring-offset-0 pointer-coarse:min-h-11"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {options.map((role) => (
                <SelectItem key={role.id} value={role.id} className="pointer-coarse:min-h-11">
                  {roleName(t, role.id, role.label)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <span className="min-w-0 truncate px-2 text-sm">{name}</span>
        )}
        <div className="col-span-2 row-start-2 min-w-0 sm:col-span-1 sm:row-start-auto">
          <CouncilModelPicker
            seat={seat}
            resolved={resolved.get(seat.id)}
            seatName={name}
            choices={choices}
            onSelect={(model) => change({ model })}
          />
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled={!removable}
          onClick={() => onChange(removeSeat(config, seat.id))}
          aria-label={t('council.seat.remove', 'Remove {{seat}}', { seat: name })}
          className="col-start-2 row-start-1 h-9 w-9 text-muted-foreground disabled:invisible sm:col-start-auto sm:row-start-auto pointer-coarse:h-11 pointer-coarse:w-11"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
      <SeatIssue
        seat={seat}
        resolved={resolved.get(seat.id)}
        onUse={(model) => change({ model })}
      />
      {custom ? (
        <div className="space-y-2 px-2 pb-3">
          <Input
            value={seat.name ?? ''}
            maxLength={COUNCIL_LIMITS.maxSeatNameChars}
            onChange={(event) => change({ name: event.target.value })}
            placeholder={t('council.seat.namePlaceholder', 'Role name, such as Contract lawyer')}
            aria-label={t('council.seat.name', 'Role name')}
            aria-invalid={nameMissing}
            {...(nameMissing ? { 'aria-describedby': `${seat.id}-name-missing` } : {})}
          />
          {nameMissing ? (
            <p id={`${seat.id}-name-missing`} className="text-xs text-danger-text">
              {t('council.seat.nameMissing', 'Name this role.')}
            </p>
          ) : null}
          <Textarea
            value={seat.instructions ?? ''}
            maxLength={COUNCIL_LIMITS.maxSeatInstructionsChars}
            rows={3}
            onChange={(event) => change({ instructions: event.target.value })}
            placeholder={t(
              'council.seat.instructionsPlaceholder',
              'What this role should look at, and what it should leave to others',
            )}
            aria-label={t('council.seat.instructions', 'Instructions for this role')}
          />
        </div>
      ) : null}
    </li>
  );
}

/** One function of the council with its seats, and the way to add another. */
export function CouncilSeatGroup({ fn, ...props }: SeatGroupProps) {
  const { t } = useUiTranslation('chat');
  const { config, roles, bounds, onChange } = props;
  const seats = seatsOf(config, fn);
  const single = seatMaximum(fn, bounds) === 1;
  const title = say(t, FUNCTION_NAME[fn]);
  const nameOf = (seat: CouncilSeat) => {
    const role = roles.find((candidate) => candidate.id === seat.role);
    return seat.name?.trim() || roleName(t, seat.role, role?.label ?? title);
  };
  const only = seats[0];

  return (
    <section aria-label={title} data-testid={`council-group-${fn}`} className="py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1 basis-48 px-2">
          <h4 className="text-sm font-medium text-foreground">{title}</h4>
          <p className="text-xs text-muted-foreground">{say(t, FUNCTION_DUTY[fn])}</p>
        </div>
        {single ? null : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!canAddSeat(config, fn, bounds)}
            onClick={() => onChange(addSeat(config, fn, roles, bounds))}
            aria-label={t('council.seat.addTo', 'Add to {{group}}', { group: title })}
            className="pointer-coarse:min-h-11"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('council.seat.add', 'Add')}
          </Button>
        )}
        {single && only ? (
          <div className="min-w-0 basis-full sm:basis-64">
            <CouncilModelPicker
              seat={only}
              resolved={props.resolved.get(only.id)}
              seatName={title}
              choices={props.choices}
              onSelect={(model) => onChange(updateSeat(config, only.id, { model }))}
            />
          </div>
        ) : null}
      </div>
      {single && only ? (
        <SeatIssue
          seat={only}
          resolved={props.resolved.get(only.id)}
          onUse={(model) => onChange(updateSeat(config, only.id, { model }))}
        />
      ) : null}
      {!single && seats.length > 0 ? (
        <ul className="mt-1">
          {seats.map((seat) => (
            <SeatRow key={seat.id} {...props} seat={seat} name={nameOf(seat)} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}
