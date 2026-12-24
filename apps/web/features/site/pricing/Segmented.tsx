'use client';

export interface Segment<Value extends string> {
  value: Value;
  label: string;
  controls?: string;
}

/** A few choices on one track, each a button that says whether it is pressed. */
export function Segmented<Value extends string>({
  label,
  segments,
  value,
  onChange,
  part,
}: {
  label: string;
  segments: readonly Segment<Value>[];
  value: Value;
  onChange: (value: Value) => void;
  part?: string;
}) {
  return (
    <div className="s-seg" role="group" aria-label={label} data-part={part}>
      {segments.map((segment) => (
        <button
          key={segment.value}
          type="button"
          className="s-seg-item"
          aria-pressed={segment.value === value}
          aria-controls={segment.controls}
          onClick={() => onChange(segment.value)}
        >
          {segment.label}
        </button>
      ))}
    </div>
  );
}
