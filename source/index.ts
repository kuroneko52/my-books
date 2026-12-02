import { Hono, type MiddlewareHandler } from 'hono';
import { createRemoteJWKSet, jwtVerify } from 'jose';

type Bindings = {
  DB: D1Database;
  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
};

type Post = { id: string; body: string; created_at: string; updated_at: string };

const app = new Hono<{ Bindings: Bindings }>();
const MAX_POST_LENGTH = 20_000;

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!);
}

function page(title: string, isAdmin = false): string {
  const adminControls = isAdmin ? `
    <form id="post-form">
      <label for="body">投稿</label>
      <textarea id="body" name="body" maxlength="${MAX_POST_LENGTH}" required placeholder="本のこと、読書のことを自由に書く"></textarea>
      <div class="form-actions"><small id="form-status" aria-live="polite"></small><button type="submit">投稿</button></div>
    </form>` : '';

  return `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark"><title>${escapeHtml(title)}</title>
  <style>
    :root{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color-scheme:light dark}*{box-sizing:border-box}
    body{max-width:760px;margin:0 auto;padding:24px 16px 40px;line-height:1.6}header{border-bottom:1px solid #8885;margin-bottom:20px}
    h1{font-size:1.5rem}.toolbar{display:flex;gap:8px;margin:16px 0}.toolbar input{flex:1;min-width:0}
    input,textarea,button{font:inherit;padding:9px 11px;border:1px solid #8888;border-radius:8px}button{cursor:pointer}button:disabled{cursor:wait;opacity:.65}
    #timeline{display:flex;flex-direction:column;gap:14px}.post{border:1px solid #8885;border-radius:10px;padding:14px;overflow-wrap:anywhere}
    .post time{font-size:.85rem;opacity:.7}.post-body{white-space:pre-wrap;margin:8px 0}.links{display:flex;flex-direction:column;gap:8px;margin-top:10px}
    .link-card{display:flex;flex-direction:column;gap:2px;border:1px solid #8885;border-radius:8px;padding:10px;text-decoration:none;min-height:60px;overflow:hidden}.link-card:hover{background:#8881}
    .link-card-title{font-weight:700;display:block}.link-card-url{display:block;font-size:.88rem;opacity:.75;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .post-actions{display:flex;gap:8px;justify-content:flex-end}.post-actions button{font-size:.9rem}.empty{opacity:.7;text-align:center;padding:32px}
    #post-form{position:sticky;bottom:0;background:Canvas;padding:14px 0 0;margin-top:20px;border-top:1px solid #8885}
    textarea{display:block;width:100%;min-height:110px;resize:vertical;margin:8px 0}.form-actions{display:flex;justify-content:space-between;align-items:center}
    .post-edit-form{margin:14px 0}.post-edit-form label{display:block;font-weight:600}.post-edit-form textarea{min-height:320px;line-height:1.6}
    .post-edit-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.post-edit-status{margin-right:auto;opacity:.8}
    @media(max-width:480px){.post-edit-form textarea{min-height:240px}}
    @media(prefers-reduced-motion:no-preference){html{scroll-behavior:smooth}}
  </style>
</head>
<body data-admin="${isAdmin ? 'true' : 'false'}">
  <header><h1>${escapeHtml(title)}</h1><p>古い投稿から新しい投稿へ、時系列で並ぶ個人のライブラリ。</p></header>
  <div class="toolbar"><input id="search" type="search" placeholder="投稿を検索" aria-label="投稿を検索"><button id="search-clear" type="button">クリア</button></div>
  <main id="timeline" aria-live="polite"><p class="empty">読み込み中…</p></main>
  ${adminControls}
  <script>
    (() => {
      const isAdmin = document.body.dataset.admin === 'true';
      const timeline = document.querySelector('#timeline');
      const search = document.querySelector('#search');
      const escape = (value) => value.replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
      const urlsIn = (body) => [...new Set(body.match(/https?:\\/\\/[^\\s<>"']+/g) || [])];
      const renderPost = (post) => {
        const urls = urlsIn(post.body);
        const visibleBody = post.body.replace(/https?:\\/\\/[^\\s<>"']+/g, '').replace(/[ \\t]+\\n/g, '\\n').replace(/\\n{3,}/g, '\\n\\n').trim();
        const bodyHtml = visibleBody ? '<div class="post-body">' + escape(visibleBody) + '</div>' : '<div class="post-body" hidden></div>';
        const links = urls.map((url) => {
          let parsed;
          try { parsed = new URL(url); if (!['http:', 'https:'].includes(parsed.protocol)) return ''; }
          catch { return ''; }
          return '<a class="link-card" href="' + escape(url) + '" target="_blank" rel="noopener noreferrer"><span class="link-card-title">' + escape(parsed.hostname) + '</span><span class="link-card-url">' + escape(url) + '</span></a>';
        }).join('');
        const date = new Date(post.created_at);
        const actions = isAdmin ? '<div class="post-actions"><button data-edit="' + escape(post.id) + '">編集</button><button data-delete="' + escape(post.id) + '">削除</button></div>' : '';
        return '<article class="post" data-id="' + escape(post.id) + '" data-body="' + escape(post.body) + '"><time datetime="' + escape(post.created_at) + '">' + escape(new Intl.DateTimeFormat('ja-JP',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Tokyo'}).format(date)) + '</time>' + bodyHtml + '<div class="links">' + links + '</div>' + actions + '</article>';
      };
      async function load(scrollToLatest = true) {
        const query = search.value.trim();
        const response = await fetch('/api/posts' + (query ? '?q=' + encodeURIComponent(query) : ''));
        if (!response.ok) { timeline.innerHTML = '<p class="empty">投稿を読み込めませんでした。</p>'; return; }
        const posts = await response.json();
        timeline.innerHTML = posts.length ? posts.map(renderPost).join('') : '<p class="empty">投稿はありません。</p>';
        if (!query && scrollToLatest) window.scrollTo(0, document.body.scrollHeight);
      }
      let timer;
      search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(load, 200); });
      document.querySelector('#search-clear').addEventListener('click', () => { search.value = ''; load(); });
      if (isAdmin) {
        const form = document.querySelector('#post-form');
        const textarea = document.querySelector('#body');
        const status = document.querySelector('#form-status');
        form.addEventListener('submit', async (event) => {
          event.preventDefault(); status.textContent = '投稿中…';
          const response = await fetch('/admin/api/posts', {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({body:textarea.value})});
          status.textContent = response.ok ? '投稿しました' : '投稿に失敗しました';
          if (response.ok) { textarea.value = ''; search.value = ''; await load(); }
        });
        timeline.addEventListener('click', async (event) => {
          const button = event.target.closest('button'); if (!button) return;
          const article = button.closest('.post'); if (!article) return;
          const id = article.dataset.id;
          if (button.dataset.edit) {
            const postBody = article.querySelector('.post-body');
            const links = article.querySelector('.links');
            const actions = article.querySelector('.post-actions');
            if (!postBody || !links || !actions || article.querySelector('.post-edit-form')) return;
            const editor = document.createElement('form');
            editor.className = 'post-edit-form';
            editor.innerHTML = '<label>投稿本文<textarea maxlength="' + ${MAX_POST_LENGTH} + '" required></textarea></label><div class="post-edit-actions"><small class="post-edit-status" aria-live="polite"></small><button type="submit">保存</button><button type="button" data-cancel>キャンセル</button></div>';
            const editTextarea = editor.querySelector('textarea');
            editTextarea.value = article.dataset.body;
            postBody.hidden = true;
            links.hidden = true;
            actions.hidden = true;
            article.insertBefore(editor, actions);
            editTextarea.focus();
            editTextarea.setSelectionRange(editTextarea.value.length, editTextarea.value.length);
            editor.addEventListener('keydown', (keyEvent) => {
              if (keyEvent.key === 'Escape') { keyEvent.preventDefault(); editor.querySelector('[data-cancel]').click(); }
              else if (keyEvent.key === 'Enter' && (keyEvent.ctrlKey || keyEvent.metaKey)) { keyEvent.preventDefault(); editor.requestSubmit(); }
            });
            editor.addEventListener('click', (clickEvent) => {
              if (!clickEvent.target.closest('[data-cancel]')) return;
              editor.remove(); postBody.hidden = false; links.hidden = false; actions.hidden = false; button.focus();
            });
            editor.addEventListener('submit', async (submitEvent) => {
              submitEvent.preventDefault();
              const editStatus = editor.querySelector('.post-edit-status');
              const editorButtons = [...editor.querySelectorAll('button')];
              editStatus.textContent = '保存中…';
              editorButtons.forEach((editorButton) => { editorButton.disabled = true; });
              let response;
              try {
                response = await fetch('/admin/api/posts/' + encodeURIComponent(id), {method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({body:editTextarea.value})});
              } catch {
                editStatus.textContent = '保存に失敗しました。通信状況を確認してください。';
                editorButtons.forEach((editorButton) => { editorButton.disabled = false; });
                return;
              }
              if (!response.ok) {
                editStatus.textContent = '保存できませんでした。本文が空でないか、文字数をご確認ください。';
                editorButtons.forEach((editorButton) => { editorButton.disabled = false; });
                return;
              }
              await load(false).catch(() => { editStatus.textContent = '保存しました。投稿一覧の更新に失敗しました。'; });
            });
            return;
          }
          if (button.dataset.delete && confirm('この投稿を削除しますか？')) {
            const response = await fetch('/admin/api/posts/' + encodeURIComponent(id), {method:'DELETE'});
            if (!response.ok) alert('削除できませんでした'); else await load();
          }
        });
      }
      load().catch(() => { timeline.innerHTML = '<p class="empty">投稿を読み込めませんでした。</p>'; });
    })();
  </script>
</body>
</html>`;
}

