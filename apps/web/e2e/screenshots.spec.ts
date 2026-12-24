import { randomUUID } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { createDatabaseClient, parseEnv } from "@fairhour/db";
import { expect, test, type Page } from "@playwright/test";

import { signIn } from "./auth";

const screenshotDir = fileURLToPath(new URL("../../../docs/assets/screenshots/", import.meta.url));

interface SeedResult {
  readonly clientId: string;
  readonly rangeFrom: string;
  readonly rangeTo: string;
}

interface EntrySpec {
  readonly projectId: string;
  readonly taskId: string | null;
  readonly description: string;
  readonly startedAt: string;
  readonly endedAt: string;
  readonly billable: boolean;
  readonly tagIds: readonly string[];
}

function isoDateOf(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(date: string, days: number): string {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return isoDateOf(parsed);
}

function startOfWeek(date: string): string {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return addDays(date, -((parsed.getUTCDay() + 6) % 7));
}

function utcInstant(date: string, hour: number, minute = 0): string {
  return `${date}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00.000Z`;
}

async function seedScreenshotData(email: string): Promise<SeedResult> {
  const database = createDatabaseClient(parseEnv());
  try {
    const [membership] = await database.sql<{ workspace_id: string; user_id: string }[]>`
      select m.workspace_id, m.user_id
      from memberships m
      join users u on u.id = m.user_id
      where u.email = ${email}
      limit 1
    `;
    if (membership === undefined) throw new Error("Signed-in user has no workspace");
    const { workspace_id: workspaceId, user_id: userId } = membership;

    const now = new Date();
    const nowIso = now.toISOString();
    const today = isoDateOf(now);
    const weekStart = startOfWeek(today);
    const rangeFrom = addDays(weekStart, -14);
    const rangeTo = today;
    const todayOffset = Math.round(
      (Date.parse(`${today}T00:00:00.000Z`) - Date.parse(`${weekStart}T00:00:00.000Z`)) /
        86_400_000,
    );

    await database.sql`
      update workspaces
      set name = 'Studio Lumen', default_currency = 'EUR', default_time_zone = 'UTC',
          default_locale = 'en', updated_at = ${nowIso}
      where id = ${workspaceId}
    `;
    await database.sql`
      update users set name = 'Giulia Bianchi', locale = 'en', time_zone = 'UTC' where id = ${userId}
    `;
    await database.sql`
      update users set email = 'giulia.bianchi@studiolumen.example', updated_at = ${nowIso}
      where id = ${userId}
        and not exists (
          select 1 from users
          where email = 'giulia.bianchi@studiolumen.example' and id <> ${userId}
        )
    `;

    const taxProfileId = randomUUID();
    const taxConfig = {
      regime: "forfettario",
      socialSecurity: { kind: "inps-gestione-separata", rivalsa: true, rate: "4" },
      stampDuty: { charge: "client" },
      revenueTracker: { warningRatio: "80" },
    };
    await database.sql`
      insert into tax_profiles
        (id, workspace_id, name, pack_id, country, config, is_default, created_by, updated_by)
      values
        (${taxProfileId}, ${workspaceId}, 'Forfettario INPS', 'it', 'IT',
         ${JSON.stringify(taxConfig)}::jsonb, true, ${userId}, ${userId})
    `;

    const clientId = randomUUID();
    const secondClientId = randomUUID();
    await database.sql`
      insert into clients
        (id, workspace_id, name, legal_name, country, vat_id, email, address_line1, postal_code,
         city, province, pec, sdi_code, currency, created_by, updated_by)
      values
        (${clientId}, ${workspaceId}, 'Atelier Lumen', 'Atelier Lumen S.r.l.', 'IT', 'IT01234567890',
         'amministrazione@atelierlumen.example', 'Via della Scala 18', '50123', 'Firenze', 'FI',
         'atelierlumen@pec.example', 'ABC1234', 'EUR', ${userId}, ${userId}),
        (${secondClientId}, ${workspaceId}, 'Casa Editrice Aurora', 'Casa Editrice Aurora S.p.A.',
         'IT', 'IT09876543210', 'redazione@aurora.example', 'Via Torino 45', '20123', 'Milano',
         'MI', 'aurora@pec.example', 'XYZ9876', 'EUR', ${userId}, ${userId})
    `;

    const mainProjectId = randomUUID();
    const brandProjectId = randomUUID();
    const editorialProjectId = randomUUID();
    await database.sql`
      insert into projects
        (id, workspace_id, client_id, name, code, description, currency, color, starts_on,
         created_by, updated_by)
      values
        (${mainProjectId}, ${workspaceId}, ${clientId}, 'Website relaunch', 'LUM-WEB',
         'Marketing website design and front-end build', 'EUR', '#D97706', ${rangeFrom},
         ${userId}, ${userId}),
        (${brandProjectId}, ${workspaceId}, ${clientId}, 'Brand identity', 'LUM-BRAND',
         'Visual identity and brand guidelines', 'EUR', '#059669', ${rangeFrom},
         ${userId}, ${userId}),
        (${editorialProjectId}, ${workspaceId}, ${secondClientId}, 'Editorial layout', 'AUR-EDIT',
         'Monthly magazine layout and cover art', 'EUR', '#2563EB', ${rangeFrom},
         ${userId}, ${userId})
    `;

    const designTaskId = randomUUID();
    const buildTaskId = randomUUID();
    const brandTaskId = randomUUID();
    const layoutTaskId = randomUUID();
    await database.sql`
      insert into tasks
        (id, workspace_id, project_id, name, description, estimate_seconds, position,
         created_by, updated_by)
      values
        (${designTaskId}, ${workspaceId}, ${mainProjectId}, 'Design system',
         'Components, tokens and page templates', 115200, 0, ${userId}, ${userId}),
        (${buildTaskId}, ${workspaceId}, ${mainProjectId}, 'Front-end build',
         'Responsive implementation and QA', 86400, 1, ${userId}, ${userId}),
        (${brandTaskId}, ${workspaceId}, ${brandProjectId}, 'Brand guidelines',
         'Logo, palette and usage rules', 57600, 0, ${userId}, ${userId}),
        (${layoutTaskId}, ${workspaceId}, ${editorialProjectId}, 'Layout',
         'Monthly issue layout and cover', 72000, 0, ${userId}, ${userId})
    `;

    await database.sql`
      insert into rates
        (workspace_id, scope, client_id, project_id, task_id, unit, amount, currency,
         created_by, updated_by)
      values
        (${workspaceId}, 'workspace', null, null, null, 'hour', '75', 'EUR', ${userId}, ${userId}),
        (${workspaceId}, 'client', ${clientId}, null, null, 'hour', '85', 'EUR', ${userId}, ${userId}),
        (${workspaceId}, 'project', null, ${brandProjectId}, null, 'hour', '90', 'EUR', ${userId}, ${userId}),
        (${workspaceId}, 'task', null, null, ${designTaskId}, 'hour', '95', 'EUR', ${userId}, ${userId})
    `;

    await database.sql`
      insert into budgets
        (id, workspace_id, project_id, kind, seconds, created_by, updated_by)
      values
        (${randomUUID()}, ${workspaceId}, ${mainProjectId}, 'hours', 144000, ${userId}, ${userId}),
        (${randomUUID()}, ${workspaceId}, ${brandProjectId}, 'hours', 72000, ${userId}, ${userId}),
        (${randomUUID()}, ${workspaceId}, ${editorialProjectId}, 'hours', 86400, ${userId}, ${userId})
    `;

    const tagIds = {
      design: randomUUID(),
      frontend: randomUUID(),
      review: randomUUID(),
    };
    await database.sql`
      insert into tags (id, workspace_id, name, color, created_by, updated_by)
      values
        (${tagIds.design}, ${workspaceId}, 'Design', '#D97706', ${userId}, ${userId}),
        (${tagIds.frontend}, ${workspaceId}, 'Front-end', '#2563EB', ${userId}, ${userId}),
        (${tagIds.review}, ${workspaceId}, 'Review', '#059669', ${userId}, ${userId})
    `;

    const planned: readonly {
      readonly offset: number;
      readonly projectId: string;
      readonly taskId: string | null;
      readonly description: string;
      readonly startHour: number;
      readonly durationMinutes: number;
      readonly billable: boolean;
      readonly tagIds: readonly string[];
    }[] = [
      {
        offset: -14,
        projectId: mainProjectId,
        taskId: designTaskId,
        description: "Brand concept workshop",
        startHour: 9,
        durationMinutes: 180,
        billable: true,
        tagIds: [tagIds.design],
      },
      {
        offset: -13,
        projectId: brandProjectId,
        taskId: brandTaskId,
        description: "Logo sketches and refinement",
        startHour: 9,
        durationMinutes: 180,
        billable: true,
        tagIds: [tagIds.design],
      },
      {
        offset: -12,
        projectId: editorialProjectId,
        taskId: layoutTaskId,
        description: "Magazine layout",
        startHour: 14,
        durationMinutes: 210,
        billable: true,
        tagIds: [tagIds.design],
      },
      {
        offset: -11,
        projectId: mainProjectId,
        taskId: designTaskId,
        description: "Client feedback review",
        startHour: 10,
        durationMinutes: 90,
        billable: true,
        tagIds: [tagIds.review],
      },
      {
        offset: -10,
        projectId: editorialProjectId,
        taskId: layoutTaskId,
        description: "Print files preparation",
        startHour: 9,
        durationMinutes: 180,
        billable: true,
        tagIds: [tagIds.design],
      },
      {
        offset: -7,
        projectId: mainProjectId,
        taskId: designTaskId,
        description: "Design system components",
        startHour: 9,
        durationMinutes: 210,
        billable: true,
        tagIds: [tagIds.design, tagIds.frontend],
      },
      {
        offset: -6,
        projectId: brandProjectId,
        taskId: brandTaskId,
        description: "Brand guidelines layout",
        startHour: 10,
        durationMinutes: 180,
        billable: true,
        tagIds: [tagIds.design],
      },
      {
        offset: -5,
        projectId: editorialProjectId,
        taskId: layoutTaskId,
        description: "Cover concept",
        startHour: 14,
        durationMinutes: 180,
        billable: true,
        tagIds: [tagIds.design],
      },
      {
        offset: -4,
        projectId: mainProjectId,
        taskId: buildTaskId,
        description: "Front-end build",
        startHour: 9,
        durationMinutes: 180,
        billable: true,
        tagIds: [tagIds.frontend],
      },
      {
        offset: -3,
        projectId: mainProjectId,
        taskId: null,
        description: "Internal weekly sync",
        startHour: 15,
        durationMinutes: 60,
        billable: false,
        tagIds: [tagIds.review],
      },
      {
        offset: 0,
        projectId: mainProjectId,
        taskId: designTaskId,
        description: "Homepage hero design",
        startHour: 9,
        durationMinutes: 180,
        billable: true,
        tagIds: [tagIds.design, tagIds.frontend],
      },
      {
        offset: 1,
        projectId: brandProjectId,
        taskId: brandTaskId,
        description: "Logo refinement",
        startHour: 10,
        durationMinutes: 120,
        billable: true,
        tagIds: [tagIds.design],
      },
      {
        offset: 2,
        projectId: editorialProjectId,
        taskId: layoutTaskId,
        description: "Magazine layout review",
        startHour: 14,
        durationMinutes: 180,
        billable: true,
        tagIds: [tagIds.design],
      },
      {
        offset: 3,
        projectId: mainProjectId,
        taskId: buildTaskId,
        description: "Responsive implementation",
        startHour: 9,
        durationMinutes: 180,
        billable: true,
        tagIds: [tagIds.frontend],
      },
    ];

    const entries: EntrySpec[] = [];
    for (const entry of planned) {
      if (entry.offset >= 0 && entry.offset >= todayOffset) continue;
      if (entry.offset > 4) continue;
      const date = addDays(weekStart, entry.offset);
      const startedAt = utcInstant(date, entry.startHour);
      const endedAt = new Date(
        Date.parse(startedAt) + entry.durationMinutes * 60_000,
      ).toISOString();
      entries.push({
        projectId: entry.projectId,
        taskId: entry.taskId,
        description: entry.description,
        startedAt,
        endedAt,
        billable: entry.billable,
        tagIds: entry.tagIds,
      });
    }

    const todayStartMs = Date.parse(utcInstant(today, 0));
    const nowMs = now.getTime();
    const todayStart = Math.max(todayStartMs, nowMs - 4 * 3_600_000);
    let todayEnd = Math.min(nowMs - 60_000, todayStart + 120 * 60_000);
    if (todayEnd <= todayStart) todayEnd = todayStart + 10 * 60_000;
    entries.push({
      projectId: mainProjectId,
      taskId: designTaskId,
      description: "Client presentation prep",
      startedAt: new Date(todayStart).toISOString(),
      endedAt: new Date(todayEnd).toISOString(),
      billable: true,
      tagIds: [tagIds.review],
    });

    for (const entry of entries) {
      const id = randomUUID();
      const seconds = Math.round((Date.parse(entry.endedAt) - Date.parse(entry.startedAt)) / 1000);
      await database.sql`
        insert into time_entries
          (id, workspace_id, user_id, project_id, task_id, description, started_at, ended_at,
           duration_seconds, billable, created_by, updated_by)
        values
          (${id}, ${workspaceId}, ${userId}, ${entry.projectId}, ${entry.taskId},
           ${entry.description}, ${entry.startedAt}, ${entry.endedAt}, ${seconds},
           ${entry.billable}, ${userId}, ${userId})
      `;
      for (const tagId of entry.tagIds) {
        await database.sql`
          insert into time_entry_tags (workspace_id, time_entry_id, tag_id)
          values (${workspaceId}, ${id}, ${tagId})
        `;
      }
    }

    return { clientId, rangeFrom, rangeTo };
  } finally {
    await database.close();
  }
}

async function storeTheme(page: Page, theme: "light" | "dark"): Promise<void> {
  await page.evaluate((value) => {
    localStorage.setItem("theme", value);
  }, theme);
}

async function expectTheme(page: Page, theme: "light" | "dark"): Promise<void> {
  await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${theme}\\b`));
}

async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    document.querySelectorAll("nextjs-portal").forEach((node) => {
      node.remove();
    });
    await document.fonts.ready;
  });
  await page.waitForTimeout(700);
}

async function capture(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: `${screenshotDir}${name}.png`, animations: "disabled" });
}

async function showInvoice(page: Page, seed: SeedResult): Promise<void> {
  await page.goto("/invoices");
  await expect(page.getByRole("heading", { level: 1, name: "Invoices" })).toBeVisible();
  await page.getByLabel("Client").selectOption(seed.clientId);
  await page.getByLabel("Period start").fill(seed.rangeFrom);
  await page.getByLabel("Period end").fill(seed.rangeTo);
  await expect(page.getByRole("heading", { level: 2, name: "Amounts" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Billable lines" })).toBeVisible();
}

async function waitForReports(page: Page): Promise<void> {
  await expect(page.getByRole("heading", { level: 1, name: "Reports" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Hours over time" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Revenue by client" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Effective rate" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Budget burn" })).toBeVisible();
}

async function startTimer(page: Page, description: string): Promise<void> {
  const timer = page.getByRole("region", { name: "Timer" });
  await timer.getByLabel("Description").fill(description);
  await timer.getByRole("button", { name: "Start timer" }).click();
  await expect(timer.getByRole("button", { name: "Stop timer" })).toBeVisible();
  await expect(timer.getByText("Running", { exact: true })).toBeVisible();
  await page.waitForTimeout(1200);
}

interface RgbFrame {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array;
}

async function screenshotPixels(page: Page): Promise<RgbFrame> {
  const png = await page.screenshot({ animations: "disabled" });
  const encoded = png.toString("base64");
  const result = await page.evaluate(async (source) => {
    const image = new Image();
    image.src = `data:image/png;base64,${source}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("Could not create a 2D canvas context");
    context.drawImage(image, 0, 0);
    const bytes = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let binary = "";
    const chunk = 0x8000;
    for (let index = 0; index < bytes.length; index += chunk) {
      binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
    }
    return {
      width: canvas.width,
      height: canvas.height,
      rgba: btoa(binary),
    };
  }, encoded);
  return {
    width: result.width,
    height: result.height,
    pixels: Buffer.from(result.rgba, "base64"),
  };
}

