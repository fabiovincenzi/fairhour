export interface SourceLinkProps {
  /** Where the link points: the configured source of this running version. */
  readonly href: string;
  /** Visible label, translated by the caller so that the feature owns no copy. */
  readonly label: string;
}

/** The AGPL-3.0 section 13 source code link. */
export function SourceLink({ href, label }: SourceLinkProps) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      {label}
    </a>
  );
}
