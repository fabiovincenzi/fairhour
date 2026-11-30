import { money } from "@fairhour/money";
import * as React from "react";

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Checkbox,
  Combobox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
  DurationText,
  EmptyState,
  FormField,
  Input,
  MoneyText,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  Skeleton,
  Switch,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "./index";

const clients = [
  { value: "acme", label: "Acme S.r.l." },
  { value: "globex", label: "Globex Corporation" },
  { value: "initech", label: "Initech" },
];

/**
 * Development gallery: the web app renders it on its dev route so every primitive can be reviewed
 * by hand in light and dark mode. The strings here are demo content, not component copy.
 */
export function Gallery() {
  const [notify, setNotify] = React.useState(true);

  return (
    <TooltipProvider>
      <ToastProvider>
        <main className="mx-auto flex max-w-5xl flex-col gap-10 p-6">
          <header className="flex flex-col gap-2">
            <h1 className="text-3xl font-semibold tracking-tight">Fairhour UI gallery</h1>
            <p className="text-muted-foreground">
              Every primitive in light mode; add the <code>dark</code> class to see dark mode.
            </p>
          </header>

          <section className="flex flex-col gap-4">
            <h2 className="text-xl font-semibold">Buttons and badges</h2>
            <div className="flex flex-wrap items-center gap-2">
              <Button>Default</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="outline">Outline</Button>
              <Button variant="destructive">Destructive</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="link">Link</Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge>Default</Badge>
              <Badge variant="secondary">Secondary</Badge>
              <Badge variant="outline">Outline</Badge>
              <Badge variant="success">Paid</Badge>
              <Badge variant="warning">Pending</Badge>
              <Badge variant="danger">Overdue</Badge>
              <Badge variant="info">Draft</Badge>
            </div>
          </section>

          <section className="flex flex-col gap-4">
            <h2 className="text-xl font-semibold">Form fields</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Client" description="The client this entry belongs to." required>
                <Input placeholder="Search a client" />
              </FormField>
              <FormField label="Project" error="Choose a project before saving.">
                <Select>
                  <SelectTrigger aria-label="Project">
                    <SelectValue placeholder="Select a project" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="website">Website</SelectItem>
                    <SelectItem value="mobile">Mobile app</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Search">
                <Combobox
                  options={clients}
                  placeholder="All clients"
                  searchPlaceholder="Search clients"
                  emptyText="No client found"
                />
              </FormField>
              <FormField label="Notes">
                <Textarea placeholder="What did you work on?" />
              </FormField>
            </div>
            <div className="flex items-center gap-6">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox defaultChecked /> Billable
              </label>
              <label className="flex items-center gap-2 text-sm">
                <Switch defaultChecked /> Send a reminder
              </label>
            </div>
          </section>

          <section className="flex flex-col gap-4">
            <h2 className="text-xl font-semibold">Overlays</h2>
            <div className="flex flex-wrap items-center gap-2">
              <Dialog>
                <DialogTrigger asChild>
                  <Button variant="outline">Open dialog</Button>
                </DialogTrigger>
                <DialogContent closeLabel="Close dialog">
                  <DialogHeader>
                    <DialogTitle>Delete entry?</DialogTitle>
                    <DialogDescription>This cannot be undone.</DialogDescription>
                  </DialogHeader>
                  <DialogFooter>
                    <Button variant="destructive">Delete</Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
              <Sheet>
                <SheetTrigger asChild>
                  <Button variant="outline">Open sheet</Button>
                </SheetTrigger>
                <SheetContent closeLabel="Close sheet">
                  <SheetHeader>
                    <SheetTitle>Filters</SheetTitle>
                    <SheetDescription>Narrow down the time entries.</SheetDescription>
                  </SheetHeader>
                </SheetContent>
              </Sheet>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline">Open menu</Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuLabel>Entry</DropdownMenuLabel>
                  <DropdownMenuItem>
                    Edit <DropdownMenuShortcut>⌘E</DropdownMenuShortcut>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem>Delete</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline">Open popover</Button>
                </PopoverTrigger>
                <PopoverContent>Anything can go here.</PopoverContent>
              </Popover>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="ghost">Hover me</Button>
                </TooltipTrigger>
                <TooltipContent>Duration rounds to 15 minutes.</TooltipContent>
              </Tooltip>
            </div>
          </section>

          <section className="flex flex-col gap-4">
            <h2 className="text-xl font-semibold">Data display</h2>
            <Card>
              <CardHeader>
                <CardTitle>This month</CardTitle>
                <CardDescription>Tracked time and the invoice total.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                <p>
                  Amount: <MoneyText amount={money(123456n, "EUR")} locale="en" />
                </p>
                <p>
                  Duration: <DurationText seconds={5400n} />
                </p>
                <Skeleton className="h-4 w-40" />
              </CardContent>
              <CardFooter>
                <Button>Create invoice</Button>
              </CardFooter>
            </Card>

            <Tabs defaultValue="entries">
              <TabsList>
                <TabsTrigger value="entries">Entries</TabsTrigger>
                <TabsTrigger value="invoices">Invoices</TabsTrigger>
              </TabsList>
              <TabsContent value="entries">
                <Table>
                  <TableCaption>Recent time entries.</TableCaption>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Client</TableHead>
                      <TableHead>Duration</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    <TableRow>
                      <TableCell>Acme S.r.l.</TableCell>
                      <TableCell>
                        <DurationText seconds={5400n} />
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </TabsContent>
              <TabsContent value="invoices">No invoice yet.</TabsContent>
            </Tabs>

            <EmptyState
              title="No time tracked yet"
              description="Start the timer or add an entry by hand."
              action={<Button>Add entry</Button>}
            />
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="text-xl font-semibold">Toast</h2>
            <Button
              onClick={() => {
                setNotify(true);
              }}
            >
              Show toast
            </Button>
            <Toast open={notify} onOpenChange={setNotify}>
              <ToastTitle>Entry saved</ToastTitle>
              <ToastDescription>The time entry is now billable.</ToastDescription>
              <ToastClose label="Close notification" />
            </Toast>
            <ToastViewport />
          </section>
        </main>
      </ToastProvider>
    </TooltipProvider>
  );
}
