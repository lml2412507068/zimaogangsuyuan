/* 网关 API 封装：统一错误消息，便于页面直接展示 */

export async function api(path, opts) {
  const res = await fetch(path, opts);
  let body = null;
  try {
    body = await res.json();
  } catch (e) {
    body = null;
  }
  if (!res.ok) throw new Error((body && body.error) || '接口请求失败（' + res.status + '）');
  return body;
}

export function postJson(path, data, method) {
  return api(path, {
    method: method || 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}
