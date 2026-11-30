import type { HTMLAttributes } from "react";

import { cn } from "../lib/utils";

/** A placeholder block shown while content loads. Decorative, so hidden from assistive tech. */
function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn("animate-pulse rounded-md bg-muted", className)}
      {...props}
    />
  );
}

export { Skeleton };