const requireAccess: MiddlewareHandler<{ Bindings: Bindings }> = async (c, next) => {
  const teamDomain = c.env.CF_ACCESS_TEAM_DOMAIN;
  const audience = c.env.CF_ACCESS_AUD;
  const token = c.req.header('cf-access-jwt-assertion');
  if (!teamDomain || !audience || !token) return c.text('Unauthorized', 401);
  try {
    const issuer = `https://${teamDomain}`;
    const jwks = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));
    await jwtVerify(token, jwks, { issuer, audience });
    await next();
  } catch {
    return c.text('Unauthorized', 401);
  }
};

app.get('/', (c) => c.html(page('kuroneko-books')));
app.get('/admin', requireAccess, (c) => c.html(page('kuroneko-books — 管理', true)));
app.get('/api/posts', async (c) => {
  const query = c.req.query('q')?.trim();
  let result;
  if (query) {
    const escaped = query.replace(/[!%_]/g, (character) => `!${character}`);
    result = await c.env.DB.prepare("SELECT id, body, created_at, updated_at FROM posts WHERE body LIKE ? ESCAPE '!' ORDER BY created_at ASC, id ASC LIMIT 500")
      .bind(`%${escaped}%`).all<Post>();
  } else {
    result = await c.env.DB.prepare('SELECT id, body, created_at, updated_at FROM posts ORDER BY created_at DESC, id DESC LIMIT 500').all<Post>();
    result.results.reverse();
  }
  return c.json(result.results);
});

