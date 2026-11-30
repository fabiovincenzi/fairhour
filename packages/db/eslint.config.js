import { createConfig } from "@fairhour/config/eslint";

export default createConfig({
  tsconfigRootDir: import.meta.dirname,
  // The migration runner is a command-line entry point and reports its progress on stdout.
  allowConsoleIn: ["src/migrate.ts"],
});
