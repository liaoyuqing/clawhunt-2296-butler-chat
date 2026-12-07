import { APP_ENV } from "../config/env";
import type { ButlerApi } from "../core/types";
import { createMockApi } from "../mock/butler-service";
import { createHttpApi } from "./http-api";

export function createButlerApi(): ButlerApi {
  if (APP_ENV.mode === "http") {
    return createHttpApi({
      baseUrl: APP_ENV.apiBaseUrl,
      timeoutMs: APP_ENV.requestTimeoutMs
    });
  }
  return createMockApi();
}
