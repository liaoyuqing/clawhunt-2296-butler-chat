# 会员空间平台 · 管家对话页（S3-MINI-081）

微信原生小程序 + TypeScript + TDesign Miniprogram 实现的「空间管家」对话页。默认 mock 模式，无需后端即可完整跑通；接口契约与对接点见下文。

## 功能范围

- 消息流：会员消息（右）、管家知识库回答（左）、系统消息（居中）、已审核回复、待复核草稿提示；按跨天/间隔 10 分钟插入时间分组；顶部加载更早消息。
- 快捷问题：按 `entry_page` 展示 3 条配置化问题（活动详情 / 资源大厅 / 我的报名 / 首页 / 默认组）。
- 进入参数：`entry_page`、`ctx`、`q`；`q` 只回填输入框，不自动发送。
- 待复核提示：`draft_pending` 消息展示「待复核」卡片；`review_status=pending_review` 展示「AI 草稿 · 待管家确认」，审核通过后展示「管家团队已审核」。
- 引用来源：`kb_answer` 的 `citations` 可点击，跳转 `pages/faq/detail/index?id=<faq_id>&knowledge_id=<id>&from=butler`。
- 发送状态：发送后立即出现本地消息与「管家正在查找资料…」loading 气泡；失败可点重试；429 提示「发送太频繁，请稍后再试」并保留输入。
- 轮询：每 5 秒 `GET messages?after=`；页面隐藏停止，显示恢复；连续轮询满 10 分钟停止自动轮询并切换为下拉手动刷新。
- 转人工：底部常驻入口，跳转 `pages/support/handoff/index?source=butler&session_id=<id>`。
- 输入：1–500 字（按 Unicode 码点计数），空内容与超长拦截。

## 目录结构

```
miniprogram/
  app.ts / app.json / app.wxss
  config/env.ts              # 环境与轮询参数
  config/quick-questions.ts  # entry_page → 3 条快捷问题映射（唯一配置源）
  core/types.ts              # 消息/接口/错误类型（前后端契约）
  core/chat-controller.ts    # 会话、消息流、轮询、发送、跳转的纯 TS 控制器
  services/http-api.ts       # 真实后端适配器
  services/index.ts          # mock / http 切换
  mock/butler-service.ts     # 无后端演示数据与延迟回复
  components/message-bubble/ # 气泡组件（会员/知识库/已审核/系统/草稿）
  pages/butler/chat/         # 管家对话页
  pages/faq/detail/          # FAQ 详情桩页（引用跳转目标）
  pages/support/handoff/     # 转人工桩页
  tests/                       # vitest 单测（28 条）
```

## 本地运行

1. `npm install`
2. 用微信开发者工具导入本目录；将 `project.config.json` 的 `appid` 换成自己的小程序 AppID（仓库内为占位值）。
3. 开发者工具菜单「工具 → 构建 npm」（本项目已配置 `packNpmManually` + `packNpmRelationList`，产物输出到 `miniprogram/miniprogram_npm`）。
4. 编译后打开 `pages/butler/chat/index`。

演示场景通过 `demo` 参数切换（仅 mock 模式）：

| URL 参数 | 内容 |
| --- | --- |
| `?entry_page=activity_detail&demo=kb` | 活动详情入口 + 含引用的知识库回答 |
| `?demo=system` | 系统消息 + 待复核草稿 |
| `?demo=reviewed` | 已审核的管家团队回复 |
| `?demo=all`（默认） | 完整消息流 |
| `?demo=empty` | 空会话，用于验证快捷问题与首条发送 |

`q` 示例：`?entry_page=activity_detail&q=怎么取消报名？`，进入后输入框已有内容但不会自动发送。

## 测试与类型检查

```
npm test        # vitest run
npm run typecheck
```

实测：`npm test` → 4 个测试文件、28 条用例全部通过（约 5s）；`npm run typecheck` 无错误。测试覆盖：

- 5 组快捷问题配置与 entry_page 别名解析；
- `q` 参数只回填、不触发发送；
- 发送后的本地乐观消息与 5 秒轮询回复；
- 页面隐藏停止轮询、显示恢复；连续轮询 120 次（10 分钟）后转手动刷新；
- 429 限流提示与输入恢复；空内容/超 500 字拦截；
- 引用跳转 FAQ 详情携带 `faq_id` + `knowledge_id`、转人工 URL 携带 `session_id` 与 `source=butler`；
- `visible_to_member=false` 的审核中草稿不进入会话列表；
- 顶部加载更早消息的游标合并顺序。

## 接口对接点

