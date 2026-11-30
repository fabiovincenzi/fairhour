import * as React from "react";

interface DurationTextProps extends Omit<React.HTMLAttributes<HTMLTimeElement>, "children"> {
  /** The duration to show, in seconds. The component formats it and does no rounding. */
  readonly seconds: bigint;
  /** Show the seconds part (`1:30:00`) instead of hours and minutes only (`1:30`). */
  readonly showSeconds?: boolean;
}

/**
 * Formats a whole number of seconds as a clock duration (`H:MM`, or `H:MM:SS` with
 * {@link DurationTextProps.showSeconds}). It is a formatting-only component: it never computes a
 * total or applies duration rounding, and carries no locale-specific words.
 */
export function formatClockDuration(seconds: bigint, showSeconds = false): string {
  const negative = seconds < 0n;
  const absolute = negative ? -seconds : seconds;
  const hours = absolute / 3600n;
  const minutes = (absolute % 3600n) / 60n;
  const remainder = absolute % 60n;
  const pad = (value: bigint): string => value.toString().padStart(2, "0");
  const clock = showSeconds
    ? `${hours.toString()}:${pad(minutes)}:${pad(remainder)}`
    : `${hours.toString()}:${pad(minutes)}`;
  return negative ? `-${clock}` : clock;
}

const DurationText = React.forwardRef<HTMLTimeElement, DurationTextProps>(
  ({ seconds, showSeconds = false, ...props }, ref) => {
    const negative = seconds < 0n;
    const absolute = negative ? -seconds : seconds;
    return (
      <time ref={ref} dateTime={`${negative ? "-" : ""}PT${absolute.toString()}S`} {...props}>
        {formatClockDuration(seconds, showSeconds)}
      </time>
    );
  },
);
DurationText.displayName = "DurationText";

export { DurationText };
export type { DurationTextProps };
