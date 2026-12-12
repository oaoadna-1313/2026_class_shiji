/**
 * 3D 線裝古書翻閱引擎 (AntiqueBookReader)
 * - 支援封面、自動編排五體總目錄、跨頁雕版朱絲欄內文、全班太史令名錄跋頁
 * - 支援「古風直書（右→左）」與「現代橫書（左→右）」即時切換
 * - 內建 Web Audio API 擬真翻書音效、鍵盤方向鍵與觸控滑動翻頁
 * - 支援一鍵列印／匯出班級史記紀念冊 PDF
 */

(function (global) {
const CATEGORY_ORDER = ["本紀", "表", "書", "世家", "列傳"];
const VOLUME_NAMES = {
  本紀: "卷一・本紀",
  表: "卷二・表",
  書: "卷三・書",
  世家: "卷四・世家",
  列傳: "卷五・列傳"
};

function escapeHtml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function toChineseNum(num) {
  const digits = ["零", "壹", "貳", "參", "肆", "伍", "陸", "柒", "捌", "玖"];
  if (num <= 0) return "零";
  if (num < 10) return digits[num];
  if (num < 20) return "拾" + (num % 10 === 0 ? "" : digits[num % 10]);
  const tens = Math.floor(num / 10);
  const ones = num % 10;
  return digits[tens] + "拾" + (ones === 0 ? "" : digits[ones]);
}

class AntiqueBookReader {
  constructor({
    containerEl,
    printContainerEl,
    indicatorEl,
    prevBtn,
    nextBtn,
    onOpenPostDetail
  }) {
    this.containerEl = containerEl;
    this.printContainerEl = printContainerEl;
    this.indicatorEl = indicatorEl;
    this.prevBtn = prevBtn;
    this.nextBtn = nextBtn;
    this.onOpenPostDetail = onOpenPostDetail;

    this.classInfo = null;
    this.orderedPosts = [];
    this.ratingsMap = new Map();
    this.commentsMap = new Map();

    // 0 = Cover, 1 = TOC, 2..(posts+1) = Posts, (posts+2) = Colophon
    this.currentPage = 0;
    this.verticalMode = false; // default horizontal for effortless readability, 1-click toggle to antique vertical
    this.soundEnabled = true;
    this._audioCtx = null;
    this._touchStartX = null;

    this._bindGestures();
  }

  _bindGestures() {
    this.containerEl.addEventListener("touchstart", (e) => {
      this._touchStartX = e.changedTouches[0].clientX;
    }, { passive: true });

    this.containerEl.addEventListener("touchend", (e) => {
      if (this._touchStartX === null) return;
      const dx = e.changedTouches[0].clientX - this._touchStartX;
      this._touchStartX = null;
      if (Math.abs(dx) < 55) return;
      if (dx < 0) this.nextPage();
      else this.prevPage();
    }, { passive: true });
  }

  /** 以 Web Audio API 合成細緻翻紙音效 */
  playFlipSound() {
    if (!this.soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!this._audioCtx) this._audioCtx = new AudioCtx();
      if (this._audioCtx.state === "suspended") this._audioCtx.resume();

      const ctx = this._audioCtx;
      const duration = 0.16;
      const bufferSize = Math.floor(ctx.sampleRate * duration);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        const env = Math.sin((i / bufferSize) * Math.PI);
        data[i] = (Math.random() * 2 - 1) * env * 0.18;
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(1400, ctx.currentTime);
      filter.frequency.exponentialRampToValueAtTime(650, ctx.currentTime + duration);
      filter.Q.value = 0.9;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.28, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + duration);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start();
    } catch (_) {
      // AudioContext blocked or unsupported
    }
  }

  /** 更新古書資料（僅收錄已核准之篇章，並依五體順序編次） */
  setData({ classInfo, posts, ratings, comments }) {
    this.classInfo = classInfo;
    const approved = posts.filter((p) => p.status === "approved");

    // Sort by classical Shiji five-section order, then chronological
    this.orderedPosts = [...approved].sort((a, b) => {
      const ca = CATEGORY_ORDER.indexOf(a.category);
      const cb = CATEGORY_ORDER.indexOf(b.category);
      if (ca !== cb) return ca - cb;
      return a.createdAt - b.createdAt;
    });

    this.ratingsMap = new Map();
    for (const r of ratings) {
      if (!this.ratingsMap.has(r.postId)) this.ratingsMap.set(r.postId, []);
      this.ratingsMap.get(r.postId).push(r);
    }

    this.commentsMap = new Map();
    for (const c of comments) {
      if (!this.commentsMap.has(c.postId)) this.commentsMap.set(c.postId, []);
      this.commentsMap.get(c.postId).push(c);
    }

    const maxPage = this.getTotalPages() - 1;
    if (this.currentPage > maxPage) this.currentPage = Math.max(0, maxPage);

    this.render();
    this.renderPrintVersion();
  }

  getTotalPages() {
    // Cover (0) + TOC (1) + each post (2..N+1) + Colophon (N+2)
    return 2 + this.orderedPosts.length + 1;
  }

  goToPage(pageIdx, animDir = null) {
    const maxPage = this.getTotalPages() - 1;
    const target = Math.max(0, Math.min(maxPage, pageIdx));
    if (target !== this.currentPage) {
      this.currentPage = target;
      this.playFlipSound();
    }
    this.render(animDir);
  }

  goToPost(postId) {
    const idx = this.orderedPosts.findIndex((p) => p.id === postId);
    if (idx !== -1) {
      this.goToPage(idx + 2, "next");
    }
  }

  nextPage() {
    if (this.currentPage < this.getTotalPages() - 1) {
      this.goToPage(this.currentPage + 1, "next");
    }
  }

  prevPage() {
    if (this.currentPage > 0) {
      this.goToPage(this.currentPage - 1, "prev");
    }
  }

  toggleWritingMode() {
    this.verticalMode = !this.verticalMode;
    this.render();
    return this.verticalMode;
  }

  toggleSound() {
    this.soundEnabled = !this.soundEnabled;
    return this.soundEnabled;
  }

  _getRatingStats(postId) {
    const list = this.ratingsMap.get(postId) || [];
    if (!list.length) return { avg: null, count: 0 };
    const sum = list.reduce((acc, r) => acc + Number(r.stars || 0), 0);
    return { avg: (sum / list.length).toFixed(1), count: list.length };
  }

  render(animDir = null) {
    const total = this.getTotalPages();
    const bookTitle = this.classInfo?.bookTitle || "班級史記";
    const className = this.classInfo?.name || "";

    // Update toolbar controls
    if (this.prevBtn) this.prevBtn.disabled = this.currentPage <= 0;
    if (this.nextBtn) this.nextBtn.disabled = this.currentPage >= total - 1;

    if (this.indicatorEl) {
      if (this.currentPage === 0) {
        this.indicatorEl.textContent = "線裝封面";
      } else if (this.currentPage === 1) {
        this.indicatorEl.textContent = "總目錄";
      } else if (this.currentPage === total - 1) {
        this.indicatorEl.textContent = "太史令名錄（跋）";
      } else {
        const postIdx = this.currentPage - 2;
        this.indicatorEl.textContent = `第 ${postIdx + 1} / ${this.orderedPosts.length} 篇`;
      }
    }

    const animClass = animDir === "next" ? "flip-next" : animDir === "prev" ? "flip-prev" : "";

    // PAGE 0: INDIGO SILK LINE-BOUND COVER
    if (this.currentPage === 0) {
      const uniqueAuthors = new Set(
        this.orderedPosts.map((p) => `${p.authorSeat}-${p.authorName}`)
      ).size;

      this.containerEl.innerHTML = `
        <div id="bookCoverTrigger" class="book-cover-card ${animClass}" title="點擊翻開古書">
          <div class="thread-binding-spine">
            <div class="thread-stitch" style="top: 14%"></div>
            <div class="thread-stitch" style="top: 38%"></div>
            <div class="thread-stitch" style="top: 62%"></div>
            <div class="thread-stitch" style="top: 86%"></div>
          </div>

          <div class="flex justify-between items-start">
            <div class="text-amber-200/80 font-serif text-xs tracking-widest leading-relaxed">
              <img src="LMLOGO.png" alt="龍門國中校徽" class="w-10 h-10 object-contain rounded-full bg-white/95 p-1 shadow border border-amber-200/70 mb-2">
              <div>八下國文</div>
              <div>張釋之執法 × 史記仿作</div>
            </div>
            <div class="book-title-slip">
              <div class="font-serif font-black text-3xl sm:text-4xl text-ink tracking-[0.22em]">${escapeHtml(bookTitle)}</div>
            </div>
          </div>

          <div class="flex items-end justify-between gap-4 pt-6 border-t border-amber-200/20">
            <div class="text-amber-100/85 font-serif text-xs sm:text-sm space-y-1">
              <div class="font-bold text-amber-200">${escapeHtml(className)} 專屬典藏本</div>
              <div>共收錄 ${this.orderedPosts.length} 篇・${uniqueAuthors} 位太史令共纂</div>
              <div class="text-[11px] text-amber-200/60">中華民國一一五年（2026）編印</div>
            </div>
            <div class="flex flex-col items-end gap-2">
              <div class="border-2 border-red-400/90 bg-red-900/40 text-red-100 font-serif font-bold text-xs px-2 py-1 rounded-sm tracking-widest">
                龍門史館珍藏
              </div>
              <span class="text-xs text-amber-200 animate-pulse font-serif">點擊展卷翻閱 ▶</span>
            </div>
          </div>
        </div>
      `;

      const coverEl = this.containerEl.querySelector("#bookCoverTrigger");
      if (coverEl) coverEl.addEventListener("click", () => this.nextPage());
      return;
    }

    // PAGE 1: TABLE OF CONTENTS SPREAD
    if (this.currentPage === 1) {
      const grouped = CATEGORY_ORDER.map((cat) => ({
        cat,
        vol: VOLUME_NAMES[cat],
        items: this.orderedPosts
          .map((p, i) => ({ post: p, pageIndex: i + 2 }))
          .filter((x) => x.post.category === cat)
      }));

      const renderVolSection = (group) => {
        if (!group.items.length) {
          return `
            <div class="mb-3.5">
              <div class="font-serif font-bold text-sm text-crimson border-b border-amber-300/60 pb-0.5 mb-1">${group.vol}</div>
              <p class="text-xs text-stone-400 font-serif italic pl-2">（本卷尚待太史令執筆收錄）</p>
            </div>
          `;
        }
        return `
          <div class="mb-4">
            <div class="font-serif font-bold text-sm text-crimson border-b border-amber-300/70 pb-0.5 mb-1.5 flex items-center justify-between">
              <span>${group.vol}</span>
              <span class="text-[11px] font-sans font-normal text-stone-500">${group.items.length} 篇</span>
            </div>
            <ul class="space-y-1">
              ${group.items
                .map(
                  ({ post, pageIndex }) => `
                <li>
                  <button type="button" data-jump-page="${pageIndex}" class="toc-jump-btn w-full text-left flex items-baseline justify-between gap-2 px-2 py-1 rounded hover:bg-amber-200/50 transition cursor-pointer group">
                    <span class="font-serif text-sm text-ink group-hover:text-crimson font-medium truncate">
                      〈${escapeHtml(post.title)}〉
                      <span class="text-[11px] text-stone-500 font-normal ml-1">— ${escapeHtml(post.authorSeat)} ${escapeHtml(post.authorName)}</span>
                    </span>
                    <span class="text-[11px] font-serif text-stone-400 shrink-0">第${toChineseNum(pageIndex - 1)}葉</span>
                  </button>
                </li>
              `
                )
                .join("")}
            </ul>
          </div>
        `;
      };

      const leftTocHtml = `
        <div class="woodblock-frame">
          <div class="text-center pb-3 mb-3 border-b-2 border-double border-crimson/40">
            <div class="text-xs font-serif text-crimson tracking-[0.25em]">總目・卷首</div>
            <h2 class="font-serif font-black text-xl text-ink tracking-widest mt-0.5">${escapeHtml(bookTitle)}目錄</h2>
          </div>
          <div class="overflow-y-auto flex-1 pr-1">
            ${renderVolSection(grouped[0])}
            ${renderVolSection(grouped[1])}
            ${renderVolSection(grouped[2])}
          </div>
          <div class="text-[11px] text-stone-400 font-serif text-center pt-2 border-t border-amber-200/70">點擊任一篇名即可翻至該葉</div>
        </div>
      `;

      const rightTocHtml = `
        <div class="woodblock-frame">
          <div class="text-center pb-3 mb-3 border-b-2 border-double border-crimson/40">
            <div class="text-xs font-serif text-crimson tracking-[0.25em]">總目・續葉</div>
            <h2 class="font-serif font-black text-xl text-ink tracking-widest mt-0.5">世家與列傳</h2>
          </div>
          <div class="overflow-y-auto flex-1 pr-1">
            ${renderVolSection(grouped[3])}
            ${renderVolSection(grouped[4])}
          </div>
          <div class="text-[11px] text-stone-500 font-serif text-center pt-2 border-t border-amber-200/70">
            《史記》五體：本紀、表、書、世家、列傳
          </div>
        </div>
      `;

      this.containerEl.innerHTML = this._wrapSpread({
        leftHtml: this.verticalMode ? rightTocHtml : leftTocHtml,
        rightHtml: this.verticalMode ? leftTocHtml : rightTocHtml,
        banxinTitle: `${bookTitle}・目錄`,
        banxinPage: "卷首",
        animClass
      });

      this.containerEl.querySelectorAll(".toc-jump-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.goToPage(Number(btn.dataset.jumpPage), "next");
        });
      });
      return;
    }

    // FINAL PAGE: COLOPHON & PARTICIPATING HISTORIANS ROSTER (跋頁)
    if (this.currentPage === total - 1) {
      const rosterMap = new Map();
      for (const p of this.orderedPosts) {
        const key = `${p.authorSeat} ${p.authorName}`;
        rosterMap.set(key, (rosterMap.get(key) || 0) + 1);
      }
      const rosterList = Array.from(rosterMap.entries()).sort((a, b) =>
        a[0].localeCompare(b[0], "zh-Hant", { numeric: true })
      );

      const leftHtml = `
        <div class="woodblock-frame justify-between">
          <div>
            <div class="text-xs font-serif text-crimson tracking-[0.25em] mb-1">卷末・共纂名錄</div>
            <h2 class="font-serif font-black text-xl text-ink border-b border-amber-300 pb-2 mb-4">本班眾太史令芳名錄</h2>
            ${
              rosterList.length
                ? `<div class="flex flex-wrap gap-2">
                    ${rosterList
                      .map(
                        ([name, count]) =>
                          `<span class="seal-author-tag">${escapeHtml(name)} <span class="text-[10px] opacity-75">(${count}篇)</span></span>`
                      )
                      .join("")}
                  </div>`
                : `<p class="font-serif text-sm text-stone-500">尚未有已核准收錄的史記篇章，快點擊右上角「提筆修史」留下你的大名吧！</p>`
            }
          </div>
          <div class="text-xs text-stone-500 font-serif pt-4 border-t border-amber-200/70">
            凡參與修纂之同學皆列名於此，以誌八年級國文課堂共創之雅趣。
          </div>
        </div>
      `;

      const rightHtml = `
        <div class="woodblock-frame items-center justify-center text-center space-y-5">
          <div class="book-seal-square text-2xl px-4 py-3 tracking-widest">
            全書<br>完竣
          </div>
          <div class="space-y-1.5 font-serif">
            <div class="text-lg font-bold text-ink">${escapeHtml(bookTitle)}</div>
            <div class="text-sm text-stone-600">八下國文 張釋之執法延伸共編</div>
            <div class="text-xs text-stone-500">共收錄 ${this.orderedPosts.length} 篇・總計 ${this.commentsMap.size} 篇獲題眉批</div>
          </div>
          <div class="flex items-center gap-2 pt-2">
            <button id="btnColophonToCover" type="button" class="book-ctrl-btn">📕 返回封面</button>
            <button id="btnColophonToToc" type="button" class="book-ctrl-btn">📑 回到目錄</button>
          </div>
        </div>
      `;

      this.containerEl.innerHTML = this._wrapSpread({
        leftHtml,
        rightHtml,
        banxinTitle: `${bookTitle}・卷末`,
        banxinPage: "跋葉",
        animClass
      });

      this.containerEl.querySelector("#btnColophonToCover")?.addEventListener("click", () => this.goToPage(0, "prev"));
      this.containerEl.querySelector("#btnColophonToToc")?.addEventListener("click", () => this.goToPage(1, "prev"));
      return;
    }

    // CONTENT SPREADS: INDIVIDUAL POST PAGES
    const postIdx = this.currentPage - 2;
    const post = this.orderedPosts[postIdx];
    const stats = this._getRatingStats(post.id);
    const comments = this.commentsMap.get(post.id) || [];
    const volLabel = VOLUME_NAMES[post.category] || post.category;

    const mainTextClass = this.verticalMode ? "vertical-mode-content" : "horizontal-mode-content";

    // Leaf A: Main Article (Title + Author Seal + Body Text)
    const articleLeafHtml = `
      <div class="woodblock-frame">
        <div class="flex items-start justify-between gap-2 pb-2.5 mb-3 border-b border-crimson/35">
          <div class="min-w-0">
            <div class="text-[11px] font-serif font-bold text-crimson tracking-widest">${escapeHtml(volLabel)}</div>
            <h2 class="font-serif font-black text-lg sm:text-xl text-ink mt-0.5 leading-snug">〈${escapeHtml(post.title)}〉</h2>
            ${
              post.subject
                ? `<div class="text-xs text-stone-500 font-serif mt-0.5">傳主／主題：${escapeHtml(post.subject)}</div>`
                : ""
            }
          </div>
          <div class="book-seal-square text-xs shrink-0">
            太史令<br>${escapeHtml(post.authorSeat)} ${escapeHtml(post.authorName)}
          </div>
        </div>

        <div class="${mainTextClass} flex-1 text-sm sm:text-[15px] text-ink whitespace-pre-wrap">${escapeHtml(post.content)}</div>
      </div>
    `;

    // Leaf B: 太史公曰 + 評星 + 讀者眉批
    const commentaryLeafHtml = `
      <div class="woodblock-frame justify-between gap-3">
        <div class="space-y-3 overflow-y-auto flex-1 pr-1">
          <!-- 太史公曰 -->
          <div class="bg-amber-50/90 border border-crimson/30 rounded-lg p-3.5 relative">
            <div class="font-serif font-bold text-sm text-crimson mb-1.5 flex items-center gap-1.5">
              <span class="seal-stamp-sm">太史公曰</span>
            </div>
            ${
              post.historianComment
                ? `<p class="font-serif text-sm text-ink leading-7 whitespace-pre-wrap">${escapeHtml(post.historianComment)}</p>`
                : `<p class="font-serif text-xs text-stone-400 italic">（本篇太史令尚未題寫史評）</p>`
            }
          </div>

          <!-- Ratings Summary -->
          <div class="flex items-center justify-between bg-white/75 border border-amber-200/80 rounded-lg px-3.5 py-2.5">
            <div>
              <div class="text-xs font-serif font-bold text-stone-700">本篇史筆評星</div>
              <div class="text-[11px] text-stone-500">${stats.count} 位同窗蓋印評價</div>
            </div>
            <div class="text-right">
              <span class="font-serif font-black text-lg text-amber-600">${stats.avg ? `★ ${stats.avg}` : "尚無評分"}</span>
            </div>
          </div>

          <!-- Readers' Marginalia (讀者眉批) -->
          <div>
            <div class="font-serif font-bold text-xs text-crimson tracking-widest border-b border-amber-300/70 pb-1 mb-2">
              讀者眉批（共 ${comments.length} 則）
            </div>
            ${
              comments.length
                ? `<div class="space-y-2">
                    ${comments
                      .slice(0, 4)
                      .map(
                        (c) => `
                      <div class="bg-white/65 border-l-2 border-crimson/60 pl-2.5 pr-2 py-1.5 rounded-r text-xs font-serif">
                        <div class="text-stone-800 leading-relaxed">${escapeHtml(c.content)}</div>
                        <div class="text-[10px] text-stone-500 mt-0.5 text-right">—— ${escapeHtml(c.authorSeat)} ${escapeHtml(c.authorName)} 批</div>
                      </div>
                    `
                      )
                      .join("")}
                    ${
                      comments.length > 4
                        ? `<div class="text-[11px] text-center text-stone-500 font-serif">……還有 ${comments.length - 4} 則眉批，點下方按鈕查看全部</div>`
                        : ""
                    }
                  </div>`
                : `<p class="text-xs text-stone-400 font-serif italic">尚無同窗題寫眉批，歡迎搶頭香！</p>`
            }
          </div>
        </div>

        <div class="pt-2 border-t border-amber-200/70 flex items-center justify-between gap-2">
          <span class="text-[11px] text-stone-500 font-serif">第 ${postIdx + 1} / ${this.orderedPosts.length} 篇</span>
          <button type="button" id="btnBookOpenDetail" class="px-3 py-1.5 rounded-lg bg-crimson hover:bg-crimsonDark text-amber-50 text-xs font-serif font-bold shadow-sm transition cursor-pointer">
            🌟 評星與題寫眉批
          </button>
        </div>
      </div>
    `;

    // Vertical mode flows Right -> Left; Horizontal mode flows Left -> Right
    this.containerEl.innerHTML = this._wrapSpread({
      leftHtml: this.verticalMode ? commentaryLeafHtml : articleLeafHtml,
      rightHtml: this.verticalMode ? articleLeafHtml : commentaryLeafHtml,
      banxinTitle: `${bookTitle}・${post.category}`,
      banxinPage: `第${toChineseNum(postIdx + 1)}葉`,
      animClass
    });

    this.containerEl.querySelector("#btnBookOpenDetail")?.addEventListener("click", () => {
      if (this.onOpenPostDetail) this.onOpenPostDetail(post.id);
    });
  }

  _wrapSpread({ leftHtml, rightHtml, banxinTitle, banxinPage, animClass }) {
    return `
      <div class="book-spread ${animClass}">
        <div class="book-leaf book-leaf-left">${leftHtml}</div>
        <div class="book-spine-center" aria-hidden="true">
          <div class="banxin-fishtail"></div>
          <div class="banxin-text">${escapeHtml(banxinTitle)}</div>
          <div class="banxin-text">${escapeHtml(banxinPage)}</div>
          <div class="banxin-fishtail" style="transform: rotate(180deg)"></div>
        </div>
        <div class="book-leaf book-leaf-right">${rightHtml}</div>
      </div>
    `;
  }

  /** 生成列印／PDF 紀念冊專用的完整版面 */
  renderPrintVersion() {
    if (!this.printContainerEl) return;
    const bookTitle = this.classInfo?.bookTitle || "班級史記";
    const className = this.classInfo?.name || "";

    const coverHtml = `
      <div class="print-page flex flex-col items-center justify-center text-center space-y-6">
        <img src="LMLOGO.png" alt="龍門國中校徽" class="w-14 h-14 object-contain">
        <div class="text-sm tracking-[0.35em]">八下國文 張釋之執法 × 史記共編</div>
        <h1 class="text-5xl font-black tracking-[0.25em] py-6 border-y-4 border-double border-red-900">${escapeHtml(bookTitle)}</h1>
        <p class="text-lg">${escapeHtml(className)} 眾太史令共纂典藏紀念本</p>
        <p class="text-sm text-stone-600">中華民國一一五年（2026）・共收錄 ${this.orderedPosts.length} 篇</p>
      </div>
    `;

    const pagesHtml = this.orderedPosts
      .map((post, i) => {
        const stats = this._getRatingStats(post.id);
        const comments = this.commentsMap.get(post.id) || [];
        return `
          <div class="print-page space-y-4">
            <div class="flex items-baseline justify-between border-b-2 border-red-900 pb-2">
              <div>
                <span class="text-xs font-bold text-red-900">${escapeHtml(VOLUME_NAMES[post.category] || post.category)}</span>
                <h2 class="text-2xl font-bold mt-1">〈${escapeHtml(post.title)}〉</h2>
                ${post.subject ? `<div class="text-xs text-stone-600">傳主／對象：${escapeHtml(post.subject)}</div>` : ""}
              </div>
              <div class="text-right text-sm font-bold text-red-900">
                太史令：${escapeHtml(post.authorSeat)} ${escapeHtml(post.authorName)}
                <div class="text-xs font-normal text-stone-500">第 ${i + 1} 篇</div>
              </div>
            </div>

            <div class="text-base leading-8 whitespace-pre-wrap">${escapeHtml(post.content)}</div>

            ${
              post.historianComment
                ? `<div class="border-l-4 border-red-900 pl-4 py-2 bg-stone-50">
                    <div class="font-bold text-sm text-red-900 mb-1">【太史公曰】</div>
                    <div class="text-sm leading-7 whitespace-pre-wrap">${escapeHtml(post.historianComment)}</div>
                  </div>`
                : ""
            }

            <div class="pt-3 border-t border-stone-300 text-xs text-stone-700 space-y-1">
              <div><strong>史筆評星：</strong>${stats.avg ? `${stats.avg} ★（共 ${stats.count} 人評分）` : "尚無評分"}</div>
              ${
                comments.length
                  ? `<div><strong>讀者眉批：</strong></div>` +
                    comments
                      .map(
                        (c) =>
                          `<div class="pl-3">・${escapeHtml(c.content)} —— ${escapeHtml(c.authorSeat)} ${escapeHtml(c.authorName)}</div>`
                      )
                      .join("")
                  : ""
              }
            </div>
          </div>
        `;
      })
      .join("");

    this.printContainerEl.innerHTML = coverHtml + pagesHtml;
  }
}

  global.AntiqueBookReader = AntiqueBookReader;
})(window);