interface GifPalette {
  readonly red: Uint8Array;
  readonly green: Uint8Array;
  readonly blue: Uint8Array;
  readonly lookup: Uint8Array;
}

function channelValue(bin: number, shift: number): number {
  return (bin >> shift) & 31;
}

function average(channel: number): number {
  return (channel << 3) | (channel >> 2);
}

function buildPalette(frames: readonly RgbFrame[]): GifPalette {
  const counts = new Uint32Array(32768);
  for (const frame of frames) {
    const pixels = frame.pixels;
    for (let index = 0; index < pixels.length; index += 4) {
      const red = pixels[index] ?? 0;
      const green = pixels[index + 1] ?? 0;
      const blue = pixels[index + 2] ?? 0;
      const bin = ((red >> 3) << 10) | ((green >> 3) << 5) | (blue >> 3);
      counts[bin] = (counts[bin] ?? 0) + 1;
    }
  }

  const allBins: number[] = [];
  for (let bin = 0; bin < counts.length; bin += 1) {
    if ((counts[bin] ?? 0) > 0) allBins.push(bin);
  }
  const boxes: number[][] = [allBins];
  while (boxes.length < 256) {
    let selectedIndex = -1;
    let selectedChannel = 0;
    let selectedRange = 0;
    for (const [index, box] of boxes.entries()) {
      if (box.length < 2) continue;
      for (const [channel, shift] of [
        [0, 10],
        [1, 5],
        [2, 0],
      ] as const) {
        let minimum = 32;
        let maximum = -1;
        for (const bin of box) {
          const value = channelValue(bin, shift);
          if (value < minimum) minimum = value;
          if (value > maximum) maximum = value;
        }
        const range = maximum - minimum;
        if (range > selectedRange) {
          selectedRange = range;
          selectedIndex = index;
          selectedChannel = channel;
        }
      }
    }
    if (selectedIndex === -1) break;
    const box = boxes[selectedIndex];
    if (box === undefined) break;
    const shift = selectedChannel === 0 ? 10 : selectedChannel === 1 ? 5 : 0;
    const sorted = [...box].sort((left, right) => {
      return channelValue(left, shift) - channelValue(right, shift);
    });
    let total = 0;
    for (const bin of sorted) total += counts[bin] ?? 0;
    let running = 0;
    let split = 1;
    for (let index = 0; index < sorted.length - 1; index += 1) {
      running += counts[sorted[index] ?? 0] ?? 0;
      if (running * 2 >= total) {
        split = index + 1;
        break;
      }
    }
    boxes.splice(selectedIndex, 1, sorted.slice(0, split), sorted.slice(split));
  }

  const red = new Uint8Array(256);
  const green = new Uint8Array(256);
  const blue = new Uint8Array(256);
  for (const [index, box] of boxes.entries()) {
    let total = 0;
    let redSum = 0;
    let greenSum = 0;
    let blueSum = 0;
    for (const bin of box) {
      const weight = counts[bin] ?? 1;
      total += weight;
      redSum += average(channelValue(bin, 10)) * weight;
      greenSum += average(channelValue(bin, 5)) * weight;
      blueSum += average(channelValue(bin, 0)) * weight;
    }
    if (total > 0 && index < 256) {
      red[index] = Math.round(redSum / total);
      green[index] = Math.round(greenSum / total);
      blue[index] = Math.round(blueSum / total);
    }
  }

  const lookup = new Uint8Array(32768);
  for (let bin = 0; bin < 32768; bin += 1) {
    const redValue = average(channelValue(bin, 10));
    const greenValue = average(channelValue(bin, 5));
    const blueValue = average(channelValue(bin, 0));
    let bestIndex = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let index = 0; index < 256; index += 1) {
      const candidateRed = (red[index] ?? 0) - redValue;
      const candidateGreen = (green[index] ?? 0) - greenValue;
      const candidateBlue = (blue[index] ?? 0) - blueValue;
      const distance =
        candidateRed * candidateRed +
        candidateGreen * candidateGreen +
        candidateBlue * candidateBlue;
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = index;
      }
    }
    lookup[bin] = bestIndex;
  }

  return { red, green, blue, lookup };
}

