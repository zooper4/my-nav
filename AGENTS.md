# AGENTS.md

## 技术栈

Node.js + Express + EJS + MySQL2，纯 JavaScript 项目。

## 启动前必知

- **Node.js >= 21.7.0**：`cryptoTool.js` 依赖 SM4-CBC 加密（OpenSSL 3.0+），低版本会直接 `process.exit(1)`
- **MySQL 必须运行**：数据库名 `mynav`，建表脚本在 `init/2_create_tables.sql`
- **环境变量 `SYM_KEY_HEX`**：32 位十六进制字符串，用于解密 `config.js` 中 `ENC(...)` 标记的敏感字段。未设置时使用默认值 `1234567890abcdef1234567890abcdef`

## 开发命令

项目只有一个 npm script，无测试、无 lint、无构建：

```bash
npm install && npm start
```

入口文件 `server.js`（精简入口 ~50 行），端口默认 3000。

## 架构要点

- **模块化架构**（已重构）：
  - `server.js` — 仅做 app 组装、中间件挂载、路由注册
  - `src/routes/` — 路由模块（public.js, auth.js, admin.js, api.js, request.js）
  - `src/models/` — 数据模型（link, category, user, request, log）
  - `src/middleware/auth.js` — 鉴权中间件（requireLogin, requireSuperAdmin）
  - `src/utils/` — 工具函数（security, crypto, file）
  - `src/database/` — 数据库连接池 + 自动建表
- **配置链**：`config.js`（静态配置，敏感字段 `ENC(...)` 加密）→ `configManager.js`（运行时解密）→ 各模块引入
- **认证**：SM3 + HMAC + 盐的密码哈希方案；首次启动自动创建 admin 用户（密码 123456）
- **会话**：express-session，30 分钟无活动超时
- **文件上传**：multer，图标存 `public/icons/`，通用上传存 `uploads/`
- **前端**：EJS 模板在 `views/`，静态资源在 `public/`
- **旧文件**：`server.js.bak` 为重构前的旧代码（约 1200 行），可安全删除

## 注意事项

- 修改 `config.js` 中的明文值时，下次启动 `configManager.js` 会自动加密写入 `ENC(...)` 格式
- 数据库表 `nav_categories.category` 有唯一约束，重复添加分类会报错
- 所有输入都经过 `sanitizeStr` / `sanitizeUrl` 清洗（`src/utils/security.js`）
- 所有管理路由均有鉴权保护，`/admin/addLink`, `/admin/updateLink`, `/admin/deleteLink`, `/admin/batch-delete` 均已添加 `requireLogin`
- 超管专属路由使用 `requireSuperAdmin`，权限不足返回 403（原内联 HTML+JS 响应已修复）
