import * as LabelPrimitive from "@radix-ui/react-label";
import * as React from "react";

import { cn } from "../lib/utils";

interface FieldControlProps {
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean | "true" | "false";
  "aria-required"?: boolean | "true" | "false";
}

interface FormFieldProps {
  /** The control to label. It receives the generated (or given) id and the `aria-*` attributes. */
  readonly children: React.ReactElement<FieldControlProps>;
  /** The visible label. A translated string or node, passed by the caller. */
  readonly label: React.ReactNode;
  readonly description?: React.ReactNode;
  readonly error?: string;
  readonly required?: boolean;
  /** Override the generated id, for example to link two fields. */
  readonly id?: string;
  readonly className?: string;
}

/**
 * Label, description and error message wired to the control with `htmlFor`, `aria-describedby`,
 * `aria-invalid` and `aria-required`. The copy is always passed in by the caller.
 */
function FormField({
  children,
  label,
  description,
  error,
  required = false,
  id,
  className,
}: FormFieldProps) {
  const generatedId = React.useId();
  const controlId = id ?? generatedId;
  const descriptionId = `${controlId}-description`;
  const errorId = `${controlId}-error`;

  const describedBy = [description ? descriptionId : undefined, error ? errorId : undefined]
    .filter((value): value is string => value !== undefined)
    .join(" ");

  const controlProps: FieldControlProps = {
    id: controlId,
    ...(describedBy ? { "aria-describedby": describedBy } : {}),
    ...(error ? { "aria-invalid": true } : {}),
    ...(required ? { "aria-required": true } : {}),
  };

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <LabelPrimitive.Root htmlFor={controlId} className="text-sm font-medium text-foreground">
        {label}
      </LabelPrimitive.Root>
      {React.cloneElement(children, controlProps)}
      {description ? (
        <p id={descriptionId} className="text-sm text-muted-foreground">
          {description}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export { FormField };
export type { FormFieldProps };
