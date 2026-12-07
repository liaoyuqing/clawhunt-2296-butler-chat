/**
 * 运行环境与接口开关。
 * - mode = "mock"：不发起任何网络请求，使用本地 mock 数据（默认，便于评审与离线运行）。
 * - mode = "http"：请求 apiBaseUrl 指向的后端；apiBaseUrl 由部署方在构建/发布前替换，
 *   代码中不写死任何环境地址。小程序无法读取 process.env，推荐在 CI 中按环境改写本文件常量。
 */
export interface AppEnv {
  mode: "mock" | "http";
  apiBaseUrl: string;
  pollIntervalMs: number;
  maxPollingMs: number;
  pageSize: number;
  requestTimeoutMs: number;
}

export const APP_ENV: AppEnv = {
  mode: "mock",
  apiBaseUrl: "https://api.example.com",
  pollIntervalMs: 5000,
  maxPollingMs: 10 * 60 * 1000,
  pageSize: 20,
  requestTimeoutMs: 10000
};