`miniprogram/services/http-api.ts` 已按下列契约实现，切换 `config/env.ts` 的 `mode` 为 `http` 并配置 `apiBaseUrl` 即可接真实后端：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/v1/mini/butler/sessions` | body：`entry_page`、`ctx`；返回 `{ session_id, reused }` |
| GET | `/api/v1/mini/butler/messages` | 参数：`session_id`、`after`（轮询）、`before`（历史）、`limit`；返回 `{ messages, has_more }` |
| POST | `/api/v1/mini/butler/messages` | body：`session_id`、`content`、`client_msg_id`；返回 `{ message_id, client_msg_id, accepted }` |

消息字段：`id`、`session_id`、`kind`（`member` / `kb_answer` / `butler_reply` / `system` / `draft_pending`）、`content`、`created_at`（毫秒或 ISO 字符串）、`citations[{faq_id,knowledge_id,title}]`、`review_status`（`reviewed` / `pending_review`）、`reply_to`、`visible_to_member`（缺省 true；false 表示仅内部审核可见，会员端过滤）。

错误约定：`429` → `RATE_LIMITED`（前端提示「发送太频繁，请稍后再试」）；其余非 2xx 统一 `ApiError`，前端保留输入并允许重试。请求头 `Authorization: Bearer <登录凭据>` 由 `getAuth()` 注入，凭据只从运行时登录态读取，不落盘。

待其他工单接入的桩：FAQ 详情数据（`pages/faq/detail`，建议 `GET /api/v1/mini/faq/{id}`）、转人工工单（`pages/support/handoff`，建议 `POST /api/v1/mini/butler/handoff`）。

## 截图取证（微信开发者工具模拟器）

截图均为真机模拟器实际渲染（iPhone 12/13 Pro，452×977 PNG 原图），非设计稿：

| 文件 | 页面路由 | 说明 |
| --- | --- | --- |
| `screenshots/scene-kb.png` | `pages/butler/chat/index?entry_page=activity_detail&demo=kb` | 会员右侧气泡、知识库左侧气泡、两条可点击引用来源 |
| `screenshots/scene-reviewed.png` | `pages/butler/chat/index?entry_page=my_registrations&demo=reviewed` | 管家团队已审核（绿色标记） |
| `screenshots/scene-system.png` | `pages/butler/chat/index?entry_page=home&demo=system` | 居中系统消息 + 橙色「待复核」草稿卡 |
| `screenshots/entry-resource_hall.png` | `pages/butler/chat/index?entry_page=resource_hall&demo=empty` | 资源大厅入口的 3 条快捷问题 |
| `screenshots/entry-home.png` | `pages/butler/chat/index?entry_page=home&demo=empty` | 首页入口的 3 条快捷问题 |
| `screenshots/citation-faq-detail.png` | `pages/faq/detail/index?id=faq_open_day_quota&from=butler` | 点击引用来源后的 FAQ 详情（`knowledge_id` 为新增可选参数，截图为加参前采集） |
| `screenshots/handoff-page.png` | `pages/support/handoff/index?source=butler&session_id=<mock id>` | 转人工页展示来源与 session_id |

跳转链路用开发者工具运行时页栈复核：点击引用后栈顶为 `pages/faq/detail/index?id=faq_open_day_quota&from=butler`（当前版本会追加 `knowledge_id`）；转人工后栈顶为 `pages/support/handoff/index?source=butler&session_id=mock_...`。

## 验收对照

| 验收条款 | 实现/证据 |
| --- | --- |
| 4 类页面 + 默认组各 3 条快捷问题 | `config/quick-questions.ts`；`tests/quick-questions.test.ts`；截图 `screenshots/entry-resource_hall.png`、`screenshots/entry-home.png`、`screenshots/scene-kb.png` |
| 三种气泡与引用跳转 | `components/message-bubble`；`screenshots/scene-kb.png`、`screenshots/scene-reviewed.png`、`screenshots/scene-system.png`；引用跳转截图 `screenshots/citation-faq-detail.png`；`tests/chat-controller.test.ts` 引用跳转用例 |
| 隐藏停止轮询 / 满 10 分钟转手动 | `core/chat-controller.ts`；`tests/chat-controller.test.ts` 中 120 次轮询用例 |
| `q` 参数只回填不发送 | `tests/chat-controller.test.ts`「带 q 参数进入」用例 |
| 转人工携带 session_id | `tests/chat-controller.test.ts`「转人工跳转」用例；`screenshots/handoff-page.png`；`pages/support/handoff` |

## 边界与说明

- mock 数据仅用于演示与单测，不代表真实业务数据；会话 id 存本地缓存，按 demo 场景隔离。
- 引用来源的 FAQ 详情、转人工提交为桩页，真实实现依赖知识库/客服工单，已在上文标注对接点。
- 轮询采用固定 5 秒间隔；满 10 分钟转手动是产品约束，若后端提供长连接可替换 `ChatController.startAutoPolling`。
- 未引入第三方出境 SDK；敏感配置只从环境/运行时读取。
