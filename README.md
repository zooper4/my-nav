# 网址导航项目 (YC Web Nav)

## 环境要求
- Node.js (建议 v14 以上)

## 快速开始

1. **安装依赖**
   ```bash
   npm install
   ```

2. **启动服务器**
   ```bash
   npm start
   ```
   或者
   ```bash
   node server.js
   ```

3. **访问**
   - 前台首页: http://localhost:3000
   - 后台登录: http://localhost:3000/login

## 默认管理员账号
- 用户名: `admin`
- 密码: `123456`

## 目录结构
- `server.js`: 后端入口文件
- `nav.db`: SQLite 数据库文件 (自动生成)
- `public/`: 静态资源 (CSS, 图片等)
- `views/`: EJS 模板文件