app.post('/admin/api/posts', requireAccess, async (c) => {
  const input = await c.req.json<{ body?: unknown }>().catch(() => null);
  if (typeof input?.body !== 'string' || !input.body.trim() || input.body.length > MAX_POST_LENGTH) {
    return c.json({ error: `body must be 1-${MAX_POST_LENGTH} characters` }, 400);
  }
  const now = new Date().toISOString();
  const post: Post = { id: crypto.randomUUID(), body: input.body, created_at: now, updated_at: now };
  await c.env.DB.prepare('INSERT INTO posts (id, body, created_at, updated_at) VALUES (?, ?, ?, ?)')
    .bind(post.id, post.body, post.created_at, post.updated_at).run();
  return c.json(post, 201);
});

app.put('/admin/api/posts/:id', requireAccess, async (c) => {
  const input = await c.req.json<{ body?: unknown }>().catch(() => null);
  if (typeof input?.body !== 'string' || !input.body.trim() || input.body.length > MAX_POST_LENGTH) {
    return c.json({ error: `body must be 1-${MAX_POST_LENGTH} characters` }, 400);
  }
  const updatedAt = new Date().toISOString();
  const result = await c.env.DB.prepare('UPDATE posts SET body = ?, updated_at = ? WHERE id = ?')
    .bind(input.body, updatedAt, c.req.param('id')).run();
  if (!result.meta.changes) return c.json({ error: 'Post not found' }, 404);
  return c.json({ ok: true });
});

app.delete('/admin/api/posts/:id', requireAccess, async (c) => {
  const result = await c.env.DB.prepare('DELETE FROM posts WHERE id = ?').bind(c.req.param('id')).run();
  if (!result.meta.changes) return c.json({ error: 'Post not found' }, 404);
  return c.body(null, 204);
});

app.notFound((c) => c.text('Not Found', 404));
app.onError((error, c) => {
  console.error(error);
  return c.text('Internal Server Error', 500);
});

export default app;
