# @fairhour/ui

The accessible Fairhour design system: shadcn/ui components built on Radix primitives, with the
Tailwind v4 design tokens from [`@fairhour/config`](../config/tailwind/theme.css). AGPL-3.0-only.

- Light and dark themes come from semantic CSS variables (`--background`, `--primary`, `--ring`,
  ...). Set the `dark` class on `<html>`.
- Every foreground/background pair used by the components is checked for WCAG 2.2 AA contrast in
  [`packages/config/test/theme.test.ts`](../config/test/theme.test.ts); focus is always visible
  (`:focus-visible` outline plus a ring on interactive components).
- Components never own copy: every user-facing string is a prop or a child. Icon-only controls
  (`DialogContent`, `SheetContent`, `ToastClose`) take their accessible name as a prop.
- Imports are tree-shakeable: one module per component, `sideEffects` limited to the stylesheet.

## Usage

In the application stylesheet, after Tailwind:

```css
@import "tailwindcss";
@import "@fairhour/ui/styles.css";
```

```tsx
import { Button, FormField, Input, MoneyText } from "@fairhour/ui";
import { money } from "@fairhour/money";

export function Example() {
  return (
    <>
      <FormField label="Amount">
        <Input name="amount" />
      </FormField>
      <MoneyText amount={money(123456n, "EUR")} locale="en" />
    </>
  );
}
```

The development gallery renders every primitive: import `Gallery` from `@fairhour/ui/gallery` on a
dev route.

## Testing

```bash
pnpm --filter @fairhour/ui test
```

Every component has a Testing Library test and an axe-core check with no violations.