function lzwEncode(indices: Uint8Array, minCodeSize: number): number[] {
  const clearCode = 1 << minCodeSize;
  const endCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = endCode + 1;
  let dictionary = new Map<number, number>();
  const bytes: number[] = [];
  let bitBuffer = 0;
  let bitCount = 0;

  function emit(code: number): void {
    bitBuffer |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      bytes.push(bitBuffer & 0xff);
      bitBuffer >>>= 8;
      bitCount -= 8;
    }
  }

  emit(clearCode);
  let prefix = indices[0] ?? 0;
  for (let index = 1; index < indices.length; index += 1) {
    const value = indices[index] ?? 0;
    const key = (prefix << 8) | value;
    const found = dictionary.get(key);
    if (found !== undefined) {
      prefix = found;
      continue;
    }
    emit(prefix);
    if (nextCode < 4096) {
      dictionary.set(key, nextCode);
      nextCode += 1;
      if (nextCode > 1 << codeSize && codeSize < 12) codeSize += 1;
    } else {
      emit(clearCode);
      dictionary = new Map();
      nextCode = endCode + 1;
      codeSize = minCodeSize + 1;
    }
    prefix = value;
  }
  emit(prefix);
  emit(endCode);
  if (bitCount > 0) bytes.push(bitBuffer & 0xff);
  return bytes;
}

