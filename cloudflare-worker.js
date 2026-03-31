/**
 * 观墨草书查询 - Cloudflare Workers 反向代理
 * 
 * 将所有请求转发到 guanmo.vercel.app
 * 国内用户通过此 Worker 访问，绕过 Vercel 在国内的访问限制
 * 
 * 部署到 Cloudflare Workers 后，会得到类似：
 * https://guanmo.你的子域名.workers.dev
 */

const UPSTREAM = "https://guanmo.vercel.app";

addEventListener("fetch", (event) => {
  event.respondWith(handleRequest(event.request));
});

async function handleRequest(request) {
  const url = new URL(request.url);

  // 构建目标 URL（替换 host，保留 path + query）
  const targetUrl = UPSTREAM + url.pathname + url.search;

  // 构建转发请求
  const newRequest = new Request(targetUrl, {
    method: request.method,
    headers: buildHeaders(request.headers, url),
    body: request.method !== "GET" && request.method !== "HEAD"
      ? request.body
      : undefined,
    redirect: "follow",
  });

  try {
    const response = await fetch(newRequest);

    // 复制响应头，并修复 CORS，确保浏览器能正常处理
    const newHeaders = new Headers(response.headers);
    newHeaders.set("Access-Control-Allow-Origin", "*");
    // 移除可能导致问题的安全头
    newHeaders.delete("content-security-policy");
    newHeaders.delete("x-frame-options");

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: newHeaders,
    });
  } catch (err) {
    return new Response(
      `<html><body style="font-family:sans-serif;text-align:center;padding:50px">
        <h2>⚠️ 代理请求失败</h2>
        <p>无法连接到上游服务器：${UPSTREAM}</p>
        <p style="color:#888;font-size:12px">${err.message}</p>
      </body></html>`,
      {
        status: 502,
        headers: { "content-type": "text/html;charset=utf-8" },
      }
    );
  }
}

function buildHeaders(originalHeaders, url) {
  const headers = new Headers(originalHeaders);
  // 设置正确的 Host，避免 Vercel 返回 404
  headers.set("Host", "guanmo.vercel.app");
  // 保留真实客户端 IP（可选，Vercel 日志用）
  // headers.set("X-Forwarded-For", ...)
  return headers;
}
