import * as PopoverPrimitive from "@radix-ui/react-popover";
import { Command, useCommandState } from "cmdk";
import * as React from "react";

import { cn } from "../lib/utils";
import { Button } from "./button";
import { CheckIcon, ChevronDownIcon } from "./icons";

interface ComboboxOption {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
}

/**
 * An always-present disabled option keeps the listbox valid (it must own an option) while the
 * search matches nothing; cmdk's own empty slot renders with `role="presentation"`.
 */
function EmptyOption({ emptyText }: { readonly emptyText: string }) {
  const count = useCommandState((state) => state.filtered.count);
  if (count > 0) return null;
  return (
    <Command.Item
      value="__empty__"
      disabled
      forceMount
      aria-selected={false}
      className="px-2 py-6 text-center text-sm text-muted-foreground"
    >
      {emptyText}
    </Command.Item>
  );
}

interface ComboboxProps extends Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  "onChange" | "onSelect" | "value"
> {
  readonly options: readonly ComboboxOption[];
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onValueChange?: (value: string) => void;
  /** The trigger's text when no option is selected. */
  readonly placeholder: string;
  /** The search input's placeholder and accessible name. */
  readonly searchPlaceholder: string;
  /** Shown when the search matches no option. */
  readonly emptyText: string;
  readonly disabled?: boolean;
}

/** A searchable single-select built on a popover and cmdk. Every string is a prop. */
function Combobox({
  options,
  value,
  defaultValue = "",
  onValueChange,
  placeholder,
  searchPlaceholder,
  emptyText,
  disabled = false,
  className,
  ...props
}: ComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const [internalValue, setInternalValue] = React.useState(defaultValue);
  const selectedValue = value ?? internalValue;
  const selected = options.find((option) => option.value === selectedValue);

  function select(next: string) {
    if (value === undefined) setInternalValue(next);
    onValueChange?.(next);
    setOpen(false);
  }

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={open}
          disabled={disabled}
          className={cn("w-full justify-between font-normal", className)}
          {...props}
        >
          <span className={cn("truncate", !selected && "text-muted-foreground")}>
            {selected?.label ?? placeholder}
          </span>
          <ChevronDownIcon className="size-4 shrink-0 opacity-50" />
        </Button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          aria-label={searchPlaceholder}
          align="start"
          sideOffset={4}
          className="z-50 w-[var(--radix-popover-trigger-width)] rounded-md border border-border bg-popover p-0 text-popover-foreground shadow-md"
        >
          <Command label={searchPlaceholder}>
            <Command.Input
              placeholder={searchPlaceholder}
              className="flex h-10 w-full rounded-t-md border-b border-border bg-transparent px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            />
            <Command.List className="max-h-72 overflow-y-auto p-1">
              <EmptyOption emptyText={emptyText} />
              <Command.Group>
                {options.map((option) => (
                  <Command.Item
                    key={option.value}
                    value={option.value}
                    keywords={[option.label]}
                    {...(option.disabled ? { disabled: true } : {})}
                    onSelect={() => {
                      select(option.value);
                    }}
                    className="flex cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none data-[disabled=true]:pointer-events-none data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground data-[disabled=true]:opacity-50"
                  >
                    <CheckIcon
                      className={cn(
                        "size-4",
                        option.value === selectedValue ? "opacity-100" : "opacity-0",
                      )}
                    />
                    <span>{option.label}</span>
                  </Command.Item>
                ))}
              </Command.Group>
            </Command.List>
          </Command>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

export { Combobox };
export type { ComboboxOption, ComboboxProps };
