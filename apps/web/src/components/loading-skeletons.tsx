import { Skeleton } from "@fairhour/ui";
import type { ReactNode } from "react";

function ListRows({ rows }: { readonly rows: number }) {
  return (
    <ul aria-hidden="true" className="divide-y rounded-md border border-border">
      {Array.from({ length: rows }, (_, index) => (
        <li key={index} className="flex flex-wrap items-start justify-between gap-3 p-3">
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-40 max-w-full" />
            <Skeleton className="h-3 w-56 max-w-full" />
            <Skeleton className="h-3 w-24 max-w-full" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-8 w-16" />
            <Skeleton className="h-8 w-16" />
          </div>
        </li>
      ))}
    </ul>
  );
}

function CardRows({ rows }: { readonly rows: number }) {
  return (
    <ul aria-hidden="true" className="space-y-3">
      {Array.from({ length: rows }, (_, index) => (
        <li key={index} className="space-y-3 rounded-lg border border-border bg-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-48 max-w-full" />
              <Skeleton className="h-3 w-64 max-w-full" />
              <Skeleton className="h-3 w-32 max-w-full" />
            </div>
            <div className="flex gap-2">
              <Skeleton className="h-8 w-16" />
              <Skeleton className="h-8 w-16" />
            </div>
          </div>
          <Skeleton className="h-3 w-40 max-w-full" />
        </li>
      ))}
    </ul>
  );
}

export interface ListSkeletonProps {
  readonly label: string;
  readonly rows?: number;
}

/** A skeleton with the height of a row list, plus a screen-reader loading status. */
export function ListSkeleton({ label, rows = 4 }: ListSkeletonProps) {
  return (
    <div role="status">
      <span className="sr-only">{label}</span>
      <ListRows rows={rows} />
    </div>
  );
}

/** A skeleton with the height of a card list, plus a screen-reader loading status. */
export function CardListSkeleton({ label, rows = 3 }: ListSkeletonProps) {
  return (
    <div role="status">
      <span className="sr-only">{label}</span>
      <CardRows rows={rows} />
    </div>
  );
}

export interface FormSkeletonProps {
  readonly label: string;
  readonly fields?: number;
}

/** A skeleton shaped like a small form, plus a screen-reader loading status. */
export function FormSkeleton({ label, fields = 3 }: FormSkeletonProps) {
  return (
    <div role="status" className="space-y-4">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="space-y-4">
        {Array.from({ length: fields }, (_, index) => (
          <div key={index} className="space-y-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-10 w-full max-w-md" />
          </div>
        ))}
        <Skeleton className="h-10 w-28" />
      </div>
    </div>
  );
}

export interface PageSkeletonProps {
  readonly label: string;
  readonly rows?: number;
  readonly action?: boolean;
  readonly children?: ReactNode;
}

/** The fallback layout for a route segment: heading, optional action and content placeholders. */
export function PageSkeleton({ label, rows = 4, action = true, children }: PageSkeletonProps) {
  return (
    <div role="status" className="space-y-6">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-8 w-48 max-w-full" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        {action ? <Skeleton className="h-10 w-28" /> : null}
      </div>
      <div aria-hidden="true">{children ?? <ListRows rows={rows} />}</div>
    </div>
  );
}
