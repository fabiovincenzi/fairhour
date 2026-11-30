import { createConfig } from "@fairhour/config/eslint";

export default createConfig({
  tsconfigRootDir: import.meta.dirname,
  // The service worker runs in a worker scope (`self`, `caches`) and is shipped as-is.
  ignores: ["public/sw.js"],
});
