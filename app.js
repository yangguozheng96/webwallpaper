(() => {
  'use strict';

  const state = {
    catalog: null,
    items: [],
    filtered: [],
    filterType: 'all', // all | dynamic | static
    filterCategory: 'all',
    search: '',
    heroSlug: null,
    previewIndex: -1,
    previewClockVisible: false,
    toastTimer: null,
  };

  // DOM References
  const el = {
    heroStatsPill: document.getElementById('hero-stats-pill'),
    statTotal: document.getElementById('stat-total'),
    statDynamic: document.getElementById('stat-dynamic'),
    statStatic: document.getElementById('stat-static'),
    stat4k: document.getElementById('stat-4k'),
    heroIframe: document.getElementById('hero-iframe'),
    heroMouseLayer: document.getElementById('hero-mouse-layer'),
    heroStageTitle: document.getElementById('hero-stage-title'),
    heroStageDesc: document.getElementById('hero-stage-desc'),
    heroSwitcher: document.getElementById('hero-switcher'),
    heroExpandBtn: document.getElementById('hero-expand-btn'),
    btnOpenFeatured: document.getElementById('btn-open-featured'),
    btnRandom: document.getElementById('btn-random'),
    btnWakeMac: document.getElementById('btn-wake-mac'),
    btnGuide: document.getElementById('btn-guide'),
    footerGuideBtn: document.getElementById('footer-guide-btn'),
    brandReset: document.getElementById('brand-reset'),

    countAll: document.getElementById('count-all'),
    countDynamic: document.getElementById('count-dynamic'),
    countStatic: document.getElementById('count-static'),
    searchInput: document.getElementById('search-input'),
    searchClear: document.getElementById('search-clear'),
    categoryChips: document.getElementById('category-chips'),
    resultSummary: document.getElementById('result-summary'),
    galleryGrid: document.getElementById('gallery-grid'),
    emptyState: document.getElementById('empty-state'),
    btnResetFilters: document.getElementById('btn-reset-filters'),

    previewModal: document.getElementById('preview-modal'),
    previewStage: document.getElementById('preview-stage'),
    previewIframe: document.getElementById('preview-iframe'),
    previewMouseLayer: document.getElementById('preview-mouse-layer'),
    previewBadges: document.getElementById('preview-badges'),
    previewTitle: document.getElementById('preview-title'),
    previewSlug: document.getElementById('preview-slug'),
    previewMeta: document.getElementById('preview-meta'),
    previewHint: document.getElementById('preview-hint'),
    previewPrev: document.getElementById('preview-prev'),
    previewNext: document.getElementById('preview-next'),
    previewClose: document.getElementById('preview-close'),
    previewToggleClock: document.getElementById('preview-toggle-clock'),
    previewFullscreen: document.getElementById('preview-fullscreen'),
    previewApplyMac: document.getElementById('preview-apply-mac'),
    previewDownloadZip: document.getElementById('preview-download-zip'),
    previewDownloadZipLabel: document.getElementById('preview-download-zip-label'),
    previewDownloadArtwork: document.getElementById('preview-download-artwork'),

    guideModal: document.getElementById('guide-modal'),
    guideClose: document.getElementById('guide-close'),
    toast: document.getElementById('toast'),
  };

  // MARK: - Utilities

  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '';
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function showToast(message, duration = 3600) {
    if (state.toastTimer) clearTimeout(state.toastTimer);
    el.toast.textContent = message;
    el.toast.classList.remove('hidden');
    state.toastTimer = setTimeout(() => {
      el.toast.classList.add('hidden');
    }, duration);
  }

  function resolveBaseURL() {
    const url = new URL('./', window.location.href);
    return url.href.replace(/\/$/, '');
  }

  function escapeHTML(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Forward mouse coordinates into an embedded wallpaper iframe
  function bindMouseForwarding(layerEl, iframeEl) {
    let lastTime = 0;
    const send = (clientX, clientY) => {
      const now = performance.now();
      if (now - lastTime < 14) return;
      lastTime = now;
      const rect = layerEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const ny = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      try {
        const win = iframeEl.contentWindow;
        if (win && typeof win.__wallpaperMouseMove === 'function') {
          win.__wallpaperMouseMove(nx, ny);
        }
      } catch (_) {
        // Cross-origin fallback ignored
      }
    };

    layerEl.addEventListener('pointermove', (e) => {
      send(e.clientX, e.clientY);
    });
  }

  // MARK: - Minimal Zero-Dependency ZIP Builder (Store Mode)

  const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[i] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function buildStoredZip(entries) {
    const encoder = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const entry of entries) {
      const nameBytes = encoder.encode(entry.path);
      const data = entry.data;
      const crc = crc32(data);
      const size = data.length;

      // Local file header (30 bytes + filename)
      const local = new ArrayBuffer(30 + nameBytes.length);
      const lv = new DataView(local);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
      lv.setUint16(8, 0, true);      // Store (no compression)
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      new Uint8Array(local, 30).set(nameBytes);

      localParts.push(new Uint8Array(local), data);

      // Central directory header (46 bytes + filename)
      const central = new ArrayBuffer(46 + nameBytes.length);
      const cv = new DataView(central);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      new Uint8Array(central, 46).set(nameBytes);

      centralParts.push(new Uint8Array(central));
      offset += 30 + nameBytes.length + size;
    }

    const centralSize = centralParts.reduce((sum, arr) => sum + arr.length, 0);
    const eocd = new ArrayBuffer(22);
    const ev = new DataView(eocd);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localParts, ...centralParts, new Uint8Array(eocd)], {
      type: 'application/zip',
    });
  }

  async function downloadWallpaperZip(item, buttonEl) {
    const files = Array.isArray(item.files) && item.files.length > 0
      ? item.files
      : ['index.html'];

    const prevText = buttonEl ? buttonEl.textContent : '';
    if (buttonEl) {
      buttonEl.disabled = true;
      buttonEl.textContent = '正在打包…';
    }

    try {
      const entries = [];
      for (let i = 0; i < files.length; i++) {
        const rel = files[i];
        if (buttonEl) {
          buttonEl.textContent = `打包中 (${i + 1}/${files.length})…`;
        }
        const resp = await fetch(`./wallpapers/${encodeURIComponent(item.slug)}/${rel.split('/').map(encodeURIComponent).join('/')}`);
        if (!resp.ok) {
          throw new Error(`无法获取文件 ${rel}`);
        }
        const buf = await resp.arrayBuffer();
        entries.push({
          path: `${item.slug}/${rel}`,
          data: new Uint8Array(buf),
        });
      }

      const zipBlob = buildStoredZip(entries);
      const blobURL = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = blobURL;
      a.download = `${item.slug}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobURL), 5000);
      showToast(`已开始下载 ${item.slug}.zip（可拖入 Mac 客户端或 Windows Lively Wallpaper）`);
    } catch (err) {
      showToast(`打包失败：${err.message || '请通过 HTTP 服务访问页面'}`, 4500);
    } finally {
      if (buttonEl) {
        buttonEl.disabled = false;
        buttonEl.textContent = prevText;
      }
    }
  }

  // MARK: - Mac Renderer Deep Link

  function triggerMacInstall(item) {
    const base = resolveBaseURL();
    const params = new URLSearchParams();
    params.set('slug', item.slug);
    params.set('title', item.title);
    if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
      params.set('base', `${base}/wallpapers/${item.slug}`);
      if (Array.isArray(item.files) && item.files.length > 0) {
        params.set('files', item.files.join(','));
      }
    }

    const deepLink = `webwallpaper://install?${params.toString()}`;
    window.location.href = deepLink;
    showToast(`正在唤起 Mac 轻量渲染器应用「${item.title}」… 如未安装可点击右上角下载客户端`, 4600);
  }

  function wakeMacApp() {
    window.location.href = 'webwallpaper://open';
    showToast('正在唤起 WebWallpaper.app… 如尚未安装请先点击「下载 Mac 轻量渲染器」', 3800);
  }

  // MARK: - Hero Stage

  function initHeroStage() {
    const featured = state.items.filter((x) => !x.isStatic).slice(0, 5);
    if (featured.length === 0) return;

    el.heroSwitcher.innerHTML = featured
      .map(
        (item, idx) => `
        <button class="hero-thumb-btn ${idx === 0 ? 'active' : ''}" data-slug="${escapeHTML(item.slug)}" type="button" title="${escapeHTML(item.title)}">
          ${item.preview ? `<img src="./${escapeHTML(item.preview)}" alt="${escapeHTML(item.title)}" />` : ''}
        </button>`
      )
      .join('');

    el.heroSwitcher.addEventListener('click', (e) => {
      const btn = e.target.closest('.hero-thumb-btn');
      if (!btn) return;
      const slug = btn.dataset.slug;
      const item = state.items.find((x) => x.slug === slug);
      if (item) loadHeroItem(item);
    });

    loadHeroItem(featured[0]);
  }

  function loadHeroItem(item) {
    state.heroSlug = item.slug;
    el.heroIframe.src = `./${item.entry}`;
    el.heroStageTitle.textContent = item.title;
    const featureStr = (item.features || []).slice(0, 2).join(' · ');
    el.heroStageDesc.textContent = `${item.tech} · ${item.resolution}${featureStr ? ' · ' + featureStr : ''}`;

    el.heroSwitcher.querySelectorAll('.hero-thumb-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.slug === item.slug);
    });
  }

  // MARK: - Filtering & Gallery Rendering

  function renderCategoryChips() {
    const cats = state.catalog?.categories || [];
    el.categoryChips.innerHTML = cats
      .map(
        (cat) => `
        <button class="cat-chip ${state.filterCategory === cat.id ? 'active' : ''}" data-cat="${escapeHTML(cat.id)}" type="button">
          ${escapeHTML(cat.label)} <span>${cat.count}</span>
        </button>`
      )
      .join('');
  }

  function applyFilters() {
    const q = state.search.trim().toLowerCase();
    state.filtered = state.items.filter((item) => {
      if (state.filterType === 'dynamic' && item.isStatic) return false;
      if (state.filterType === 'static' && !item.isStatic) return false;
      if (state.filterCategory !== 'all' && item.category !== state.filterCategory) return false;
      if (q) {
        const hay = `${item.title} ${item.slug} ${item.categoryLabel} ${item.tech} ${(item.features || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    renderGallery();
  }

  function techBadgeClass(item) {
    if (item.isStatic) return 'badge-static';
    if (item.tech === 'WebGL') return 'badge-webgl';
    return 'badge-canvas';
  }

  function renderGallery() {
    const total = state.items.length;
    const shown = state.filtered.length;
    el.resultSummary.innerHTML = shown === total
      ? `共展示 <strong>${total}</strong> 款精选壁纸`
      : `筛选结果 <strong>${shown}</strong> / ${total} 款壁纸`;

    if (shown === 0) {
      el.galleryGrid.innerHTML = '';
      el.emptyState.classList.remove('hidden');
      return;
    }

    el.emptyState.classList.add('hidden');
    el.galleryGrid.innerHTML = state.filtered
      .map((item, idx) => {
        const mediaHTML = item.preview
          ? `<img src="./${escapeHTML(item.preview)}" alt="${escapeHTML(item.title)}" loading="lazy" decoding="async" />`
          : `<div class="card-fallback-art">${escapeHTML(item.tech)} 实时渲染</div>`;

        const uhdBadge = item.is4K ? `<span class="badge badge-4k">4K</span>` : '';
        const specialBadge = (item.features || []).includes('眼球追踪')
          ? `<span class="badge badge-webgl">眼球追踪</span>`
          : '';

        return `
        <article class="card" data-index="${idx}">
          <div class="card-media">
            ${mediaHTML}
            <div class="card-badges-tl">
              <span class="badge ${techBadgeClass(item)}">${escapeHTML(item.tech)}</span>
              ${specialBadge}
            </div>
            <div class="card-badges-tr">${uhdBadge}</div>
            <div class="card-hover-overlay">
              <button class="card-quick-btn" data-action="preview" data-index="${idx}" type="button">
                ▶ ${item.isStatic ? '大图预览' : '实时试玩'}
              </button>
              <button class="card-quick-btn primary" data-action="apply-mac" data-index="${idx}" type="button">
                应用到 Mac
              </button>
            </div>
          </div>
          <div class="card-body">
            <div class="card-text">
              <div class="card-title" title="${escapeHTML(item.title)}">${escapeHTML(item.title)}</div>
              <div class="card-sub">
                <span>${escapeHTML(item.resolution)}</span>
                <span>·</span>
                <span>${formatBytes(item.sizeBytes)}</span>
              </div>
            </div>
            <span class="card-cat-tag">${escapeHTML(item.categoryLabel)}</span>
          </div>
        </article>`;
      })
      .join('');
  }

  // MARK: - Preview Modal

  function openPreviewByIndex(index) {
    if (index < 0 || index >= state.filtered.length) return;
    state.previewIndex = index;
    state.previewClockVisible = false;
    el.previewToggleClock.classList.remove('active');

    const item = state.filtered[index];
    el.previewIframe.src = `./${item.entry}`;
    el.previewTitle.textContent = item.title;
    el.previewSlug.textContent = item.slug;

    const badges = [
      `<span class="badge ${techBadgeClass(item)}">${escapeHTML(item.tech)}</span>`,
      item.is4K ? `<span class="badge badge-4k">4K UHD</span>` : '',
      ...(item.features || []).map((f) => `<span class="badge badge-4k">${escapeHTML(f)}</span>`),
    ].filter(Boolean);
    el.previewBadges.innerHTML = badges.join('');

    el.previewMeta.textContent = `${item.categoryLabel} · 分辨率 ${item.resolution} · 体积 ${formatBytes(item.sizeBytes)}`;
    el.previewHint.textContent = item.isStatic
      ? '静态 4K 高清预览（0% CPU 省电） · 按 ← / → 切换壁纸'
      : '移动鼠标体验实时互动 · 按 ← / → 切换壁纸';

    el.previewDownloadZipLabel.textContent = item.isStatic ? '下载壁纸包 (.zip)' : '下载动态包 (.zip)';

    if (item.artwork) {
      el.previewDownloadArtwork.href = `./${item.artwork}`;
      const ext = item.artwork.split('.').pop() || 'jpg';
      el.previewDownloadArtwork.download = `${item.slug}-4k.${ext}`;
      el.previewDownloadArtwork.classList.remove('hidden');
    } else {
      el.previewDownloadArtwork.classList.add('hidden');
    }

    el.previewModal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';

    // Pause hero iframe while cinema preview is open to save GPU
    try {
      el.heroIframe.contentWindow?.__wallpaperSetPaused?.(true);
    } catch (_) {}
  }

  function openPreviewBySlug(slug) {
    let idx = state.filtered.findIndex((x) => x.slug === slug);
    if (idx === -1) {
      resetFilters();
      idx = state.filtered.findIndex((x) => x.slug === slug);
    }
    if (idx !== -1) openPreviewByIndex(idx);
  }

  function closePreview() {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    el.previewModal.classList.add('hidden');
    el.previewIframe.src = 'about:blank';
    state.previewIndex = -1;
    document.body.style.overflow = '';

    try {
      el.heroIframe.contentWindow?.__wallpaperSetPaused?.(false);
    } catch (_) {}
  }

  function stepPreview(delta) {
    if (state.previewIndex < 0 || state.filtered.length === 0) return;
    const next = (state.previewIndex + delta + state.filtered.length) % state.filtered.length;
    openPreviewByIndex(next);
  }

  function togglePreviewClock() {
    state.previewClockVisible = !state.previewClockVisible;
    el.previewToggleClock.classList.toggle('active', state.previewClockVisible);
    try {
      el.previewIframe.contentWindow?.__wallpaperSetShowClock?.(state.previewClockVisible);
    } catch (_) {}
  }

  function resetFilters() {
    state.filterType = 'all';
    state.filterCategory = 'all';
    state.search = '';
    el.searchInput.value = '';
    el.searchClear.classList.add('hidden');
    document.querySelectorAll('.seg-btn').forEach((b) => {
      const active = b.dataset.type === 'all';
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', String(active));
    });
    renderCategoryChips();
    applyFilters();
  }

  // MARK: - Guide Modal

  function openGuide() {
    el.guideModal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function closeGuide() {
    el.guideModal.classList.add('hidden');
    if (el.previewModal.classList.contains('hidden')) {
      document.body.style.overflow = '';
    }
  }

  // MARK: - Event Bindings

  function bindEvents() {
    bindMouseForwarding(el.heroMouseLayer, el.heroIframe);
    bindMouseForwarding(el.previewMouseLayer, el.previewIframe);

    el.heroMouseLayer.addEventListener('click', () => {
      if (state.heroSlug) openPreviewBySlug(state.heroSlug);
    });
    el.heroExpandBtn.addEventListener('click', () => {
      if (state.heroSlug) openPreviewBySlug(state.heroSlug);
    });
    el.btnOpenFeatured.addEventListener('click', () => {
      if (state.heroSlug) openPreviewBySlug(state.heroSlug);
    });

    el.btnRandom.addEventListener('click', () => {
      const pool = state.filtered.length > 0 ? state.filtered : state.items;
      const dynPool = pool.filter((x) => !x.isStatic);
      const targetPool = dynPool.length > 0 ? dynPool : pool;
      if (targetPool.length === 0) return;
      const picked = targetPool[Math.floor(Math.random() * targetPool.length)];
      openPreviewBySlug(picked.slug);
    });

    el.btnWakeMac.addEventListener('click', wakeMacApp);
    el.btnGuide.addEventListener('click', openGuide);
    el.footerGuideBtn.addEventListener('click', openGuide);
    el.guideClose.addEventListener('click', closeGuide);
    el.guideModal.addEventListener('click', (e) => {
      if (e.target === el.guideModal) closeGuide();
    });

    document.querySelectorAll('.guide-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        const key = tab.dataset.guide;
        document.querySelectorAll('.guide-tab').forEach((t) => t.classList.toggle('active', t === tab));
        document.querySelectorAll('.guide-panel').forEach((p) => {
          p.classList.toggle('active', p.dataset.guidePanel === key);
        });
      });
    });

    el.brandReset.addEventListener('click', (e) => {
      e.preventDefault();
      resetFilters();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    // Type segmented buttons
    document.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.filterType = btn.dataset.type || 'all';
        document.querySelectorAll('.seg-btn').forEach((b) => {
          const active = b === btn;
          b.classList.toggle('active', active);
          b.setAttribute('aria-selected', String(active));
        });
        applyFilters();
      });
    });

    // Category chips
    el.categoryChips.addEventListener('click', (e) => {
      const chip = e.target.closest('.cat-chip');
      if (!chip) return;
      state.filterCategory = chip.dataset.cat || 'all';
      renderCategoryChips();
      applyFilters();
    });

    // Search
    el.searchInput.addEventListener('input', () => {
      state.search = el.searchInput.value;
      el.searchClear.classList.toggle('hidden', state.search.length === 0);
      applyFilters();
    });

    el.searchClear.addEventListener('click', () => {
      state.search = '';
      el.searchInput.value = '';
      el.searchClear.classList.add('hidden');
      applyFilters();
      el.searchInput.focus();
    });

    el.btnResetFilters.addEventListener('click', resetFilters);

    // Gallery card delegation
    el.galleryGrid.addEventListener('click', (e) => {
      const actionBtn = e.target.closest('[data-action]');
      if (actionBtn) {
        e.stopPropagation();
        const idx = Number(actionBtn.dataset.index);
        const item = state.filtered[idx];
        if (!item) return;
        if (actionBtn.dataset.action === 'apply-mac') {
          triggerMacInstall(item);
        } else {
          openPreviewByIndex(idx);
        }
        return;
      }

      const card = e.target.closest('.card');
      if (card) {
        openPreviewByIndex(Number(card.dataset.index));
      }
    });

    // Preview modal controls
    el.previewClose.addEventListener('click', closePreview);
    el.previewModal.addEventListener('click', (e) => {
      if (e.target === el.previewModal) closePreview();
    });
    el.previewPrev.addEventListener('click', () => stepPreview(-1));
    el.previewNext.addEventListener('click', () => stepPreview(1));
    el.previewToggleClock.addEventListener('click', togglePreviewClock);

    el.previewFullscreen.addEventListener('click', () => {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      } else {
        el.previewStage.requestFullscreen?.().catch(() => {});
      }
    });

    el.previewApplyMac.addEventListener('click', () => {
      const item = state.filtered[state.previewIndex];
      if (item) triggerMacInstall(item);
    });

    el.previewDownloadZip.addEventListener('click', () => {
      const item = state.filtered[state.previewIndex];
      if (item) downloadWallpaperZip(item, el.previewDownloadZip);
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (!el.guideModal.classList.contains('hidden') && e.key === 'Escape') {
        closeGuide();
        return;
      }
      if (el.previewModal.classList.contains('hidden')) return;
      if (e.key === 'Escape') {
        closePreview();
      } else if (e.key === 'ArrowLeft') {
        stepPreview(-1);
      } else if (e.key === 'ArrowRight') {
        stepPreview(1);
      } else if (e.key === 'h' || e.key === 'H') {
        togglePreviewClock();
      }
    });
  }

  // MARK: - Boot

  async function init() {
    bindEvents();
    try {
      const resp = await fetch('./catalog.json', { cache: 'no-cache' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const catalog = await resp.json();
      state.catalog = catalog;
      state.items = catalog.items || [];

      const s = catalog.stats || { total: state.items.length, dynamic: 0, static: 0, uhd4k: 0 };
      el.heroStatsPill.textContent = `${s.total} 款精选 · ${s.dynamic} 款动态交互 · ${s.static} 款静态 4K`;
      el.statTotal.textContent = String(s.total);
      el.statDynamic.textContent = String(s.dynamic);
      el.statStatic.textContent = String(s.static);
      el.stat4k.textContent = String(s.uhd4k);

      el.countAll.textContent = String(s.total);
      el.countDynamic.textContent = String(s.dynamic);
      el.countStatic.textContent = String(s.static);

      renderCategoryChips();
      applyFilters();
      initHeroStage();

      // Support deep-linking directly to a specific wallpaper via ?preview=<slug>
      const urlSlug = new URLSearchParams(window.location.search).get('preview');
      if (urlSlug) openPreviewBySlug(urlSlug);
    } catch (err) {
      el.heroStatsPill.textContent = '壁纸库加载失败';
      el.resultSummary.textContent = '请通过本地 HTTP 服务或部署后的网址打开（不支持直接双击 file:// 加载 JSON）';
      showToast(`加载 catalog.json 失败：${err.message}`, 6000);
    }
  }

  init();
})();
