import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const STATUS_LABEL = {
  todo: '待讨论',
  doing: '讨论中',
  done: '已敲定',
  rejected: '已否决',
};

function readStdin() {
  return new Promise((resolve) => {
    let raw = '';
    process.stdin.setEncoding('utf-8');
    process.stdin.on('data', (chunk) => { raw += chunk; });
    process.stdin.on('end', () => resolve(raw));
    process.stdin.on('error', () => resolve(''));
  });
}

function collectStatsAndNotes(nodes, stats, notes, pathPrefix = '') {
  if (!Array.isArray(nodes)) return;
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    const st = STATUS_LABEL[node.status] ? node.status : 'todo';
    stats[st] += 1;
    const label = pathPrefix ? `${pathPrefix} / ${node.title}` : String(node.title || '');
    if (typeof node.note === 'string' && node.note.trim()) {
      notes.push(`- [${STATUS_LABEL[st]}] ${label}：${node.note.trim()}`);
    }
    if (Array.isArray(node.children) && node.children.length) {
      collectStatsAndNotes(node.children, stats, notes, label);
    }
  }
}

async function main() {
  try {
    const raw = await readStdin();
    if (!raw.trim()) {
      process.stdout.write('{}');
      return;
    }
    const payload = JSON.parse(raw);
    const convId = payload.conversationId || '';
    const artifactDir = payload.artifactDirectoryPath || (convId ? join(homedir(), '.gemini', 'antigravity', 'brain', convId) : '');
    if (!artifactDir) {
      process.stdout.write('{}');
      return;
    }
    const boardPath = join(artifactDir, 'decision_board.json');
    if (!existsSync(boardPath)) {
      process.stdout.write('{}');
      return;
    }
    const board = JSON.parse(readFileSync(boardPath, 'utf-8'));
    if (!board || board.userDirty !== true) {
      process.stdout.write('{}');
      return;
    }

    const changes = Array.isArray(board.userChanges) ? board.userChanges.slice(-20) : [];
    const stats = { done: 0, doing: 0, todo: 0, rejected: 0 };
    const notes = [];
    collectStatsAndNotes(board.nodes, stats, notes);

    // Clear dirty flag atomically so subsequent turns don't re-inject.
    const cleaned = { ...board, userDirty: false, userChanges: [] };
    const tmpPath = `${boardPath}.${process.pid}.tmp`;
    writeFileSync(tmpPath, JSON.stringify(cleaned, null, 2), 'utf-8');
    renameSync(tmpPath, boardPath);

    const lines = [
      `[决策导图同步] 用户刚刚在右侧「决策导图」面板修改了本对话的导图（${boardPath}）。`,
      `当前进度：已敲定 ${stats.done} · 讨论中 ${stats.doing} · 待讨论 ${stats.todo} · 已否决 ${stats.rejected}`,
    ];
    if (changes.length) {
      lines.push('用户在面板中的最新操作：');
      for (const c of changes) {
        lines.push(`- ${typeof c === 'string' ? c : (c?.text || JSON.stringify(c))}`);
      }
    }
    if (notes.length) {
      lines.push('当前带用户批注的节点：');
      lines.push(...notes.slice(0, 12));
    }
    lines.push('请优先参考这些最新勾选与批注继续对话；如本轮又敲定了新项，请同步更新 decision_board.json（保留用户批注）。');

    process.stdout.write(JSON.stringify({
      injectSteps: [
        {
          systemMessage: {
            systemMessage: lines.join('\n'),
          },
        },
      ],
    }));
  } catch {
    process.stdout.write('{}');
  }
}

main();
