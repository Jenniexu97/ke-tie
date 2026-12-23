# 刻帖

把稿子排进班次，到点出帖。先审，再发。

刻帖是一张发帖班表，不是群发器。它按你定的钟点从稿库里取下一条，生成一帖，等你通过之后才离开桌子。

## 方案

1. **稿库供稿。** 一个稿库是一叠按顺序发出的稿。可以循环，也可以发完即止。
2. **班次到点，只补最近一班。** 工作日 09:30 这种规则到点后生成一帖。停机期间不把错过的日子补成一串，只补七天内最近的那一班。
3. **先审再发。** 需要看一眼的班次停在待审。通过之后，案头帖摊开给你复制，Webhook 帖才向外送。
4. **两条通道。** 案头：你复制、自己发出、回来点已发。Webhook：发到你自己的接收地址，正文放在 JSON 里。地址和签名密钥只放在环境变量里。

预览环境和正式班表分开。预览里不会调用 Webhook。

## 本地运行

```bash
npm install
npm run dev
```

浏览器打开终端里给出的地址。本地数据在 `.pglite/`，已忽略，不进仓库。测试：

```bash
npm test
```

生产构建：

```bash
npm run build
npm start
```

## Webhook

接收端读 `POST` 的 JSON：

```json
{ "id": "…", "text": "正文", "slotAt": "2026-12-17T01:30:00.000Z", "channel": "webhook" }
```

如果配置了 `WEBHOOK_SECRET`，请求头 `X-Ketie-Signature` 是 `sha256=` 加上正文的 HMAC-SHA256。没有配 `WEBHOOK_URL` 时，Webhook 帖留在待发，不会假装已经发出。

发布后的应用在 Grok Build 的 App Secrets 里填写这两个值，不要把密钥写进仓库或聊天。只用案头的话，可以不填。

一次「跑一轮」最多向外投递 5 条 Webhook。

## 定时跑

打开页面就会补上已到点的班，并把案头帖摊开。Webhook 要等你点「跑一轮」，或由定时任务调用：

```bash
curl -X POST "$APP_URL/api/dispatch" \
  -H "content-type: application/json" \
  -H "sec-fetch-site: none" \
  -d '{}'
```

这个地址要能通过应用自己的登录门。请求必须带 `Sec-Fetch-Site: none`，或带上来源；浏览器跨站提交会被拒绝。

## 许可

本仓库以 MIT 许可发布。全文见 [LICENSE](LICENSE)。
