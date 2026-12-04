(() => {
  const POLL_MS = 1800;
  const STATUS_LABEL = { todo: '待讨论', doing: '讨论中', done: '已敲定', rejected: '已否决' };
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const currentConv = () => window.sidecar?.conversationId || params.get('conversationId') || '';

  // Uniform 1.8px-stroke vector icons (zero emoji)
  const ICON = {
    chevron: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5L10.5 8L6 12.5"/></svg>',
    check: '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 8.4L6.6 11.8L13 4.6"/></svg>',
    dot: '<svg width="8" height="8" viewBox="0 0 8 8" fill="currentColor"><circle cx="4" cy="4" r="3"/></svg>',
    cross: '<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M4.5 4.5L11.5 11.5M11.5 4.5L4.5 11.5"/></svg>',
    plus: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    chat: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
    trash: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>',
  };

  const state = {
    conv: '',
    loaded: false,
    board: null,
    etag: '',
    filter: 'all', // 'all' | 'open' | 'done' | 'rejected'
    openGroups: new Set(),
    groupsInited: false,
    openRejectedGroups: new Set(),
    expandedItemId: null,
    saving: false,
    typing: false,
    toastTimer: null,
  };

  // ---------- theme sync ----------
  function syncScheme() {
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;visibility:hidden;color:var(--background, #f4f6fa)';
    document.documentElement.appendChild(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    const nums = (c.match(/[\d.]+/g) || []).map(Number);
    if (nums.length < 3) return;
    const scale = c.startsWith('color(') ? 1 : 255;
    const [r, g, b] = nums.slice(0, 3).map((v) => v / scale);
    document.documentElement.classList.toggle('dark', 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.45);
  }
  window.addEventListener('message', (e) => {
    if (e.data?.type === 'theme-change') setTimeout(syncScheme, 20);
  });
  syncScheme();

  // ---------- helpers ----------
  const esc = (s) => String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const uid = () => 'n' + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 5);

  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => el.classList.add('hidden'), 1900);
  }

  async function apiFetch(path, options = {}) {
    const f = window.sidecar?.fetch ? window.sidecar.fetch.bind(window.sidecar) : fetch;
    const res = await f(path, options);
    if (!res.ok) throw new Error(`${path}: ${res.status}`);
    return res.json();
  }

  function walk(nodes, fn, parent = null, trail = []) {
    if (!Array.isArray(nodes)) return false;
    for (let i = 0; i < nodes.length; i += 1) {
      const n = nodes[i];
      const nextTrail = [...trail, n.title];
      if (fn(n, { parent, list: nodes, index: i, trail: nextTrail }) === true) return true;
      if (Array.isArray(n.children) && n.children.length) {
        if (walk(n.children, fn, n, nextTrail) === true) return true;
      }
    }
    return false;
  }

  function findNode(id) {
    if (!state.board || !id) return null;
    let res = null;
    walk(state.board.nodes, (node, ctx) => {
      if (node.id === id) { res = { node, ...ctx }; return true; }
      return false;
    });
    return res;
  }

  function countItems(nodes) {
    const stats = { open: 0, done: 0, rejected: 0, total: 0 };
    const visit = (list) => {
      for (const n of list || []) {
        const kids = Array.isArray(n.children) && n.children.length ? n.children : null;
        if (kids) {
          visit(kids);
        } else {
          stats.total += 1;
          if (n.status === 'done') stats.done += 1;
          else if (n.status === 'rejected') stats.rejected += 1;
          else stats.open += 1;
        }
      }
    };
    visit(nodes);
    return stats;
  }

  function groupStats(group) {
    const kids = Array.isArray(group.children) && group.children.length ? group.children : null;
    if (!kids) {
      const done = group.status === 'done' ? 1 : 0;
      const rej = group.status === 'rejected' ? 1 : 0;
      return { done, active: 1 - rej, rejected: rej, hasDoing: group.status === 'doing', allDone: done === 1 };
    }
    const s = countItems(kids);
    let hasDoing = group.status === 'doing';
    walk(kids, (n) => { if (n.status === 'doing') { hasDoing = true; return true; } return false; });
    const active = s.open + s.done;
    return { done: s.done, active, rejected: s.rejected, hasDoing, allDone: active > 0 && s.open === 0 };
  }

  function initDefaultOpenGroups() {
    if (state.groupsInited || !state.board) return;
    state.groupsInited = true;
    state.openGroups.clear();
    const groups = state.board.nodes || [];
    let openedAny = false;
    for (const g of groups) {
      if (groupStats(g).hasDoing) {
        state.openGroups.add(g.id);
        openedAny = true;
      }
    }
    if (!openedAny) {
      for (const g of groups) {
        if (!groupStats(g).allDone) {
          state.openGroups.add(g.id);
          openedAny = true;
          break;
        }
      }
    }
    if (!openedAny && groups.length) state.openGroups.add(groups[0].id);
  }

  function matchesFilter(node) {
    if (state.filter === 'all') return true;
    const matchSelf = (st) => {
      if (state.filter === 'open') return st === 'todo' || st === 'doing';
      if (state.filter === 'done') return st === 'done';
      if (state.filter === 'rejected') return st === 'rejected';
      return true;
    };
    if (matchSelf(node.status || 'todo')) return true;
    if (Array.isArray(node.children)) return node.children.some(matchesFilter);
    return false;
  }

  // ---------- persistence ----------
  async function saveBoard(changeSummary) {
    const conv = currentConv();
    if (!conv || !state.board) return;
    state.saving = true;
    try {
      const res = await apiFetch('/api/board', {
        method: 'POST',
        body: JSON.stringify({ conversationId: conv, board: state.board, changeSummary }),
      });
      state.board = res.board;
      state.etag = res.etag;
      render();
    } catch (err) {
      showToast(`保存失败：${err.message}`);
    } finally {
      state.saving = false;
    }
  }

  async function poll() {
    if (state.saving || state.typing) return;
    const conv = currentConv();
    if (!conv) {
      if (!state.loaded) { state.loaded = true; render(); }
      return;
    }
    if (conv !== state.conv) {
      state.conv = conv;
      state.etag = '';
      state.loaded = false;
      state.groupsInited = false;
      state.expandedItemId = null;
    }
    try {
      const q = new URLSearchParams({ conversationId: conv });
      if (state.etag) q.set('etag', state.etag);
      const res = await apiFetch(`/api/board?${q.toString()}`, { method: 'GET' });
      if (res.unchanged && state.loaded) return;
      state.etag = res.etag || '';
      if (!res.exists || !res.board) {
        const shouldRender = !state.loaded || state.board !== null;
        state.loaded = true;
        state.board = null;
        state.groupsInited = false;
        if (shouldRender) render();
        return;
      }
      state.loaded = true;
      state.board = res.board;
      initDefaultOpenGroups();
      render();
    } catch {
      if (!state.loaded) { state.loaded = true; render(); }
    }
  }

  // ---------- chat & markdown ----------
  async function sendToChat(message) {
    const conv = currentConv();
    if (window.sidecar?.agent?.sendMessage && conv) {
      try {
        await window.sidecar.agent.sendMessage(message, conv);
        showToast('已发到左侧对话');
        return;
      } catch {
        // fallback below
      }
    }
    try {
      await navigator.clipboard.writeText(message);
      showToast('已复制，直接粘贴发送即可');
    } catch {
      showToast('请在左侧对话提及该事项');
    }
  }

  function toMarkdown() {
    if (!state.board) return '';
    const lines = [`# ${state.board.title}`, ''];
    const dump = (nodes, depth) => {
      for (const n of nodes || []) {
        const box = n.status === 'done' ? '[x]' : n.status === 'rejected' ? '[-]' : '[ ]';
        const dec = n.decision ? ` — ${n.decision}` : '';
        const note = n.note ? ` *(批注：${n.note})*` : '';
        lines.push(`${'  '.repeat(depth)}- ${box} ${n.title}${dec}${note}`);
        if (n.children?.length) dump(n.children, depth + 1);
      }
    };
    dump(state.board.nodes, 0);
    return lines.join('\n');
  }

  // ---------- renderers ----------
  function renderItem(node) {
    if (!matchesFilter(node)) return '';
    const st = STATUS_LABEL[node.status] ? node.status : 'todo';
    const isExp = state.expandedItemId === node.id;
    const chkIcon = st === 'done' ? ICON.check : st === 'doing' ? ICON.dot : st === 'rejected' ? ICON.cross : '';
    const hasMeta = Boolean((node.decision && node.decision.trim()) || (node.note && node.note.trim()));
    const kids = (node.children || []).filter(matchesFilter);

    const segBtn = (code, text) =>
      `<button type="button" class="seg-btn st-${code} ${st === code ? 'active' : ''}" data-act="set-st" data-st="${code}" data-id="${esc(node.id)}">${text}</button>`;

    return `<div class="item-block" data-item-id="${esc(node.id)}">
      <div class="item-row st-${st} ${isExp ? 'expanded' : ''}" data-act="toggle-detail" data-id="${esc(node.id)}">
        <button type="button" class="chk ${st}" data-act="check" data-id="${esc(node.id)}" aria-label="勾选 ${esc(node.title)}">${chkIcon}</button>
        <div class="item-content">
          <span class="item-title" data-title-id="${esc(node.id)}">${esc(node.title)}</span>
          ${st === 'doing' ? '<span class="pill doing">讨论中</span>' : ''}
          ${node.note ? '<span class="pill note">有批注</span>' : ''}
        </div>
        <span class="row-tail">${isExp ? '收起' : (hasMeta ? '详情' : '编辑')}</span>
      </div>
      ${isExp ? `
        <div class="detail-card">
          <div class="seg-bar" role="group" aria-label="状态切换">
            ${segBtn('todo', '待讨论')}
            ${segBtn('doing', '讨论中')}
            ${segBtn('done', '已敲定')}
            ${segBtn('rejected', '已否决')}
          </div>
          <div class="field-group">
            <label class="field-lbl">${st === 'rejected' ? '否决原因' : '拍板结论'}</label>
            <textarea class="field-input" rows="2" data-field="decision" data-id="${esc(node.id)}" placeholder="记录已敲定的结论，或说明为什么否决…">${esc(node.decision || '')}</textarea>
          </div>
          <div class="field-group">
            <label class="field-lbl">我的批注（下轮对话自动同步给 AI）</label>
            <input type="text" class="field-input note-input" data-field="note" data-id="${esc(node.id)}" value="${esc(node.note || '')}" placeholder="输入你的补充想法或偏好，回车保存…">
          </div>
          <div class="detail-footer">
            <button type="button" class="btn-danger-ghost" data-act="delete" data-id="${esc(node.id)}">${ICON.trash}<span>删除此项</span></button>
            <button type="button" class="btn-primary" data-act="discuss" data-id="${esc(node.id)}">${ICON.chat}<span>让 AI 聊这项</span></button>
          </div>
        </div>
      ` : ''}
      ${kids.length ? `<div class="sub-list">${kids.map(renderItem).join('')}</div>` : ''}
    </div>`;
  }

  function renderSection(group, index) {
    if (!matchesFilter(group)) return '';
    const hasKids = Array.isArray(group.children) && group.children.length > 0;
    if (!hasKids) return renderItem(group);

    const gs = groupStats(group);
    const forceOpen = state.filter !== 'all';
    const isOpen = forceOpen || state.openGroups.has(group.id);
    const kids = group.children || [];
    const stepNo = String(index + 1).padStart(2, '0');

    let bodyHtml = '';
    if (isOpen) {
      if (state.filter === 'all') {
        const activeKids = kids.filter((k) => k.status !== 'rejected');
        const rejKids = kids.filter((k) => k.status === 'rejected');
        const rejOpen = state.openRejectedGroups.has(group.id);
        bodyHtml = activeKids.map(renderItem).join('');
        if (rejKids.length) {
          bodyHtml += `
            <button type="button" class="rej-fold" data-act="toggle-rej" data-id="${esc(group.id)}">
              <span class="section-chevron ${rejOpen ? 'open' : ''}" style="width:14px;height:14px">${ICON.chevron}</span>
              <span>已否决 ${rejKids.length} 项</span>
            </button>
            ${rejOpen ? rejKids.map(renderItem).join('') : ''}
          `;
        }
        bodyHtml += `
          <div class="quick-add">
            <span aria-hidden="true">${ICON.plus}</span>
            <input type="text" class="add-item-input" data-parent-id="${esc(group.id)}" placeholder="添加事项，回车保存…">
          </div>
        `;
      } else {
        bodyHtml = kids.filter(matchesFilter).map(renderItem).join('');
      }
    }

    const cardCls = gs.hasDoing ? 'is-doing' : (gs.allDone ? 'is-done' : '');
    const badgeCls = gs.allDone ? 'done' : (gs.hasDoing ? 'doing' : '');
    const badgeText = gs.allDone ? `${gs.done}/${gs.active} 已完成` : (gs.hasDoing ? `讨论中 ${gs.done}/${gs.active}` : `${gs.done}/${gs.active}`);

    return `<section class="section-card ${cardCls}" data-group-id="${esc(group.id)}">
      <div class="section-head" data-act="toggle-group" data-id="${esc(group.id)}">
        <span class="step-badge">${stepNo}</span>
        <div class="section-title-wrap">
          <span class="section-title" data-title-id="${esc(group.id)}">${esc(group.title)}</span>
        </div>
        <span class="section-status ${badgeCls}">${badgeText}</span>
        <span class="section-chevron ${isOpen ? 'open' : ''}" aria-hidden="true">${ICON.chevron}</span>
      </div>
      ${isOpen ? `<div class="section-body">${bodyHtml}</div>` : ''}
    </section>`;
  }

  function render() {
    if (!state.board) {
      $('workspace').classList.add('hidden');
      const conv = currentConv();
      $('empty-hint').textContent = conv ? `当前绑定对话 ${conv.slice(0, 8)}…` : '';
      $('empty-state').classList.remove('hidden');
      return;
    }

    $('empty-state').classList.add('hidden');
    $('workspace').classList.remove('hidden');

    $('doc-title').textContent = state.board.title || '决策清单';
    const stats = countItems(state.board.nodes);
    const activeTotal = stats.open + stats.done;
    const pct = activeTotal > 0 ? Math.round((stats.done / activeTotal) * 100) : 0;

    $('progress-bar').style.width = `${pct}%`;
    $('progress-text').textContent = `${pct}%`;
    $('cnt-all').textContent = String(activeTotal);
    $('cnt-open').textContent = String(stats.open);
    $('cnt-done').textContent = String(stats.done);
    $('cnt-rej').textContent = String(stats.rejected);

    const pill = $('sync-pill');
    const isDirty = Boolean(state.board.userDirty);
    pill.classList.toggle('dirty', isDirty);
    $('sync-label').textContent = isDirty ? '待 AI 同步' : '已同步';

    document.querySelectorAll('.kpi-tile').forEach((btn) => {
      const act = btn.dataset.filter === state.filter;
      btn.classList.toggle('active', act);
      btn.setAttribute('aria-selected', String(act));
    });

    const groupsWithKids = (state.board.nodes || []).filter((g) => g.children?.length);
    const allOpen = groupsWithKids.length > 0 && groupsWithKids.every((g) => state.openGroups.has(g.id));
    $('btn-expand-all').textContent = allOpen ? '全部收起' : '全部展开';

    const html = (state.board.nodes || []).map((g, idx) => renderSection(g, idx)).join('');
    $('list-body').innerHTML = html || '<div class="empty-filter">当前筛选下没有匹配的事项</div>';
  }

  // ---------- inline rename on dblclick ----------
  function startRename(id, el) {
    if (!el) return;
    state.typing = true;
    const orig = el.textContent;
    el.setAttribute('contenteditable', 'true');
    el.focus();
    const sel = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(el);
    sel.removeAllRanges();
    sel.addRange(range);

    let done = false;
    const finish = (commit) => {
      if (done) return;
      done = true;
      el.removeAttribute('contenteditable');
      el.removeEventListener('keydown', onKey);
      el.removeEventListener('blur', onBlur);
      state.typing = false;
      const next = el.textContent.trim();
      if (!commit || !next || next === orig) {
        el.textContent = orig;
        return;
      }
      if (id === 'ROOT') {
        state.board.title = next;
        saveBoard(`修改标题为「${next}」`);
      } else {
        const found = findNode(id);
        if (found) {
          found.node.title = next;
          saveBoard(`将【${orig}】改名为「${next}」`);
        }
      }
    };
    const onKey = (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
    };
    const onBlur = () => finish(true);
    el.addEventListener('keydown', onKey);
    el.addEventListener('blur', onBlur);
  }

  // ---------- events ----------
  $('list-body').addEventListener('click', (e) => {
    if (e.target.closest('input, textarea, [contenteditable="true"]')) return;
    const actEl = e.target.closest('[data-act]');
    if (!actEl) return;
    const act = actEl.dataset.act;
    const id = actEl.dataset.id;

    if (act === 'toggle-group') {
      if (state.openGroups.has(id)) state.openGroups.delete(id);
      else state.openGroups.add(id);
      render();
    } else if (act === 'toggle-rej') {
      if (state.openRejectedGroups.has(id)) state.openRejectedGroups.delete(id);
      else state.openRejectedGroups.add(id);
      render();
    } else if (act === 'check') {
      e.stopPropagation();
      const found = findNode(id);
      if (!found) return;
      const next = found.node.status === 'done' ? 'todo' : 'done';
      found.node.status = next;
      saveBoard(`${next === 'done' ? '勾选' : '取消勾选'}【${found.node.title}】`);
    } else if (act === 'toggle-detail') {
      state.expandedItemId = state.expandedItemId === id ? null : id;
      render();
    } else if (act === 'set-st') {
      const found = findNode(id);
      if (!found) return;
      const target = actEl.dataset.st;
      if (found.node.status === target) return;
      found.node.status = target;
      saveBoard(`将【${found.node.title}】标为「${STATUS_LABEL[target]}」`);
    } else if (act === 'discuss') {
      const found = findNode(id);
      if (!found) return;
      const note = found.node.note ? `（我的批注：${found.node.note}）` : '';
      sendToChat(`我们来讨论清单里的【${found.trail.join(' › ')}】这一项${note}`);
    } else if (act === 'delete') {
      const found = findNode(id);
      if (!found) return;
      const title = found.node.title;
      found.list.splice(found.index, 1);
      if (state.expandedItemId === id) state.expandedItemId = null;
      saveBoard(`删除【${title}】`);
    }
  });

  $('list-body').addEventListener('dblclick', (e) => {
    const titleEl = e.target.closest('[data-title-id]');
    if (!titleEl) return;
    e.stopPropagation();
    startRename(titleEl.dataset.titleId, titleEl);
  });

  $('doc-title').addEventListener('dblclick', () => {
    if (state.board) startRename('ROOT', $('doc-title'));
  });

  $('list-body').addEventListener('focusin', (e) => {
    if (e.target.matches('.field-input, .add-item-input')) state.typing = true;
  });

  $('list-body').addEventListener('focusout', (e) => {
    if (e.target.matches('.add-item-input')) { state.typing = false; return; }
    if (!e.target.matches('.field-input')) return;
    state.typing = false;
    const id = e.target.dataset.id;
    const field = e.target.dataset.field;
    const found = findNode(id);
    if (!found) return;
    const val = e.target.value.trim();
    if (val === (found.node[field] || '')) return;
    found.node[field] = val;
    saveBoard(`更新【${found.node.title}】的${field === 'note' ? '批注' : '结论'}：${val || '清空'}`);
  });

  $('list-body').addEventListener('keydown', (e) => {
    if (e.target.matches('.add-item-input') && e.key === 'Enter') {
      e.preventDefault();
      const val = e.target.value.trim();
      if (!val) return;
      const found = findNode(e.target.dataset.parentId);
      if (!found) return;
      if (!Array.isArray(found.node.children)) found.node.children = [];
      found.node.children.push({ id: uid(), title: val, status: 'todo', decision: '', note: '' });
      e.target.value = '';
      state.typing = false;
      saveBoard(`在【${found.node.title}】下新增「${val}」`);
    } else if (e.target.matches('.note-input') && e.key === 'Enter') {
      e.preventDefault();
      e.target.blur();
    }
  });

  $('add-group-input').addEventListener('focus', () => { state.typing = true; });
  $('add-group-input').addEventListener('blur', () => { state.typing = false; });
  $('add-group-input').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const val = e.target.value.trim();
    if (!val || !state.board) return;
    state.board.nodes.push({ id: uid(), title: val, status: 'todo', decision: '', note: '' });
    e.target.value = '';
    state.typing = false;
    saveBoard(`新增议题「${val}」`);
  });

  document.querySelectorAll('.kpi-tile').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.filter = btn.dataset.filter;
      render();
    });
  });

  $('btn-expand-all').addEventListener('click', () => {
    if (!state.board) return;
    const groups = (state.board.nodes || []).filter((g) => g.children?.length);
    const allOpen = groups.length > 0 && groups.every((g) => state.openGroups.has(g.id));
    if (allOpen) state.openGroups.clear();
    else groups.forEach((g) => state.openGroups.add(g.id));
    render();
  });

  $('btn-copy-md').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(toMarkdown());
      showToast('已复制 Markdown');
    } catch {
      showToast('复制失败');
    }
  });

  $('btn-reload').addEventListener('click', () => location.reload());

  $('btn-ask-ai').addEventListener('click', () => {
    sendToChat('请把我们当前讨论的内容整理成待办决策清单，写入 decision_board.json，方便在右侧逐项打勾。');
  });

  $('btn-manual-init').addEventListener('click', () => {
    state.board = {
      version: 1,
      title: '方案讨论清单',
      subtitle: '',
      nodes: [
        { id: uid(), title: '第一项待确认内容（点左侧圆圈打勾）', status: 'doing', decision: '', note: '' },
      ],
    };
    state.groupsInited = false;
    saveBoard('新建空白清单');
  });

  // Boot
  poll();
  setInterval(poll, POLL_MS);
})();
