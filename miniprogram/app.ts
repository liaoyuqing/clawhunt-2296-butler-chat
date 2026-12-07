import { APP_ENV } from "./config/env";

App<IAppOption>({
  globalData: {
    env: APP_ENV
  },
  onLaunch() {
    // 真实环境可在此注入登录态（member_token），mock 模式不做任何网络请求。
  }
});
