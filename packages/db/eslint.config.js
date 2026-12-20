import { createConfig } from "@fairhour/config/eslint";

export default createConfig({
  tsconfigRootDir: import.meta.dirname,
  // The migration runner and seed CLI are command-line entry points and report on stdout.
  allowConsoleIn: ["src/migrate.ts", "src/seed/cli.ts"],
});