function writeAscii(target: number[], text: string): void {
  for (const character of text) target.push(character.charCodeAt(0));
}

function writeUint16(target: number[], value: number): void {
  target.push(value & 0xff, (value >> 8) & 0xff);
}

function encodeGif(frames: readonly RgbFrame[], delayCentiseconds: number): Uint8Array {
  const first = frames[0];
  if (first === undefined) throw new Error("A GIF needs at least one frame");
  const palette = buildPalette(frames);
  const output: number[] = [];
  writeAscii(output, "GIF89a");
  writeUint16(output, first.width);
  writeUint16(output, first.height);
  output.push(0xf7, 0, 0);
  for (let index = 0; index < 256; index += 1) {
    output.push(palette.red[index] ?? 0, palette.green[index] ?? 0, palette.blue[index] ?? 0);
  }
  output.push(0x21, 0xff, 0x0b);
  writeAscii(output, "NETSCAPE2.0");
  output.push(0x03, 0x01, 0, 0, 0);

  for (const frame of frames) {
    if (frame.width !== first.width || frame.height !== first.height) {
      throw new Error("Every GIF frame must have the same dimensions");
    }
    output.push(0x21, 0xf9, 0x04, 0x04);
    writeUint16(output, delayCentiseconds);
    output.push(0, 0, 0x2c);
    writeUint16(output, 0);
    writeUint16(output, 0);
    writeUint16(output, frame.width);
    writeUint16(output, frame.height);
    output.push(0);

    const indices = new Uint8Array(frame.width * frame.height);
    for (let pixel = 0; pixel < indices.length; pixel += 1) {
      const offset = pixel * 4;
      const red = frame.pixels[offset] ?? 0;
      const green = frame.pixels[offset + 1] ?? 0;
      const blue = frame.pixels[offset + 2] ?? 0;
      const bin = ((red >> 3) << 10) | ((green >> 3) << 5) | (blue >> 3);
      indices[pixel] = palette.lookup[bin] ?? 0;
    }

    output.push(8);
    const compressed = lzwEncode(indices, 8);
    for (let offset = 0; offset < compressed.length; offset += 255) {
      const block = compressed.slice(offset, offset + 255);
      output.push(block.length, ...block);
    }
    output.push(0);
  }
  output.push(0x3b);
  return Uint8Array.from(output);
}

