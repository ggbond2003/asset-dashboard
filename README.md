# 资产管家

一个纯前端资产总览网站，可以录入 CNY/HKD/USD/SGD 资产，并按每日汇率折算成人民币。

## 部署方式

这个目录可以直接部署为静态网站：

- Vercel：导入此目录，Framework 选择 Other，Output Directory 保持当前目录。
- Netlify：把此目录拖到 Netlify Drop，或导入 Git 仓库；`netlify.toml` 已配置发布目录。
- GitHub Pages：把此目录内容放到仓库根目录，Pages 选择从默认分支根目录发布。

## 数据说明

未配置 Supabase 时，资产数据保存在浏览器本地存储中。

配置 Supabase 后，用户可以用邮箱和密码注册/登录；每个用户的资产会存入云端，并通过 Row Level Security 隔离。

## Supabase 配置

1. 新建 Supabase 项目。
2. 打开 SQL Editor，执行 `supabase-schema.sql`。
3. 在 Project Settings / API 找到 Project URL 和 anon/public key。
4. 编辑 `supabase-config.js`：

```js
window.SUPABASE_CONFIG = {
  url: "https://你的项目.supabase.co",
  anonKey: "你的 anon public key",
};
```

5. 重新部署网站。

首次登录后如果云端没有资产，可以点击“导入本机数据”，把当前浏览器里的本机资产同步到当前账号。
