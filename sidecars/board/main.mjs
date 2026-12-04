import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Response, SidecarApp } from 'sidecar_sdk';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ID_RE = /^[0-9a-f-]{8,64}$/i;
const VALID_STATUS = new Set(['todo', 'doing', 'done', 'rejected']);

const STATIC = {
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'application/javascript; charset=utf-8'],
};

function resolveAppDataDir(convId) {
  const execData = process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR;
  if (execData) {
    for (let d = execData; d !== dirname(d); d = dirname(d)) {
      if (basename(d) === 'sidecar_data') {
        return dirname(d);
      }
    }
  }
  const candidates = [
    join(homedir(), '.gemini', 'antigravity'),
    join(homedir(), '.gemini', 'antigravity-ide'),
    join(homedir(), '.gemini', 'antigravity-cli'),
  ];
  if (convId) {
    for (const dir of candidates) {
      if (existsSync(join(dir, 'brain', convId))) return dir;
    }
  }
  for (const dir of candidates) {
    if (existsSync(join(dir, 'brain'))) return dir;
  }
  return candidates[0];
}

function boardFilePath(convId) {
  const appData = resolveAppDataDir(convId);
  return join(appData, 'brain', convId, 'decision_board.json');
}

function sanitizeNode(raw, fallbackId) {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 64) : fallbackId;
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 200) : '未命名节点';
  const status = VALID_STATUS.has(raw.status) ? raw.status : 'todo';
  const decision = typeof raw.decision === 'string' ? raw.decision.slice(0, 1000) : '';
  const note = typeof raw.note === 'string' ? raw.note.slice(0, 1000) : '';
  const children = Array.isArray(raw.children)
    ? raw.children
        .map((c, idx) => sanitizeNode(c, `${id}-${idx + 1}`))
        .filter(Boolean)
    : [];
  const node = { id, title: title || '未命名节点', status, decision, note };
  if (children.length > 0) node.children = children;
  return node;
}

function sanitizeBoard(raw) {
  const title = typeof raw?.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 160) : '决策导图';
  const subtitle = typeof raw?.subtitle === 'string' ? raw.subtitle.trim().slice(0, 300) : '';
  const nodes = Array.isArray(raw?.nodes)
    ? raw.nodes.map((n, idx) => sanitizeNode(n, `n${idx + 1}`)).filter(Boolean)
    : [];
  return {
    version: 1,
    title,
    subtitle,
    updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    updatedBy: raw?.updatedBy === 'user' ? 'user' : 'ai',
    userDirty: Boolean(raw?.userDirty),
    userChanges: Array.isArray(raw?.userChanges) ? raw.userChanges.slice(-30) : [],
    nodes,
  };
}

function readBoard(filePath) {
  if (!existsSync(filePath)) return { exists: false, board: null, etag: 'empty' };
  const st = statSync(filePath);
  const etag = `${Math.floor(st.mtimeMs)}:${st.size}`;
  const raw = JSON.parse(readFileSync(filePath, 'utf-8'));
  return { exists: true, board: sanitizeBoard(raw), etag };
}

function writeBoardAtomic(filePath, board) {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmpPath, JSON.stringify(board, null, 2), 'utf-8');
  renameSync(tmpPath, filePath);
  const st = statSync(filePath);
  return `${Math.floor(st.mtimeMs)}:${st.size}`;
}

const app = new SidecarApp();

app.page('/', () => new Response(readFileSync(join(__dirname, 'index.html'), 'utf-8'), {
  contentType: 'text/html; charset=utf-8',
  headers: { 'Cache-Control': 'no-store' },
}));

for (const [route, [file, contentType]] of Object.entries(STATIC)) {
  app.api(
    route,
    () => new Response(readFileSync(join(__dirname, file), 'utf-8'), {
      contentType,
      headers: { 'Cache-Control': 'no-store' },
    }),
    'GET',
  );
}

app.api('/api/board', (data) => {
  const conv = String(data.conversationId || app.config.conversationId || '').trim();
  if (!conv || !ID_RE.test(conv)) {
    return { conversationId: null, exists: false, board: null, etag: 'none' };
  }
  const filePath = boardFilePath(conv);
  if (!existsSync(filePath)) {
    return { conversationId: conv, exists: false, board: null, etag: 'empty' };
  }
  const st = statSync(filePath);
  const etag = `${Math.floor(st.mtimeMs)}:${st.size}`;
  if (data.etag && data.etag === etag) {
    return { conversationId: conv, exists: true, unchanged: true, etag };
  }
  try {
    const raw = JSON.parse(readFileSync(filePath, 'utf-8'));
    return { conversationId: conv, exists: true, board: sanitizeBoard(raw), etag };
  } catch (err) {
    return { conversationId: conv, exists: false, board: null, error: `JSON 解析失败: ${err.message}`, etag: 'error' };
  }
}, 'GET');

app.api('/api/board', (data) => {
  const conv = String(data.conversationId || app.config.conversationId || '').trim();
  if (!conv || !ID_RE.test(conv)) {
    return new Response(JSON.stringify({ error: 'invalid conversationId' }), {
      status: 400,
      contentType: 'application/json',
    });
  }
  if (!data.board || typeof data.board !== 'object') {
    return new Response(JSON.stringify({ error: 'missing board payload' }), {
      status: 400,
      contentType: 'application/json',
    });
  }

  const filePath = boardFilePath(conv);
  let prevChanges = [];
  if (existsSync(filePath)) {
    try {
      const prev = JSON.parse(readFileSync(filePath, 'utf-8'));
      if (prev && prev.userDirty && Array.isArray(prev.userChanges)) {
        prevChanges = prev.userChanges.slice(-25);
      }
    } catch {
      // Ignore malformed previous file on user overwrite
    }
  }

  const summary = typeof data.changeSummary === 'string' && data.changeSummary.trim()
    ? data.changeSummary.trim().slice(0, 240)
    : '';
  const nextChanges = summary
    ? [...prevChanges, { at: new Date().toISOString(), text: summary }].slice(-30)
    : prevChanges;

  const clean = sanitizeBoard(data.board);
  const nextBoard = {
    ...clean,
    updatedAt: new Date().toISOString(),
    updatedBy: 'user',
    userDirty: true,
    userChanges: nextChanges,
  };

  const etag = writeBoardAtomic(filePath, nextBoard);
  return { ok: true, conversationId: conv, board: nextBoard, etag };
}, 'POST');

app.run();
