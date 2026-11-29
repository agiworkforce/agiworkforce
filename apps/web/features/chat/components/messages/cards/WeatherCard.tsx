import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudHail,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Moon,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import {
  weatherSourceSegments,
  weatherTemperatureLine,
  type WeatherCardView,
  type WeatherIconKey,
} from '@agiworkforce/types';
import { cn } from '@shared/lib/utils';

export const WEATHER_ICONS: Readonly<Record<WeatherIconKey, LucideIcon>> = {
  clear: Sun,
  'clear-night': Moon,
  'partly-cloudy': CloudSun,
  'partly-cloudy-night': CloudMoon,
  cloudy: Cloud,
  fog: CloudFog,
  drizzle: CloudDrizzle,
  rain: CloudRain,
  snow: CloudSnow,
  thunderstorm: CloudLightning,
  hail: CloudHail,
};

export const WEATHER_HOURLY_LABEL = 'Hourly forecast';
export const WEATHER_DAYS_LABEL = 'Other days';

const HOUR_COLUMNS = ['grid-cols-1', 'grid-cols-2', 'grid-cols-3', 'grid-cols-4', 'grid-cols-5'];

function WeatherIcon({ icon, className }: { icon: WeatherIconKey; className: string }) {
  const Icon = WEATHER_ICONS[icon];
  return (
    <Icon
      aria-hidden="true"
      data-weather-icon={icon}
      strokeWidth={1.75}
      className={cn('shrink-0 text-[color:var(--chat-text-primary)]', className)}
    />
  );
}

export function WeatherCard({ view }: { view: WeatherCardView }) {
  const temperatures = weatherTemperatureLine(view);
  return (
    <section
      aria-label={view.title}
      data-testid="weather-card"
      className="my-3 flex min-w-0 flex-col gap-3 text-[color:var(--chat-text-primary)]"
    >
      <h3 className="break-words text-lg font-semibold">{view.title}</h3>
      <div className="flex min-w-0 flex-col gap-4 rounded-2xl border border-[var(--chat-border-strong)] bg-[var(--chat-surface-elevated)] p-4">
        <p className="break-words text-base text-[color:var(--chat-text-secondary)]">
          {view.placeLine}
        </p>
        <div className="flex min-w-0 items-center gap-4">
          <WeatherIcon icon={view.icon} className="size-12" />
          <div className="min-w-0">
            {temperatures.primary ? (
              <p data-testid="weather-temperatures" className="text-3xl font-semibold tabular-nums">
                {temperatures.primary}
              </p>
            ) : null}
            <p className="break-words text-base">{view.conditions}</p>
            {temperatures.secondary ? (
              <p className="text-base tabular-nums text-[color:var(--chat-text-secondary)]">
                {temperatures.secondary}
              </p>
            ) : null}
          </div>
        </div>
        {view.now ? (
          <p data-testid="weather-now" className="break-words text-base">
            <span className="font-medium">Now</span>{' '}
            <span className="text-[color:var(--chat-text-secondary)]">{view.now}</span>
          </p>
        ) : null}
        {view.grid.length > 0 ? (
          <dl data-testid="weather-facts" className="grid grid-cols-2 gap-x-4 gap-y-3">
            {view.grid.map((fact) => (
              <div key={fact.label} className="min-w-0">
                <dt className="text-sm text-[color:var(--chat-text-secondary)]">{fact.label}</dt>
                <dd className="break-words text-base font-medium tabular-nums">{fact.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {view.hours.length > 0 ? (
          <ol
            aria-label={WEATHER_HOURLY_LABEL}
            data-testid="weather-hours"
            className={cn(
              'grid gap-2 border-t border-[var(--chat-border)] pt-4',
              HOUR_COLUMNS[Math.min(view.hours.length, HOUR_COLUMNS.length) - 1],
            )}
          >
            {view.hours.map((hour, index) => (
              <li
                key={`${index}-${hour.time}`}
                className="flex min-w-0 flex-col items-center gap-1.5"
              >
                <span className="text-sm text-[color:var(--chat-text-secondary)]">{hour.time}</span>
                <WeatherIcon icon={hour.icon} className="size-6" />
                <span className="sr-only">{hour.conditions}</span>
                <span className="text-base font-medium tabular-nums">{hour.temperature}</span>
              </li>
            ))}
          </ol>
        ) : null}
        {view.days.length > 0 ? (
          <ul
            aria-label={WEATHER_DAYS_LABEL}
            data-testid="weather-days"
            className="flex flex-col border-t border-[var(--chat-border)] pt-2"
          >
            {view.days.map((day, index) => (
              <li
                key={`${index}-${day.label}`}
                className="grid grid-cols-[6rem_minmax(0,1fr)_auto] items-center gap-3 py-2"
              >
                <span className="text-base font-medium">{day.label}</span>
                <span className="flex min-w-0 items-center gap-2">
                  <WeatherIcon icon={day.icon} className="size-5" />
                  <span className="min-w-0 break-words text-base text-[color:var(--chat-text-secondary)]">
                    {day.conditions}
                  </span>
                </span>
                <span className="text-base tabular-nums">
                  {day.high}{' '}
                  <span className="text-[color:var(--chat-text-secondary)]">/ {day.low}</span>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <p className="text-sm text-[color:var(--chat-text-secondary)]">
        {weatherSourceSegments(view.source).map((segment, index) =>
          segment.url ? (
            <a
              key={`${index}-${segment.url}`}
              href={segment.url}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2"
            >
              {segment.text}
            </a>
          ) : (
            <span key={`${index}-text`}>{segment.text}</span>
          ),
        )}
      </p>
    </section>
  );
}