test.describe("README screenshots", () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(isMobile, "Screenshots and the GIF are generated once on desktop.");
  });

  test("generates light and dark screenshots and the timer to invoice GIF", async ({ page }) => {
    test.setTimeout(180_000);
    await mkdir(screenshotDir, { recursive: true });

    const email = await signIn(page);
    const seed = await seedScreenshotData(email);

    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1440, height: 1000 });

    await storeTheme(page, "light");
    await showInvoice(page, seed);
    await expectTheme(page, "light");
    await settle(page);
    await capture(page, "invoice-light");

    await storeTheme(page, "dark");
    await showInvoice(page, seed);
    await expectTheme(page, "dark");
    await settle(page);
    await capture(page, "invoice-dark");

    const reportPath = `/reports?period=custom&from=${seed.rangeFrom}&to=${seed.rangeTo}&groupBy=day`;
    await storeTheme(page, "light");
    await page.goto(reportPath);
    await expectTheme(page, "light");
    await waitForReports(page);
    await settle(page);
    await capture(page, "reports-light");

    await storeTheme(page, "dark");
    await page.reload();
    await expectTheme(page, "dark");
    await waitForReports(page);
    await settle(page);
    await capture(page, "reports-dark");

    await storeTheme(page, "light");
    await page.goto("/projects");
    await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Website relaunch" })).toBeVisible();
    await expectTheme(page, "light");
    await startTimer(page, "Client presentation preparation");
    await settle(page);
    await capture(page, "timer-light");

    await storeTheme(page, "dark");
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Timer" }).getByRole("button", { name: "Stop timer" }),
    ).toBeVisible();
    await expectTheme(page, "dark");
    await settle(page);
    await capture(page, "timer-dark");

    await page.setViewportSize({ width: 1200, height: 720 });
    await storeTheme(page, "light");
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Timer" }).getByRole("button", { name: "Stop timer" }),
    ).toBeVisible();
    await expectTheme(page, "light");
    await settle(page);
    const frames: RgbFrame[] = [await screenshotPixels(page)];

    await page
      .getByRole("region", { name: "Timer" })
      .getByRole("button", { name: "Stop timer" })
      .click();
    await expect(
      page.getByRole("region", { name: "Timer" }).getByRole("button", { name: "Start timer" }),
    ).toBeVisible();
    await settle(page);
    frames.push(await screenshotPixels(page));

    await showInvoice(page, seed);
    await expectTheme(page, "light");
    await settle(page);
    frames.push(await screenshotPixels(page));

    await page.locator("#invoice-summary-heading").scrollIntoViewIfNeeded();
    await settle(page);
    frames.push(await screenshotPixels(page));

    const gif = encodeGif(frames, 160);
    const gifPath = `${screenshotDir}timer-to-invoice.gif`;
    await writeFile(gifPath, gif);
    const gifBytes = await readFile(gifPath);
    expect(gifBytes.subarray(0, 6).toString("latin1")).toBe("GIF89a");
    expect(gifBytes.length).toBeGreaterThan(10_000);

    for (const name of [
      "invoice-light.png",
      "invoice-dark.png",
      "reports-light.png",
      "reports-dark.png",
      "timer-light.png",
      "timer-dark.png",
    ]) {
      const info = await stat(`${screenshotDir}${name}`);
      expect(info.size).toBeGreaterThan(10_000);
    }
  });
});
