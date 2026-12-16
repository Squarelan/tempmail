import DOMPurify from 'dompurify';

/**
 * 清洗邮件 HTML 并构造严格隔离的 srcdoc 文档：
 * - 使用 DOMPurify 移除 script/iframe/object/form/meta/事件属性/javascript: 链接
 * - 默认禁止远程图片（防止跟踪像素泄露用户真实 IP / Referer），允许用户点击按钮后手动加载
 * - 所有链接强制 target="_blank" rel="noopener noreferrer"
 */
export function buildSafeEmailSrcDoc(
  rawHtml: string,
  options: { allowRemoteImages: boolean; darkMode: boolean },
): { srcDoc: string; hasBlockedImages: boolean } {
  let hasBlockedImages = false;

  const clean = DOMPurify.sanitize(rawHtml, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'meta', 'base', 'applet'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus', 'formaction'],
    ALLOW_DATA_ATTR: false,
  });

  // 在隔离的 DOMParser 文档中处理外链图片与链接安全属性
  const doc = new DOMParser().parseFromString(clean, 'text/html');

  doc.querySelectorAll('a[href]').forEach((el) => {
    const href = (el.getAttribute('href') || '').trim();
    if (/^(javascript|vbscript|data):/i.test(href)) {
      el.removeAttribute('href');
    } else {
      el.setAttribute('target', '_blank');
      el.setAttribute('rel', 'noopener noreferrer');
    }
  });

  if (!options.allowRemoteImages) {
    doc.querySelectorAll('img[src]').forEach((img) => {
      const src = (img.getAttribute('src') || '').trim();
      if (/^https?:\/\//i.test(src) || src.startsWith('//')) {
        hasBlockedImages = true;
        img.removeAttribute('src');
        img.setAttribute('alt', img.getAttribute('alt') || '[已拦截远程图片]');
        img.setAttribute(
          'style',
          'display:inline-block;padding:4px 8px;border:1px dashed #94a3b8;border-radius:6px;font-size:12px;color:#64748b;background:rgba(148,163,184,0.08);',
        );
      }
    });
  }

  const imgSrcPolicy = options.allowRemoteImages ? 'https: http: data: cid:' : 'data:';
  const csp = `default-src 'none'; img-src ${imgSrcPolicy}; style-src 'unsafe-inline'; font-src data:;`;

  const baseStyles = options.darkMode
    ? `html,body{margin:0;padding:16px 20px;background:#ffffff;color:#0f172a;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",sans-serif;font-size:14px;line-height:1.65;word-break:break-word;}img{max-width:100%;height:auto;}table{max-width:100%;}pre{overflow-x:auto;}`
    : `html,body{margin:0;padding:16px 20px;background:#ffffff;color:#0f172a;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",sans-serif;font-size:14px;line-height:1.65;word-break:break-word;}img{max-width:100%;height:auto;}table{max-width:100%;}pre{overflow-x:auto;}`;

  const srcDoc = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <base target="_blank" />
  <style>${baseStyles}</style>
</head>
<body>${doc.body.innerHTML}</body>
</html>`;

  return { srcDoc, hasBlockedImages };
}
