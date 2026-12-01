import { createLogger, parseEnv } from "@fairhour/api";

/**
 * The process logger shared by the tRPC route handler and the server caller. The API logger
 * redacts secrets and personal data before anything reaches stdout.
 */
export const logger = createLogger({ level: parseEnv().LOG_LEVEL });
