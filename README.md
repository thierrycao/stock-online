# Stock Online 手机看盘

一个可直接部署到 Netlify 的手机看盘页面，带 Netlify Function 行情代理，支持自选、点击个股详情、当日/5日/1个月/6个月走势图、MA5/MA20 与成交量。

## 默认自选

- `KRX:000660` SK Hynix 海力士
- `KRX:005930` Samsung Electronics 三星电子
- `KRX:KOSPI` KOSPI 韩国综合指数
- `HKEX:7709` XL二南方海力士（07709）
- `HKEX:7747` XL二南方三星（07747）

## 本地预览

不要用 `python3 -m http.server`，因为它只会提供静态文件，没有 `/api/quotes` 行情接口。

请运行：

```bash
cd /Users/abc/workshop/abc/project/iamthinker/2.stock-online
node server.js
```

然后打开：

```text
http://127.0.0.1:4173
```

如果 4173 被占用，可以换端口：

```bash
PORT=4175 node server.js
```

## Netlify 一键部署

1. 把本目录推到 GitHub/GitLab 仓库。
2. 打开 <https://app.netlify.com/>，选择 **Add new site → Import an existing project**。
3. Build command 留空，Publish directory 使用 `.`。
4. 部署完成后即可访问。Netlify 会自动启用 `netlify/functions/quotes.js`，`/api/quotes` 会转发到该函数。

## 添加代码

页面支持输入：

- `KRX:000660`
- `000660`
- `HKEX:7709`
- `07709`
- `KOSPI` / `^KS11`
- `NVDA`、`AAPL` 等美股 Yahoo 代码

> 注意：行情来自 Yahoo Finance 图表接口。是否实时取决于 Yahoo 与对应交易所的数据授权；交易所要求订阅时仍可能是延迟行情。

## 个股详情

- 点击任一卡片进入详情。
- 可切换 `当日`、`5日`、`1个月`、`6个月`。
- 详情图显示价格线、MA5、MA20 和成交量。
- 自选卡片每 15 秒刷新一次；切换详情周期时会单独拉取对应周期数据。
