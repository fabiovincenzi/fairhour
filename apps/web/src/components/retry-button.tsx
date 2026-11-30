"use client";

export function RetryButton({ label }: { readonly label: string }) {
  return (
    <button
      type="button"
      className="mt-6 inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
      onClick={() => {
        window.location.reload();
      }}
    >
      {label}
    </button>
  );
}
