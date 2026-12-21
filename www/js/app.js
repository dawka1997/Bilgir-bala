/* Bilgir Bala — Complete Offline Mobile App Logic */
(function () {
  const STORAGE_KEY = 'bilgir_bala_mobile_v2';
  const DATA = window.BOOK_DATA;

  const defaultState = {
    name: 'Bilgir Oqıwshı',
    avatar: 'dawran', // 'dawran' | 'aysuliw'
    equipped: '',
    coins: 50,
    sound: true,
    voiceTts: true,
    readerTheme: 'light', // 'light' | 'sepia' | 'dark'
    fontSize: 18,
    currentBookId: 1, // 0 = Kirisiw, 1..24 = lessons
    readLessons: [],
    bookmarks: [],
    stars: {}, // { lessonId: 1..3 }
    bestWpm: {}, // { lessonId: wpm }
    ownedItems: []
  };

  let state = loadState();
  let activeTab = 'lessons'; // 'lessons' | 'book' | 'games' | 'class' | 'profile'
  let subView = null; // null | { type: 'lesson', id: 1, mode: 'read'|'quiz' } | { type: 'minigame', game: '...' }
  let chapterFilter = 'all';
  let searchQuery = '';
  let deferredInstallPrompt = null;

  // Karaoke & WPM timer state
  let karaokeTimer = null;
  let karaokeIdx = -1;
  let audioPlayer = null;
  let wpmStartTime = null;
  let wpmTickInterval = null;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return Object.assign({}, defaultState);
      return Object.assign({}, defaultState, JSON.parse(raw));
    } catch (e) {
      return Object.assign({}, defaultState);
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {}
    renderTopBar();
  }

  // Synthesized offline sound effects (zero external MP3 required)
  let audioCtx = null;
  function playSfx(type) {
    if (!state.sound) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);

      if (type === 'ok') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(523.25, now);
        osc.frequency.setValueAtTime(659.25, now + 0.08);
        osc.frequency.setValueAtTime(783.99, now + 0.16);
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
        osc.start(now);
        osc.stop(now + 0.33);
      } else if (type === 'err') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(240, now);
        osc.frequency.setValueAtTime(170, now + 0.12);
        gain.gain.setValueAtTime(0.15, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
        osc.start(now);
        osc.stop(now + 0.29);
      } else if (type === 'win') {
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
          const o = audioCtx.createOscillator();
          const g = audioCtx.createGain();
          o.type = 'sine';
          o.connect(g);
          g.connect(audioCtx.destination);
          o.frequency.setValueAtTime(freq, now + i * 0.09);
          g.gain.setValueAtTime(0.14, now + i * 0.09);
          g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.28);
          o.start(now + i * 0.09);
          o.stop(now + i * 0.09 + 0.29);
        });
      } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440, now);
        gain.gain.setValueAtTime(0.05, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
        osc.start(now);
        osc.stop(now + 0.07);
      }
    } catch (e) {}
  }

  let toastTimeout = null;
  function showToast(msg) {
    let el = document.getElementById('app-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'app-toast';
      el.className = 'toast-popup';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.style.display = 'block';
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      el.style.display = 'none';
    }, 3200);
  }

  function stopKaraoke() {
    if (karaokeTimer) {
      clearTimeout(karaokeTimer);
      karaokeTimer = null;
    }
    karaokeIdx = -1;
    if (window.speechSynthesis) {
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }
    if (audioPlayer) {
      try { audioPlayer.pause(); audioPlayer = null; } catch (e) {}
    }
    document.querySelectorAll('.karaoke-unit.speaking').forEach(el => el.classList.remove('speaking'));
    const btn = document.getElementById('btn-karaoke');
    if (btn) btn.innerHTML = '▶️ Dawıslap / Karaoke oqıw';
  }

  function stopWpmTimer() {
    if (wpmTickInterval) {
      clearInterval(wpmTickInterval);
      wpmTickInterval = null;
    }
    wpmStartTime = null;
  }

  function getAvatarEmoji() {
    const base = state.avatar === 'aysuliw' ? '👧' : '👦';
    if (!state.equipped) return base;
    const item = DATA.shop.find(s => s.id === state.equipped);
    return item ? (base + item.icon) : base;
  }

  function getTotalStars() {
    return Object.values(state.stars).reduce((a, b) => a + (Number(b) || 0), 0);
  }

  function renderTopBar() {
    const av = document.getElementById('top-avatar');
    const nm = document.getElementById('top-name');
    const rd = document.getElementById('top-read');
    const st = document.getElementById('top-stars');
    const cn = document.getElementById('top-coins');
    const snd = document.getElementById('top-sound');
    if (av) av.textContent = getAvatarEmoji();
    if (nm) nm.textContent = state.name;
    if (rd) rd.textContent = `📖 ${state.readLessons.length}/24`;
    if (st) st.textContent = `⭐ ${getTotalStars()}/72`;
    if (cn) cn.textContent = `🪙 ${state.coins}`;
    if (snd) snd.textContent = state.sound ? '🔊' : '🔇';
  }

  function navigateTab(tab, pushHist = true) {
    stopKaraoke();
    stopWpmTimer();
    playSfx('tap');
    activeTab = tab;
    subView = null;
    document.querySelectorAll('.nav-item').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });
    if (pushHist) {
      history.pushState({ tab, subView: null }, '');
    }
    renderMain();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openSubView(sv, pushHist = true) {
    stopKaraoke();
    stopWpmTimer();
    playSfx('tap');
    subView = sv;
    if (pushHist) {
      history.pushState({ tab: activeTab, subView: sv }, '');
    }
    renderMain();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleBackNavigation() {
    if (subView) {
      stopKaraoke();
      stopWpmTimer();
      subView = null;
      renderMain();
      return true;
    }
    if (activeTab !== 'lessons') {
      navigateTab('lessons', false);
      return true;
    }
    return false;
  }

  // Hardware back button support (Browser + Capacitor Android)
  window.addEventListener('popstate', (e) => {
    stopKaraoke();
    stopWpmTimer();
    if (e.state && e.state.tab) {
      activeTab = e.state.tab;
      subView = e.state.subView || null;
      document.querySelectorAll('.nav-item').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.tab === activeTab);
      });
      renderMain();
    } else {
      handleBackNavigation();
    }
  });

  if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App) {
    window.Capacitor.Plugins.App.addListener('backButton', () => {
      const handled = handleBackNavigation();
      if (!handled) {
        window.Capacitor.Plugins.App.exitApp();
      }
    });
  }

  // Escape HTML helper
  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Highlight glossary words interactively inside text
  function decorateGlossaryText(text, glossary) {
    let safe = esc(text);
    if (!glossary || !glossary.length) return safe;
    glossary.forEach((g, idx) => {
      const baseWord = g.word.split(',')[0].trim();
      if (baseWord.length < 3) return;
      const escapedPattern = baseWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`(${escapedPattern}[a-zA-ZáǵıńóúÁǴÍŃÓÚ]*)`, 'gi');
      safe = safe.replace(regex, `<span class="gloss-word" data-gidx="${idx}">$1</span>`);
    });
    return safe;
  }

  function renderMain() {
    const root = document.getElementById('app-main');
    if (!root) return;

    if (subView && subView.type === 'lesson') {
      renderLessonView(root, subView.id, subView.mode || 'read');
      return;
    }
    if (subView && subView.type === 'intro') {
      renderIntroView(root);
      return;
    }
    if (subView && subView.type === 'minigame') {
      renderMiniGameArena(root, subView.game);
      return;
    }

    if (activeTab === 'lessons') renderLessonsRoadmap(root);
    else if (activeTab === 'book') renderContinuousBook(root);
    else if (activeTab === 'games') renderGamesMenu(root);
    else if (activeTab === 'class') renderClassroomGames(root);
    else if (activeTab === 'profile') renderProfileAndShop(root);
  }

  // =========================================================================
  // TAB 1: SABAQLAR (24-Lesson Roadmap)
  // =========================================================================
  function renderLessonsRoadmap(root) {
    let installHtml = '';
    if (deferredInstallPrompt) {
      installHtml = `
        <div class="install-banner">
          <div>📲 <b>Bilgir Bala</b> qosımtasın telefonǵa ornatıń (Internetsiz isleydi!)</div>
          <button class="btn btn-primary btn-sm" id="btn-pwa-install">Ornatıw</button>
        </div>`;
    }

    let html = `
      ${installHtml}
      <div class="card" style="background:linear-gradient(135deg,#E3F2FD,#FFF8E1); border-color:#BBDEFB;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;">
          <div>
            <div style="font-size:0.78rem; font-weight:800; color:#1368CE; text-transform:uppercase;">2-klass • I bólim (1–24-sabaqlar)</div>
            <h2 style="margin:4px 0 6px; font-size:1.25rem;">📚 Oqıw sawatlılığı — Elektron kitap & Oyınlar</h2>
            <div style="font-size:0.84rem; color:#4A5B75;">${esc(DATA.meta.authors)} • ${esc(DATA.meta.publisher)}</div>
          </div>
          <button class="btn btn-amber btn-sm" id="btn-open-intro">👋 Kirisiw & Belgiler</button>
        </div>
      </div>

      <div class="toolbar">
        <button class="chip ${chapterFilter === 'all' ? 'active' : ''}" data-ch="all">Barlıǵı (24)</button>
        ${DATA.chapters.map(c => `
          <button class="chip ${chapterFilter === c.id ? 'active' : ''}" data-ch="${c.id}">${esc(c.num)}: ${esc(c.title)}</button>
        `).join('')}
        <input type="search" class="search-input" id="lesson-search" placeholder="🔍 Sabaq yamasa avtor izlew..." value="${esc(searchQuery)}">
      </div>
    `;

    const q = searchQuery.trim().toLowerCase();
    DATA.chapters.forEach(ch => {
      if (chapterFilter !== 'all' && chapterFilter !== ch.id) return;
      const chLessons = DATA.lessons.filter(l => {
        if (l.chapter !== ch.id) return false;
        if (!q) return true;
        return l.title.toLowerCase().includes(q) || l.author.toLowerCase().includes(q) || l.content.join(' ').toLowerCase().includes(q);
      });
      if (!chLessons.length) return;

      html += `
        <div class="chapter-banner" style="background:${ch.color};">
          <div>
            <div style="font-size:0.76rem; font-weight:800; opacity:0.9;">${esc(ch.num)} • ${esc(ch.range)}</div>
            <div style="font-size:1.08rem; font-weight:900;">${esc(ch.title)}</div>
          </div>
          <div style="font-size:1.4rem;">📖</div>
        </div>
        <div class="lessons-grid">
          ${chLessons.map(l => {
            const isRead = state.readLessons.includes(l.id);
            const stCount = state.stars[l.id] || 0;
            const starsStr = '⭐'.repeat(stCount) + '☆'.repeat(3 - stCount);
            return `
              <div class="lesson-card" data-open-lesson="${l.id}">
                <div class="lesson-num" style="background:${ch.color};">${l.id}</div>
                <div class="lesson-info">
                  <div class="lesson-title">${esc(l.title)}</div>
                  <div class="lesson-sub">
                    <span>✍️ ${esc(l.author)}</span>
                    <span class="badge">${esc(l.genre)}</span>
                    ${isRead ? '<span class="badge badge-read">✅ Oqıldı</span>' : ''}
                  </div>
                </div>
                <div style="font-size:0.86rem; font-weight:800; color:#F59E0B; white-space:nowrap;">${starsStr}</div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    });

    root.innerHTML = html;

    const btnInstall = document.getElementById('btn-pwa-install');
    if (btnInstall && deferredInstallPrompt) {
      btnInstall.onclick = async () => {
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        renderLessonsRoadmap(root);
      };
    }

    document.getElementById('btn-open-intro').onclick = () => openSubView({ type: 'intro' });

    root.querySelectorAll('.chip[data-ch]').forEach(btn => {
      btn.onclick = () => {
        playSfx('tap');
        chapterFilter = btn.dataset.ch;
        renderLessonsRoadmap(root);
      };
    });

    const sInput = document.getElementById('lesson-search');
    sInput.oninput = (e) => {
      searchQuery = e.target.value;
      renderLessonsRoadmap(root);
      const newInput = document.getElementById('lesson-search');
      if (newInput) {
        newInput.focus();
        newInput.setSelectionRange(searchQuery.length, searchQuery.length);
      }
    };

    root.querySelectorAll('[data-open-lesson]').forEach(card => {
      card.onclick = () => {
        const id = Number(card.dataset.openLesson);
        state.currentBookId = id;
        saveState();
        openSubView({ type: 'lesson', id, mode: 'read' });
      };
    });
  }

  function renderIntroView(root) {
    const intro = DATA.intro;
    root.innerHTML = `
      <div style="margin-bottom:12px;">
        <button class="btn btn-outline btn-sm" id="btn-back-intro">⬅️ Sabaqlarǵa qaytıw</button>
      </div>
      <div class="card">
        <span class="badge">Kirisiw beti (2–3-betler)</span>
        <h2 style="margin:8px 0 12px;">👋 ${esc(intro.title)}</h2>
        ${intro.paragraphs.map(p => `<p style="line-height:1.7; font-size:1.02rem;">${esc(p)}</p>`).join('')}
        <hr style="border:none; border-top:2px dashed #DCE7F7; margin:18px 0;">
        <h3 style="margin:0 0 10px; font-size:1.05rem;">📌 Sabaqlıqtaǵı shártli belgiler:</h3>
        <div class="glossary-grid">
          ${intro.symbols.map(s => `
            <div class="glossary-card" style="display:flex; align-items:center; gap:9px; font-weight:700;">
              <span style="font-size:1.35rem;">${s.icon}</span>
              <span>${esc(s.label)}</span>
            </div>
          `).join('')}
        </div>
        <div style="margin-top:16px; font-size:0.82rem; color:var(--muted);">
          <b>Pikir bildiriwshiler:</b> ${esc(DATA.meta.reviewers)}
        </div>
      </div>
    `;
    document.getElementById('btn-back-intro').onclick = () => handleBackNavigation();
  }

  // =========================================================================
  // TAB 2: KITAP (Full Continuous E-Book Reader) & Single Lesson View
  // =========================================================================
  function renderContinuousBook(root) {
    const id = state.currentBookId || 1;
    renderLessonView(root, id, 'read', true);
  }

  function renderLessonView(root, lessonId, mode, isContinuousBookTab = false) {
    const lesson = DATA.lessons.find(l => l.id === lessonId) || DATA.lessons[0];
    const ch = DATA.chapters.find(c => c.id === lesson.chapter);
    const isRead = state.readLessons.includes(lesson.id);
    const isBookmarked = state.bookmarks.includes(lesson.id);
    const wordCount = lesson.content.join(' ').trim().split(/\s+/).filter(Boolean).length;

    let topControls = '';
    if (isContinuousBookTab) {
      topControls = `
        <div class="card" style="padding:12px 14px; display:flex; flex-wrap:wrap; gap:8px; align-items:center; justify-content:space-between;">
          <select id="book-toc-select" style="flex:1; min-width:210px; padding:9px 12px; border-radius:12px; border:2px solid var(--border); font-weight:800; font-size:0.9rem;">
            ${DATA.lessons.map(l => `<option value="${l.id}" ${l.id === lesson.id ? 'selected' : ''}>${l.id}-sabaq. ${esc(l.title)} (${esc(l.author)})</option>`).join('')}
          </select>
          <div style="display:flex; gap:6px; align-items:center;">
            <button class="btn btn-outline btn-sm" id="btn-font-dec">A-</button>
            <button class="btn btn-outline btn-sm" id="btn-font-inc">A+</button>
            <button class="btn btn-outline btn-sm" id="btn-theme-cycle" title="Qaǵaz reńi">🎨 ${state.readerTheme === 'light' ? 'Aq' : state.readerTheme === 'sepia' ? 'Sepiya' : 'Túngi'}</button>
            <button class="btn btn-outline btn-sm" id="btn-bookmark">${isBookmarked ? '🔖' : '🏷️'}</button>
          </div>
        </div>
      `;
    } else {
      topControls = `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:12px; flex-wrap:wrap;">
          <button class="btn btn-outline btn-sm" id="btn-back-lessons">⬅️ Sabaqlarǵa qaytıw</button>
          <div style="display:flex; gap:6px;">
            <button class="btn ${mode === 'read' ? 'btn-primary' : 'btn-outline'} btn-sm" id="btn-mode-read">📖 Sabaqtı oqıw</button>
            <button class="btn ${mode === 'quiz' ? 'btn-amber' : 'btn-outline'} btn-sm" id="btn-mode-quiz">🎮 Sabaq sınaǵı (${state.stars[lesson.id] || 0}⭐)</button>
          </div>
        </div>
      `;
    }

    if (mode === 'quiz' && !isContinuousBookTab) {
      root.innerHTML = topControls + `<div id="lesson-quiz-mount"></div>`;
      bindLessonHeaderNav(lesson, isContinuousBookTab);
      mountLessonQuiz(document.getElementById('lesson-quiz-mount'), lesson);
      return;
    }

    // Build reading sentences/stanzas wrapped for Karaoke highlighting
    let unitCounter = 0;
    const bodyHtml = lesson.content.map(block => {
      if (lesson.isPoem) {
        const lines = block.split('\n').map(ln => {
          const uid = unitCounter++;
          return `<span class="karaoke-unit" data-kunit="${uid}">${decorateGlossaryText(ln, lesson.glossary)}</span>`;
        }).join('\n');
        return `<div class="stanza-block">${lines}</div>`;
      } else {
        const sentences = block.match(/[^.!?]+[.!?…]*/g) || [block];
        const spans = sentences.map(s => {
          const uid = unitCounter++;
          return `<span class="karaoke-unit" data-kunit="${uid}">${decorateGlossaryText(s, lesson.glossary)}</span>`;
        }).join(' ');
        return `<div class="para-block">${spans}</div>`;
      }
    }).join('');

    root.innerHTML = `
      ${topControls}
      <div class="reader-shell theme-${state.readerTheme}">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
          <div>
            <span class="badge" style="background:${ch.color}; color:#fff;">${esc(ch.num)} • ${lesson.id}-sabaq</span>
            <span class="badge">${esc(lesson.genre)}</span>
            <span class="badge">📏 ${wordCount} sóz</span>
            ${state.bestWpm[lesson.id] ? `<span class="badge badge-read">⚡ ${state.bestWpm[lesson.id]} sóz/min</span>` : ''}
          </div>
          ${isContinuousBookTab ? `<button class="btn btn-amber btn-sm" id="btn-jump-lesson-quiz">🎮 Sabaq sınaǵı (${state.stars[lesson.id] || 0}⭐)</button>` : ''}
        </div>

        <h1 style="margin:4px 0 4px; font-size:1.42rem;">${esc(lesson.title)}</h1>
        <div style="font-size:0.88rem; opacity:0.8; font-weight:700; margin-bottom:14px;">✍️ ${esc(lesson.author)}</div>

        ${lesson.warmup ? `
          <div class="warmup-box">
            <div style="font-weight:800; font-size:0.86rem; color:#B26A00; margin-bottom:4px;">🧠 ${esc(lesson.warmup.title)}</div>
            <div style="white-space:pre-line; font-weight:600;">${esc(lesson.warmup.text)}</div>
            ${lesson.warmup.answer ? `<button class="btn btn-amber btn-sm" style="margin-top:8px;" id="btn-reveal-warmup">👀 Juwabın kóriw</button><div id="warmup-ans-text" style="display:none; margin-top:6px; font-weight:900; color:#1E7A30;">Juwabı: ${esc(lesson.warmup.answer)}</div>` : ''}
          </div>
        ` : ''}

        <!-- Karaoke & Speed Reading Bar -->
        <div style="background:rgba(19,104,206,0.08); border-radius:14px; padding:10px 12px; display:flex; flex-wrap:wrap; gap:8px; align-items:center; justify-content:space-between; margin-bottom:12px;">
          <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
            <button class="btn btn-primary btn-sm" id="btn-karaoke">▶️ Dawıslap / Karaoke oqıw</button>
            <select id="karaoke-speed" style="padding:6px 9px; border-radius:10px; border:1.5px solid #B8D0F4; font-weight:700; font-size:0.8rem;">
              <option value="0.75">🐢 Áste</option>
              <option value="1" selected>🚶 Ortasha</option>
              <option value="1.35">🐇 Tez</option>
            </select>
          </div>
          <div style="display:flex; gap:6px; align-items:center;">
            <button class="btn btn-green btn-sm" id="btn-wpm-toggle">⏱️ Oqıw tezligi</button>
            <span id="wpm-live-label" style="font-weight:800; font-size:0.82rem;"></span>
          </div>
        </div>

        <!-- Main Authentic Reading Text -->
        <div class="reading-body ${lesson.isPoem ? 'poem-mode' : ''}" id="reading-text-area" style="font-size:${state.fontSize}px;">
          ${bodyHtml}
        </div>

        ${lesson.funFact ? `
          <div class="funfact-box">
            <div style="font-weight:900; color:#1E7A30; margin-bottom:4px;">💡 Bul qızıq!</div>
            <div>${esc(lesson.funFact)}</div>
          </div>
        ` : ''}

        ${lesson.glossary && lesson.glossary.length ? `
          <div style="margin-top:18px;">
            <h3 style="margin:0 0 6px; font-size:1.02rem;">📘 Túsindirme sózlik (sóz ústine bassańız da shıǵadı):</h3>
            <div class="glossary-grid">
              ${lesson.glossary.map(g => `
                <div class="glossary-card">
                  <b style="color:#D97706;">${esc(g.word)}</b> — <span>${esc(g.meaning)}</span>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}

        ${lesson.questions && lesson.questions.length ? `
          <div style="margin-top:18px;">
            <h3 style="margin:0 0 8px; font-size:1.02rem;">❓ Sorawlar hám tapsırmalar (juwabın kóriw ushın basıń):</h3>
            ${lesson.questions.map((item, idx) => `
              <div class="qa-item" data-qa="${idx}">
                <div style="font-weight:800;">${idx + 1}. ${esc(item.q)}</div>
                <div class="qa-ans">✅ ${esc(item.a)}</div>
              </div>
            `).join('')}
          </div>
        ` : ''}

        <div style="margin-top:20px; display:flex; flex-wrap:wrap; gap:10px; justify-content:space-between; align-items:center;">
          <button class="btn ${isRead ? 'btn-outline' : 'btn-green'}" id="btn-mark-read">
            ${isRead ? '✅ Sabaq oqılǵan' : '✅ Sabaqtı oqıp boldım (+10 🪙)'}
          </button>
          <button class="btn btn-amber" id="btn-start-lesson-game">🎮 Sabaq oyının oynaw ➡️</button>
        </div>

        <hr style="border:none; border-top:1.5px solid var(--border); margin:18px 0 12px;">
        <div style="display:flex; justify-content:space-between; gap:8px;">
          <button class="btn btn-outline btn-sm" id="btn-prev-lesson" ${lesson.id <= 1 ? 'disabled style="opacity:0.4;"' : ''}>⬅️ Aldınǵı sabaq</button>
          <button class="btn btn-outline btn-sm" id="btn-next-lesson" ${lesson.id >= 24 ? 'disabled style="opacity:0.4;"' : ''}>Keyingi sabaq ➡️</button>
        </div>
      </div>
    `;

    bindLessonHeaderNav(lesson, isContinuousBookTab);

    // Warmup reveal
    const revBtn = document.getElementById('btn-reveal-warmup');
    if (revBtn) {
      revBtn.onclick = () => {
        playSfx('ok');
        document.getElementById('warmup-ans-text').style.display = 'block';
        revBtn.style.display = 'none';
      };
    }

    // Glossary click inside reading text
    root.querySelectorAll('.gloss-word').forEach(span => {
      span.onclick = () => {
        const g = lesson.glossary[Number(span.dataset.gidx)];
        if (g) {
          playSfx('tap');
          showToast(`📘 ${g.word}: ${g.meaning}`);
        }
      };
    });

    // Q&A accordion
    root.querySelectorAll('.qa-item').forEach(box => {
      box.onclick = () => {
        playSfx('tap');
        box.classList.toggle('open');
      };
    });

    // Karaoke audio / sentence pacer
    const btnKaraoke = document.getElementById('btn-karaoke');
    btnKaraoke.onclick = () => {
      if (karaokeTimer || audioPlayer) {
        stopKaraoke();
        return;
      }
      startKaraokeForLesson(lesson);
    };

    // WPM Speed Reading Timer
    const btnWpm = document.getElementById('btn-wpm-toggle');
    const lblWpm = document.getElementById('wpm-live-label');
    btnWpm.onclick = () => {
      if (!wpmStartTime) {
        playSfx('tap');
        wpmStartTime = Date.now();
        btnWpm.textContent = '⏹️ Oqıp boldım!';
        btnWpm.className = 'btn btn-amber btn-sm';
        lblWpm.textContent = '0 sek...';
        wpmTickInterval = setInterval(() => {
          const sec = Math.floor((Date.now() - wpmStartTime) / 1000);
          lblWpm.textContent = `${sec} sek`;
        }, 500);
      } else {
        const elapsedSec = Math.max(3, (Date.now() - wpmStartTime) / 1000);
        stopWpmTimer();
        const wpm = Math.round((wordCount / elapsedSec) * 60);
        btnWpm.textContent = '⏱️ Qayta ólshew';
        btnWpm.className = 'btn btn-green btn-sm';
        state.bestWpm[lesson.id] = Math.max(wpm, state.bestWpm[lesson.id] || 0);
        if (!state.readLessons.includes(lesson.id)) {
          state.readLessons.push(lesson.id);
          state.coins += 15;
        }
        saveState();
        playSfx('win');
        const gradeMsg = wpm >= 45 ? 'Bárekella! 2-klass normasına júdá jaqsı!' : 'Jaqsı háreket! Jáne bir márte dawıslap oqıp shınıǵıń.';
        lblWpm.textContent = `⚡ ${wpm} sóz/min`;
        showToast(`⚡ Oqıw tezligińiz: minutına ${wpm} sóz! ${gradeMsg}`);
      }
    };

    // Mark as read
    document.getElementById('btn-mark-read').onclick = () => {
      if (!state.readLessons.includes(lesson.id)) {
        state.readLessons.push(lesson.id);
        state.coins += 10;
        saveState();
        playSfx('win');
        showToast('🎉 Bárekella! Sabaq oqıldı (+10 🪙 tanga)');
        renderLessonView(root, lesson.id, 'read', isContinuousBookTab);
      } else {
        showToast('✅ Bul sabaqtı álleqashan oqıp shıqqansız!');
      }
    };

    document.getElementById('btn-start-lesson-game').onclick = () => {
      openSubView({ type: 'lesson', id: lesson.id, mode: 'quiz' });
    };

    const jumpQuiz = document.getElementById('btn-jump-lesson-quiz');
    if (jumpQuiz) {
      jumpQuiz.onclick = () => openSubView({ type: 'lesson', id: lesson.id, mode: 'quiz' });
    }

    document.getElementById('btn-prev-lesson').onclick = () => {
      if (lesson.id > 1) {
        stopKaraoke();
        stopWpmTimer();
        state.currentBookId = lesson.id - 1;
        saveState();
        if (isContinuousBookTab) renderContinuousBook(root);
        else openSubView({ type: 'lesson', id: lesson.id - 1, mode: 'read' }, false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    };

    document.getElementById('btn-next-lesson').onclick = () => {
      if (lesson.id < 24) {
        stopKaraoke();
        stopWpmTimer();
        state.currentBookId = lesson.id + 1;
        saveState();
        if (isContinuousBookTab) renderContinuousBook(root);
        else openSubView({ type: 'lesson', id: lesson.id + 1, mode: 'read' }, false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    };
  }

  function bindLessonHeaderNav(lesson, isContinuousBookTab) {
    if (isContinuousBookTab) {
      const toc = document.getElementById('book-toc-select');
      if (toc) {
        toc.onchange = (e) => {
          stopKaraoke();
          state.currentBookId = Number(e.target.value);
          saveState();
          renderContinuousBook(document.getElementById('app-main'));
        };
      }
      const fDec = document.getElementById('btn-font-dec');
      const fInc = document.getElementById('btn-font-inc');
      const thm = document.getElementById('btn-theme-cycle');
      const bmk = document.getElementById('btn-bookmark');
      if (fDec) fDec.onclick = () => { state.fontSize = Math.max(15, state.fontSize - 2); saveState(); renderContinuousBook(document.getElementById('app-main')); };
      if (fInc) fInc.onclick = () => { state.fontSize = Math.min(26, state.fontSize + 2); saveState(); renderContinuousBook(document.getElementById('app-main')); };
      if (thm) thm.onclick = () => {
        const order = ['light', 'sepia', 'dark'];
        state.readerTheme = order[(order.indexOf(state.readerTheme) + 1) % order.length];
        saveState();
        renderContinuousBook(document.getElementById('app-main'));
      };
      if (bmk) bmk.onclick = () => {
        const idx = state.bookmarks.indexOf(lesson.id);
        if (idx >= 0) { state.bookmarks.splice(idx, 1); showToast('🏷️ Betlik alıp taslandı'); }
        else { state.bookmarks.push(lesson.id); showToast('🔖 Sabaq betlikke saqlandı!'); }
        saveState();
        renderContinuousBook(document.getElementById('app-main'));
      };
    } else {
      const bBack = document.getElementById('btn-back-lessons');
      const bRead = document.getElementById('btn-mode-read');
      const bQuiz = document.getElementById('btn-mode-quiz');
      if (bBack) bBack.onclick = () => handleBackNavigation();
      if (bRead) bRead.onclick = () => openSubView({ type: 'lesson', id: lesson.id, mode: 'read' }, false);
      if (bQuiz) bQuiz.onclick = () => openSubView({ type: 'lesson', id: lesson.id, mode: 'quiz' }, false);
    }
  }

  function startKaraokeForLesson(lesson) {
    const units = Array.from(document.querySelectorAll('.karaoke-unit'));
    if (!units.length) return;
    const btn = document.getElementById('btn-karaoke');
    if (btn) btn.innerHTML = '⏹️ Toqtatıw';

    // First check if a recorded Karakalpak MP3 exists in audio/lesson_<id>.mp3
    const mp3Path = `./audio/lesson_${lesson.id}.mp3`;
    const testAudio = new Audio(mp3Path);
    let mp3Started = false;
    testAudio.oncanplaythrough = () => {
      if (mp3Started) return;
      mp3Started = true;
      audioPlayer = testAudio;
      audioPlayer.play();
    };
    testAudio.onerror = () => {
      // Fallback to built-in Karaoke Sentence Highlighter + optional Web Speech TTS
      runSentenceKaraoke(units);
    };
    testAudio.load();
  }

  function phoneticKarakalpak(txt) {
    return txt
      .replace(/á/g, 'a').replace(/Á/g, 'A')
      .replace(/ǵ/g, 'g').replace(/Ǵ/g, 'G')
      .replace(/ı/g, 'i').replace(/Í/g, 'I')
      .replace(/ń/g, 'ng').replace(/Ń/g, 'Ng')
      .replace(/ó/g, 'ö').replace(/Ó/g, 'Ö')
      .replace(/ú/g, 'ü').replace(/Ú/g, 'Ü');
  }

  function runSentenceKaraoke(units) {
    karaokeIdx = 0;
    const speedSel = document.getElementById('karaoke-speed');
    const speed = speedSel ? Number(speedSel.value) : 1;

    function step() {
      if (karaokeIdx < 0 || karaokeIdx >= units.length) {
        stopKaraoke();
        return;
      }
      units.forEach(u => u.classList.remove('speaking'));
      const cur = units[karaokeIdx];
      cur.classList.add('speaking');
      cur.scrollIntoView({ behavior: 'smooth', block: 'center' });

      const text = cur.textContent.trim();
      const words = text.split(/\s+/).filter(Boolean).length;
      const delayMs = Math.max(1500, Math.round((words * 520) / speed));

      if (state.sound && window.speechSynthesis) {
        try {
          window.speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(phoneticKarakalpak(text));
          const voices = window.speechSynthesis.getVoices() || [];
          const preferred = voices.find(v => /tr|kk|uz|az/i.test(v.lang)) || voices[0];
          if (preferred) u.voice = preferred;
          u.rate = Math.min(1.4, 0.9 * speed);
          window.speechSynthesis.speak(u);
        } catch (e) {}
      }

      karaokeIdx++;
      karaokeTimer = setTimeout(step, delayMs);
    }
    step();
  }

  // Per-Lesson 3-Star Challenge
  function mountLessonQuiz(container, lesson) {
    const questions = (lesson.quiz || []).map(q => ({
      q: q.q,
      options: q.options.slice(),
      ansText: q.options[q.ans]
    }));
    // Shuffle options per question so answers aren't always index 0
    questions.forEach(item => {
      item.options.sort(() => Math.random() - 0.5);
    });

    let idx = 0;
    let score = 0;

    function draw() {
      if (idx >= questions.length) {
        const ratio = score / Math.max(1, questions.length);
        const earnedStars = ratio >= 0.95 ? 3 : ratio >= 0.65 ? 2 : ratio > 0 ? 1 : 0;
        const prevStars = state.stars[lesson.id] || 0;
        if (earnedStars > prevStars) state.stars[lesson.id] = earnedStars;
        const coinReward = earnedStars * 8;
        state.coins += coinReward;
        if (!state.readLessons.includes(lesson.id)) state.readLessons.push(lesson.id);
        saveState();
        playSfx('win');

        container.innerHTML = `
          <div class="card" style="text-align:center; padding:26px 18px;">
            <div style="font-size:2.6rem; margin-bottom:8px;">${'⭐'.repeat(earnedStars)}${'☆'.repeat(3 - earnedStars)}</div>
            <h2 style="margin:0 0 6px;">${lesson.id}-sabaq sınaǵı juwmaqlandı!</h2>
            <p style="font-size:1.05rem; font-weight:700; color:var(--muted);">Durıs juwaplar: ${score} / ${questions.length} • Sıylıq: +${coinReward} 🪙</p>
            <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap; margin-top:16px;">
              <button class="btn btn-outline" id="btn-retry-lquiz">🔄 Qayta oynaw</button>
              <button class="btn btn-primary" id="btn-back-to-read">📖 Sabaq tekstine qaytıw</button>
              ${lesson.id < 24 ? `<button class="btn btn-green" id="btn-go-next-les">Keyingi (${lesson.id + 1}-sabaq) ➡️</button>` : ''}
            </div>
          </div>
        `;
        document.getElementById('btn-retry-lquiz').onclick = () => mountLessonQuiz(container, lesson);
        document.getElementById('btn-back-to-read').onclick = () => openSubView({ type: 'lesson', id: lesson.id, mode: 'read' }, false);
        const nxt = document.getElementById('btn-go-next-les');
        if (nxt) nxt.onclick = () => openSubView({ type: 'lesson', id: lesson.id + 1, mode: 'read' }, false);
        return;
      }

      const cur = questions[idx];
      container.innerHTML = `
        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <span class="badge">${lesson.id}-sabaq: ${esc(lesson.title)}</span>
            <span style="font-weight:800; color:var(--primary);">Soraw ${idx + 1} / ${questions.length}</span>
          </div>
          <h3 style="margin:6px 0 16px; font-size:1.12rem; line-height:1.45;">${esc(cur.q)}</h3>
          <div id="lquiz-opts">
            ${cur.options.map((opt, oi) => `<button class="option-btn" data-oi="${oi}">${esc(opt)}</button>`).join('')}
          </div>
        </div>
      `;

      let locked = false;
      container.querySelectorAll('.option-btn').forEach(btn => {
        btn.onclick = () => {
          if (locked) return;
          locked = true;
          const chosen = cur.options[Number(btn.dataset.oi)];
          if (chosen === cur.ansText) {
            btn.classList.add('correct');
            score++;
            playSfx('ok');
          } else {
            btn.classList.add('wrong');
            playSfx('err');
            container.querySelectorAll('.option-btn').forEach(b => {
              if (cur.options[Number(b.dataset.oi)] === cur.ansText) b.classList.add('correct');
            });
          }
          setTimeout(() => { idx++; draw(); }, 950);
        };
      });
    }
    draw();
  }

  // =========================================================================
  // TAB 3: OYINLAR (6 Topqir.uz-style Solo Mini-Games across all 24 lessons)
  // =========================================================================
  function renderGamesMenu(root) {
    const games = [
      { id: 'quiz', icon: '❓', color: '#1E88E5', title: 'Bilimdan Viktorinası', desc: 'Barlıq 24 sabaq boyınsha qızıqlı test sorawları' },
      { id: 'matching', icon: '🧩', color: '#2E9E44', title: 'Sózler Gáziynesi', desc: 'Túsindirme sózliktegi sózlerdi mánisi menen juplań' },
      { id: 'puzzles', icon: '🔐', color: '#FB8C00', title: 'Jumbaq, Rebus & Arifmetika', desc: 'Qaraqalpaq klaviaturası (Á, Ǵ, Í, Ń, Ó, Ú) menen sóz tabıń' },
      { id: 'proverbs', icon: '📜', color: '#8E24AA', title: 'Naqıl hám Qosıq Ustası', desc: 'Kitaptaǵı xalıq naqılları hám qosıq qatarların dawam etiń' },
      { id: 'sorting', icon: '🧺', color: '#00897B', title: 'Sózlerdi Saratla', desc: 'Tashkent/Nókis, Sport/Óner, Haywan/Qus, Atız/Baǵ boyınsha saratlań' },
      { id: 'sequence', icon: '🔢', color: '#E53935', title: 'Waqıyalar İzbe-izligi', desc: 'Ertek hám gúrriń waqıyaların durıs tártipte jaylastırıń' }
    ];

    root.innerHTML = `
      <div class="card" style="background:linear-gradient(135deg,#1368CE,#00897B); color:#fff; border:none;">
        <h2 style="margin:0 0 4px;">🎮 Topqır Oyınlar Maydanı</h2>
        <div style="font-size:0.88rem; opacity:0.92;">2-klass «Oqıw sawatlılığı» kitabındaǵı 24 sabaq tiykarında jaratılǵan 6 túrli intellektual oyın!</div>
      </div>
      <div class="games-grid">
        ${games.map(g => `
          <div class="game-tile" data-game="${g.id}">
            <div style="width:50px; height:50px; border-radius:15px; background:${g.color}; color:#fff; display:flex; align-items:center; justify-content:center; font-size:1.6rem; margin-bottom:10px;">${g.icon}</div>
            <div style="font-weight:900; font-size:1.05rem; margin-bottom:4px;">${esc(g.title)}</div>
            <div style="font-size:0.83rem; color:var(--muted); line-height:1.45;">${esc(g.desc)}</div>
          </div>
        `).join('')}
      </div>
    `;

    root.querySelectorAll('.game-tile').forEach(tile => {
      tile.onclick = () => openSubView({ type: 'minigame', game: tile.dataset.game });
    });
  }

  function renderMiniGameArena(root, gameId) {
    root.innerHTML = `
      <div style="margin-bottom:12px;">
        <button class="btn btn-outline btn-sm" id="btn-exit-game">⬅️ Oyınlar menyusına qaytıw</button>
      </div>
      <div id="arena-stage"></div>
    `;
    document.getElementById('btn-exit-game').onclick = () => handleBackNavigation();
    const stage = document.getElementById('arena-stage');

    if (gameId === 'quiz') runGlobalQuiz(stage);
    else if (gameId === 'matching') runGlossaryMatching(stage);
    else if (gameId === 'puzzles') runKarakalpakPuzzles(stage);
    else if (gameId === 'proverbs') runProverbsGame(stage);
    else if (gameId === 'sorting') runSortingGame(stage);
    else if (gameId === 'sequence') runSequenceGame(stage);
  }

  // Mini-game 1: Global Quiz
  function runGlobalQuiz(stage) {
    const pool = [];
    DATA.lessons.forEach(l => {
      (l.quiz || []).forEach(q => {
        const opts = q.options.slice().sort(() => Math.random() - 0.5);
        pool.push({ lessonId: l.id, lessonTitle: l.title, q: q.q, options: opts, ansText: q.options[q.ans] });
      });
    });
    pool.sort(() => Math.random() - 0.5);
    const round = pool.slice(0, 10);
    let idx = 0, score = 0;

    function draw() {
      if (idx >= round.length) {
        const reward = score * 3;
        state.coins += reward;
        saveState();
        playSfx('win');
        stage.innerHTML = `
          <div class="card" style="text-align:center; padding:26px;">
            <div style="font-size:3rem;">🏆</div>
            <h2>Viktorina nátiyjesi: ${score} / ${round.length}</h2>
            <p style="font-weight:700; color:var(--green);">Sıylıq: +${reward} 🪙 tanga qosıldı!</p>
            <button class="btn btn-primary" id="btn-replay-gquiz">🔄 Jańa 10 soraw oynaw</button>
          </div>`;
        document.getElementById('btn-replay-gquiz').onclick = () => runGlobalQuiz(stage);
        return;
      }
      const cur = round[idx];
      stage.innerHTML = `
        <div class="card">
          <div style="display:flex; justify-content:space-between; margin-bottom:8px;">
            <span class="badge">${cur.lessonId}-sabaq: ${esc(cur.lessonTitle)}</span>
            <b>${idx + 1} / ${round.length}</b>
          </div>
          <h3 style="margin:8px 0 16px;">${esc(cur.q)}</h3>
          ${cur.options.map((o, i) => `<button class="option-btn" data-i="${i}">${esc(o)}</button>`).join('')}
        </div>`;
      let locked = false;
      stage.querySelectorAll('.option-btn').forEach(b => {
        b.onclick = () => {
          if (locked) return;
          locked = true;
          const val = cur.options[Number(b.dataset.i)];
          if (val === cur.ansText) { b.classList.add('correct'); score++; playSfx('ok'); }
          else {
            b.classList.add('wrong'); playSfx('err');
            stage.querySelectorAll('.option-btn').forEach(x => {
              if (cur.options[Number(x.dataset.i)] === cur.ansText) x.classList.add('correct');
            });
          }
          setTimeout(() => { idx++; draw(); }, 900);
        };
      });
    }
    draw();
  }

  // Mini-game 2: Glossary Matching
  function runGlossaryMatching(stage) {
    const allPairs = [];
    DATA.lessons.forEach(l => {
      (l.glossary || []).forEach(g => allPairs.push({ word: g.word, meaning: g.meaning, lesson: l.id }));
    });
    allPairs.sort(() => Math.random() - 0.5);
    const subset = allPairs.slice(0, 5);
    const left = subset.map((p, i) => ({ id: i, text: p.word })).sort(() => Math.random() - 0.5);
    const right = subset.map((p, i) => ({ id: i, text: p.meaning })).sort(() => Math.random() - 0.5);

    let selLeft = null, selRight = null;
    const matchedIds = new Set();

    function draw() {
      if (matchedIds.size === subset.length) {
        state.coins += 15;
        saveState();
        playSfx('win');
        stage.innerHTML = `
          <div class="card" style="text-align:center; padding:26px;">
            <div style="font-size:3rem;">🧩</div>
            <h2>Bárekella! Barlıq sózler durıs tabıldı!</h2>
            <p style="font-weight:700; color:var(--green);">+15 🪙 tanga berildi!</p>
            <button class="btn btn-primary" id="btn-next-match">🔄 Keyingi sózler toparı</button>
          </div>`;
        document.getElementById('btn-next-match').onclick = () => runGlossaryMatching(stage);
        return;
      }

      stage.innerHTML = `
        <div class="card">
          <h3 style="margin:0 0 4px;">🧩 Sózler Gáziynesi</h3>
          <p style="margin:0 0 12px; font-size:0.85rem; color:var(--muted);">Shep táreptegi sózdi hám oń táreptegi onıń túsindirmesin izbe-iz basıń:</p>
          <div class="match-cols">
            <div style="display:flex; flex-direction:column; gap:8px;">
              ${left.map(item => `
                <div class="match-card ${matchedIds.has(item.id) ? 'matched' : ''} ${selLeft === item.id ? 'selected' : ''}" data-l="${item.id}">${esc(item.text)}</div>
              `).join('')}
            </div>
            <div style="display:flex; flex-direction:column; gap:8px;">
              ${right.map(item => `
                <div class="match-card ${matchedIds.has(item.id) ? 'matched' : ''} ${selRight === item.id ? 'selected' : ''}" data-r="${item.id}">${esc(item.text)}</div>
              `).join('')}
            </div>
          </div>
        </div>`;

      stage.querySelectorAll('[data-l]').forEach(el => {
        el.onclick = () => { selLeft = Number(el.dataset.l); checkPair(); };
      });
      stage.querySelectorAll('[data-r]').forEach(el => {
        el.onclick = () => { selRight = Number(el.dataset.r); checkPair(); };
      });
    }

    function checkPair() {
      if (selLeft !== null && selRight !== null) {
        if (selLeft === selRight) {
          matchedIds.add(selLeft);
          playSfx('ok');
        } else {
          playSfx('err');
        }
        selLeft = null;
        selRight = null;
      }
      draw();
    }
    draw();
  }

  // Mini-game 3: Puzzles with Karakalpak Virtual Keyboard
  function runKarakalpakPuzzles(stage) {
    const puzzles = DATA.miniGames.puzzles.slice().sort(() => Math.random() - 0.5);
    let idx = 0;
    let typed = '';

    const kaaRow = ['Á', 'Ǵ', 'Í', 'Ń', 'Ó', 'Ú'];
    const row1 = ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'];
    const row2 = ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'];
    const row3 = ['Z', 'X', 'C', 'V', 'B', 'N', 'M'];

    function draw() {
      if (idx >= puzzles.length) {
        playSfx('win');
        stage.innerHTML = `
          <div class="card" style="text-align:center; padding:26px;">
            <div style="font-size:3rem;">🔐</div>
            <h2>Barlıq jumbaq hám rebuslardı sheshtińiz!</h2>
            <button class="btn btn-primary" id="btn-restart-puz">🔄 Qayta oynaw</button>
          </div>`;
        document.getElementById('btn-restart-puz').onclick = () => runKarakalpakPuzzles(stage);
        return;
      }

      const cur = puzzles[idx];
      const target = cur.answer.toUpperCase();
      const slots = Array.from({ length: target.length }, (_, i) => typed[i] || '');

      stage.innerHTML = `
        <div class="card" style="text-align:center;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <span class="badge">${esc(cur.badge)}</span>
            <b>${idx + 1} / ${puzzles.length}</b>
          </div>
          <p style="font-size:1.06rem; font-weight:800; line-height:1.5; margin:10px 0;">${esc(cur.prompt)}</p>
          <div id="puz-hint" style="font-size:0.84rem; color:#D97706; font-weight:700; min-height:20px;"></div>

          <div class="answer-slots">
            ${slots.map(ch => `<div class="letter-slot">${esc(ch)}</div>`).join('')}
          </div>

          <div class="kbd-wrap">
            <div class="kbd-row">
              ${kaaRow.map(k => `<button class="kbd-key kaa-special" data-k="${k}">${k}</button>`).join('')}
            </div>
            <div class="kbd-row">
              ${row1.map(k => `<button class="kbd-key" data-k="${k}">${k}</button>`).join('')}
            </div>
            <div class="kbd-row">
              ${row2.map(k => `<button class="kbd-key" data-k="${k}">${k}</button>`).join('')}
            </div>
            <div class="kbd-row">
              <button class="kbd-key" id="kbd-hint" style="background:#DFF6E3; color:#145921;">💡 Kómek</button>
              ${row3.map(k => `<button class="kbd-key" data-k="${k}">${k}</button>`).join('')}
              <button class="kbd-key" id="kbd-back" style="background:#FFE5E5; color:#8E1616;">⌫</button>
            </div>
          </div>
        </div>`;

      stage.querySelectorAll('[data-k]').forEach(btn => {
        btn.onclick = () => {
          if (typed.length >= target.length) return;
          playSfx('tap');
          typed += btn.dataset.k;
          if (typed.length === target.length) {
            if (typed === target) {
              playSfx('win');
              state.coins += 10;
              saveState();
              showToast(`🎉 Durıs: ${target}! (+10 🪙)`);
              setTimeout(() => { idx++; typed = ''; draw(); }, 750);
              return;
            } else {
              playSfx('err');
              showToast('❌ Qáte hárip bar, qayta tekseriń!');
            }
          }
          draw();
        };
      });

      document.getElementById('kbd-back').onclick = () => {
        playSfx('tap');
        typed = typed.slice(0, -1);
        draw();
      };
      document.getElementById('kbd-hint').onclick = () => {
        playSfx('tap');
        const hEl = document.getElementById('puz-hint');
        if (hEl) hEl.textContent = `💡 Kómek: ${cur.hint} (1-háribi: ${target[0]})`;
      };
    }
    draw();
  }

  // Mini-game 4: Proverbs & Poem lines
  function runProverbsGame(stage) {
    const items = DATA.miniGames.proverbs.slice().sort(() => Math.random() - 0.5);
    let idx = 0, score = 0;

    function draw() {
      if (idx >= items.length) {
        state.coins += score * 3;
        saveState();
        playSfx('win');
        stage.innerHTML = `
          <div class="card" style="text-align:center; padding:26px;">
            <div style="font-size:3rem;">📜</div>
            <h2>Naqıllar sınaǵı: ${score} / ${items.length}</h2>
            <p style="font-weight:700; color:var(--green);">+${score * 3} 🪙 tanga qosıldı!</p>
            <button class="btn btn-primary" id="btn-rep-prov">🔄 Qayta oynaw</button>
          </div>`;
        document.getElementById('btn-rep-prov').onclick = () => runProverbsGame(stage);
        return;
      }
      const cur = items[idx];
      const opts = cur.options.slice().sort(() => Math.random() - 0.5);
      stage.innerHTML = `
        <div class="card">
          <div style="display:flex; justify-content:space-between; margin-bottom:8px;">
            <span class="badge">${cur.lesson}-sabaq naqılı</span>
            <b>${idx + 1} / ${items.length}</b>
          </div>
          <h3 style="margin:10px 0 18px; font-size:1.18rem;">«${esc(cur.start)}»</h3>
          ${opts.map((o, i) => `<button class="option-btn" data-i="${i}">${esc(o)}</button>`).join('')}
        </div>`;

      let locked = false;
      stage.querySelectorAll('.option-btn').forEach(b => {
        b.onclick = () => {
          if (locked) return;
          locked = true;
          const val = opts[Number(b.dataset.i)];
          if (val === cur.answer) { b.classList.add('correct'); score++; playSfx('ok'); }
          else {
            b.classList.add('wrong'); playSfx('err');
            stage.querySelectorAll('.option-btn').forEach(x => {
              if (opts[Number(x.dataset.i)] === cur.answer) x.classList.add('correct');
            });
          }
          setTimeout(() => { idx++; draw(); }, 850);
        };
      });
    }
    draw();
  }

  // Mini-game 5: Category Sorting (Sózlerdi saratla)
  function runSortingGame(stage) {
    const levels = DATA.miniGames.sortingLevels;
    let lvlIdx = 0;

    function startLevel() {
      const lvl = levels[lvlIdx];
      const queue = lvl.items.slice().sort(() => Math.random() - 0.5);
      let qIdx = 0, correct = 0;

      function draw() {
        if (qIdx >= queue.length) {
          state.coins += 12;
          saveState();
          playSfx('win');
          stage.innerHTML = `
            <div class="card" style="text-align:center; padding:24px;">
              <div style="font-size:2.8rem;">🧺</div>
              <h2>${esc(lvl.title)} — Tamamlandı!</h2>
              <p style="font-weight:700;">Nátiyje: ${correct} / ${queue.length} (+12 🪙)</p>
              <button class="btn btn-primary" id="btn-next-sort">${lvlIdx + 1 < levels.length ? 'Keyingi basqısh ➡️' : 'Basınan oynaw 🔄'}</button>
            </div>`;
          document.getElementById('btn-next-sort').onclick = () => {
            lvlIdx = (lvlIdx + 1) % levels.length;
            startLevel();
          };
          return;
        }

        const item = queue[qIdx];
        stage.innerHTML = `
          <div class="card" style="text-align:center;">
            <div style="display:flex; justify-content:space-between; margin-bottom:10px;">
              <span class="badge">${esc(lvl.title)}</span>
              <b>${qIdx + 1} / ${queue.length}</b>
            </div>
            <div style="margin:20px auto; padding:20px; border-radius:18px; background:#FFF8E1; border:2.5px dashed #FFB300; max-width:340px;">
              <div style="font-size:0.8rem; color:var(--muted); margin-bottom:4px;">Qaysı sebetke tiyisli?</div>
              <div style="font-size:1.35rem; font-weight:900;">${esc(item.text)}</div>
            </div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-top:16px;">
              <button class="btn btn-primary" style="padding:16px 10px; font-size:1rem;" id="sort-left">${esc(lvl.leftLabel)}</button>
              <button class="btn btn-green" style="padding:16px 10px; font-size:1rem;" id="sort-right">${esc(lvl.rightLabel)}</button>
            </div>
          </div>`;

        function pick(side) {
          if (side === item.side) {
            correct++;
            playSfx('ok');
            showToast('✅ Durıs!');
          } else {
            playSfx('err');
            showToast('❌ Basqa sebetke tiyisli edi');
          }
          qIdx++;
          draw();
        }
        document.getElementById('sort-left').onclick = () => pick('left');
        document.getElementById('sort-right').onclick = () => pick('right');
      }
      draw();
    }
    startLevel();
  }

  // Mini-game 6: Story Sequence
  function runSequenceGame(stage) {
    const seqs = DATA.miniGames.sequences;
    let sIdx = 0;

    function startSeq() {
      const cur = seqs[sIdx];
      const shuffled = cur.steps.map((t, realIdx) => ({ text: t, realIdx })).sort(() => Math.random() - 0.5);
      let expectedIdx = 0;

      function draw() {
        if (expectedIdx >= cur.steps.length) {
          state.coins += 15;
          saveState();
          playSfx('win');
          stage.innerHTML = `
            <div class="card" style="text-align:center; padding:24px;">
              <div style="font-size:2.8rem;">🔢</div>
              <h2>Bárekella! Waqıyalar izbe-izligi durıs dúzildi!</h2>
              <p style="font-weight:700; color:var(--green);">+15 🪙 tanga qosıldı!</p>
              <button class="btn btn-primary" id="btn-next-seq">${sIdx + 1 < seqs.length ? 'Keyingi shıǵarma ➡️' : 'Qayta oynaw 🔄'}</button>
            </div>`;
          document.getElementById('btn-next-seq').onclick = () => {
            sIdx = (sIdx + 1) % seqs.length;
            startSeq();
          };
          return;
        }

        stage.innerHTML = `
          <div class="card">
            <span class="badge">${esc(cur.title)}</span>
            <h3 style="margin:8px 0 12px;">Waqıyalardı 1-den 4-ke shekem durıs tártipte basıń (${expectedIdx + 1}-qádemdi tańlań):</h3>
            ${shuffled.map((item, i) => {
              const done = item.realIdx < expectedIdx;
              return `
                <button class="option-btn ${done ? 'correct' : ''}" data-ri="${item.realIdx}" ${done ? 'disabled' : ''}>
                  ${done ? `<b>${item.realIdx + 1}.</b> ` : '🔹 '}${esc(item.text)}
                </button>`;
            }).join('')}
          </div>`;

        stage.querySelectorAll('.option-btn').forEach(btn => {
          btn.onclick = () => {
            const ri = Number(btn.dataset.ri);
            if (ri === expectedIdx) {
              playSfx('ok');
              expectedIdx++;
              draw();
            } else {
              playSfx('err');
              btn.classList.add('wrong');
              setTimeout(() => btn.classList.remove('wrong'), 500);
            }
          };
        });
      }
      draw();
    }
    startSeq();
  }

  // =========================================================================
  // TAB 4: KLASS OYINI ("Arqan tartıs" & "Tulparlar báygesi")
  // =========================================================================
  let classMode = 'tug'; // 'tug' | 'race'
  let classChapter = 'all';

  function renderClassroomGames(root) {
    root.innerHTML = `
      <div class="card" style="padding:12px 14px;">
        <div style="display:flex; flex-wrap:wrap; gap:8px; justify-content:space-between; align-items:center;">
          <div style="display:flex; gap:6px;">
            <button class="btn ${classMode === 'tug' ? 'btn-primary' : 'btn-outline'} btn-sm" id="cm-tug">🪢 Arqan tartıs</button>
            <button class="btn ${classMode === 'race' ? 'btn-amber' : 'btn-outline'} btn-sm" id="cm-race">🏇 Tulparlar báygesi</button>
          </div>
          <select id="cm-chapter" style="padding:7px 11px; border-radius:10px; border:2px solid var(--border); font-weight:800; font-size:0.82rem;">
            <option value="all" ${classChapter === 'all' ? 'selected' : ''}>Barlıq 24 sabaq</option>
            ${DATA.chapters.map(c => `<option value="${c.id}" ${classChapter === c.id ? 'selected' : ''}>${esc(c.num)}: ${esc(c.title)}</option>`).join('')}
          </select>
        </div>
      </div>
      <div id="classroom-stage"></div>
    `;

    document.getElementById('cm-tug').onclick = () => { classMode = 'tug'; playSfx('tap'); renderClassroomGames(root); };
    document.getElementById('cm-race').onclick = () => { classMode = 'race'; playSfx('tap'); renderClassroomGames(root); };
    document.getElementById('cm-chapter').onchange = (e) => { classChapter = e.target.value; renderClassroomGames(root); };

    mountSplitTeamGame(document.getElementById('classroom-stage'), classMode, classChapter);
  }

  function mountSplitTeamGame(stage, mode, chFilter) {
    const pool = [];
    DATA.lessons.forEach(l => {
      if (chFilter !== 'all' && l.chapter !== chFilter) return;
      (l.quiz || []).forEach(q => {
        pool.push({ q: q.q, options: q.options.slice(), ansText: q.options[q.ans] });
      });
    });

    function nextQ() {
      const base = pool[Math.floor(Math.random() * pool.length)];
      return { q: base.q, options: base.options.slice().sort(() => Math.random() - 0.5), ansText: base.ansText };
    }

    let ropePos = 0; // -5 (Tulparlar wins) .. +5 (Suńqarlar wins)
    let blueStep = 0, redStep = 0; // 0..6 for Horse Race
    let qBlue = nextQ(), qRed = nextQ();
    let freezeBlue = false, freezeRed = false;
    let winner = null;

    function checkWin() {
      if (mode === 'tug') {
        if (ropePos <= -5) winner = '🐎 Tulparlar komandası';
        else if (ropePos >= 5) winner = '🦅 Suńqarlar komandası';
      } else {
        if (blueStep >= 6) winner = '🐎 Tulparlar komandası';
        else if (redStep >= 6) winner = '🦅 Suńqarlar komandası';
      }
      if (winner) playSfx('win');
    }

    function draw() {
      if (winner) {
        stage.innerHTML = `
          <div class="card" style="text-align:center; padding:30px 18px;">
            <div style="font-size:3.4rem;">🏆🎉</div>
            <h2 style="margin:8px 0;">Jeńimpaz: ${esc(winner)}!</h2>
            <p style="color:var(--muted); font-weight:700;">Bárekella, oqıwshılar! Bilim jarısında ájayıp nátiyje!</p>
            <button class="btn btn-primary" id="btn-rematch">🔄 Jańa jarıs baslaw</button>
          </div>`;
        document.getElementById('btn-rematch').onclick = () => mountSplitTeamGame(stage, mode, chFilter);
        return;
      }

      let visualHtml = '';
      if (mode === 'tug') {
        const pct = 50 + (ropePos * 8.5);
        visualHtml = `
          <div class="arena-track">
            <div style="display:flex; justify-content:space-between; font-weight:900; font-size:0.9rem;">
              <span style="color:#1E88E5;">🐎 Tulparlar (${Math.max(0, -ropePos)}/5)</span>
              <span>🪢 Arqan orayı</span>
              <span style="color:#E65100;">Suńqarlar (${Math.max(0, ropePos)}/5) 🦅</span>
            </div>
            <div class="rope-line">
              <div class="rope-knot" style="left:${pct}%;">🎀</div>
            </div>
          </div>`;
      } else {
        const bLeft = 2 + (blueStep / 6) * 80;
        const rLeft = 2 + (redStep / 6) * 80;
        visualHtml = `
          <div class="arena-track">
            <div style="font-weight:900; font-size:0.85rem; margin-bottom:8px; text-align:center;">🏇 Qara úy marrasına shekem 6 durıs juwap!</div>
            <div class="race-row-label" style="color:#1E88E5;">
              <span>🐎 Tulparlar</span>
              <span>${blueStep} / 6</span>
            </div>
            <div class="race-lane">
              <span class="horse-runner" style="left:${bLeft}%;">🐎</span>
              <span class="finish-yurt">⛺</span>
            </div>
            <div class="race-row-label" style="color:#E65100;">
              <span>🦅 Suńqarlar</span>
              <span>${redStep} / 6</span>
            </div>
            <div class="race-lane">
              <span class="horse-runner" style="left:${rLeft}%;">🏇</span>
              <span class="finish-yurt">⛺</span>
            </div>
          </div>`;
      }

      stage.innerHTML = `
        ${visualHtml}
        <div class="split-teams">
          <div class="team-panel blue ${freezeBlue ? 'frozen' : ''}">
            <div style="font-weight:900; color:#1E88E5; margin-bottom:8px;">🐎 TULPARLAR ${freezeBlue ? '❄️ (1.5s)' : ''}</div>
            <div style="font-weight:800; font-size:0.96rem; margin-bottom:10px; min-height:44px;">${esc(qBlue.q)}</div>
            ${qBlue.options.map((o, i) => `<button class="option-btn" data-team="blue" data-i="${i}" style="padding:10px 12px; font-size:0.88rem;">${esc(o)}</button>`).join('')}
          </div>

          <div class="team-panel red ${freezeRed ? 'frozen' : ''}">
            <div style="font-weight:900; color:#E65100; margin-bottom:8px;">🦅 SUŃQARLAR ${freezeRed ? '❄️ (1.5s)' : ''}</div>
            <div style="font-weight:800; font-size:0.96rem; margin-bottom:10px; min-height:44px;">${esc(qRed.q)}</div>
            ${qRed.options.map((o, i) => `<button class="option-btn" data-team="red" data-i="${i}" style="padding:10px 12px; font-size:0.88rem;">${esc(o)}</button>`).join('')}
          </div>
        </div>
      `;

      stage.querySelectorAll('[data-team="blue"]').forEach(btn => {
        btn.onclick = () => {
          if (freezeBlue || winner) return;
          const val = qBlue.options[Number(btn.dataset.i)];
          if (val === qBlue.ansText) {
            playSfx('ok');
            if (mode === 'tug') ropePos--; else blueStep++;
            qBlue = nextQ();
            checkWin();
            draw();
          } else {
            playSfx('err');
            freezeBlue = true;
            draw();
            setTimeout(() => { freezeBlue = false; qBlue = nextQ(); draw(); }, 1500);
          }
        };
      });

      stage.querySelectorAll('[data-team="red"]').forEach(btn => {
        btn.onclick = () => {
          if (freezeRed || winner) return;
          const val = qRed.options[Number(btn.dataset.i)];
          if (val === qRed.ansText) {
            playSfx('ok');
            if (mode === 'tug') ropePos++; else redStep++;
            qRed = nextQ();
            checkWin();
            draw();
          } else {
            playSfx('err');
            freezeRed = true;
            draw();
            setTimeout(() => { freezeRed = false; qRed = nextQ(); draw(); }, 1500);
          }
        };
      });
    }
    draw();
  }

  // =========================================================================
  // TAB 5: PROFIL, MILLIY DÚKÁN & SERTIFIKAT
  // =========================================================================
  function renderProfileAndShop(root) {
    const kaaChars = ['Á', 'Ǵ', 'Í', 'Ń', 'Ó', 'Ú', 'á', 'ǵ', 'ı', 'ń', 'ó', 'ú'];
    const totalStars = getTotalStars();
    const readCount = state.readLessons.length;

    root.innerHTML = `
      <div class="card">
        <h3 style="margin:0 0 10px;">👤 Oqıwshı profili</h3>
        <div style="display:flex; gap:10px; margin-bottom:12px;">
          <button class="btn ${state.avatar === 'dawran' ? 'btn-primary' : 'btn-outline'} btn-sm" id="av-dawran">👦 Dáwran</button>
          <button class="btn ${state.avatar === 'aysuliw' ? 'btn-primary' : 'btn-outline'} btn-sm" id="av-aysuliw">👧 Aysulıw</button>
        </div>
        <label style="font-size:0.82rem; font-weight:800; color:var(--muted);">Atı-familiyańız:</label>
        <div style="display:flex; gap:8px; margin-top:4px;">
          <input type="text" id="prof-name-input" class="search-input" value="${esc(state.name)}" maxlength="28">
          <button class="btn btn-green btn-sm" id="btn-save-name">Saqlaw</button>
        </div>
        <div style="display:flex; gap:4px; flex-wrap:wrap; margin-top:8px;">
          ${kaaChars.map(c => `<button class="kbd-key kaa-special" style="min-width:30px; height:32px; font-size:0.85rem;" data-ins="${c}">${c}</button>`).join('')}
        </div>
      </div>

      <div class="card">
        <h3 style="margin:0 0 4px;">🛍️ Milliy Sıylıqlar Dúkánı (Tangalar: 🪙 ${state.coins})</h3>
        <p style="margin:0 0 12px; font-size:0.83rem; color:var(--muted);">Sabaqlardı oqıp hám oyınlar oynap jıynaǵan tangalarıńızǵa milliy nıshanlar satıp alıń:</p>
        <div class="games-grid">
          ${DATA.shop.map(item => {
            const owned = state.ownedItems.includes(item.id);
            const eq = state.equipped === item.id;
            return `
              <div class="glossary-card" style="display:flex; flex-direction:column; justify-content:space-between; gap:8px;">
                <div style="display:flex; align-items:center; gap:10px;">
                  <span style="font-size:2rem;">${item.icon}</span>
                  <div>
                    <div style="font-weight:900;">${esc(item.name)}</div>
                    <div style="font-size:0.78rem; color:var(--muted);">${esc(item.desc)}</div>
                  </div>
                </div>
                <button class="btn ${eq ? 'btn-green' : owned ? 'btn-outline' : 'btn-amber'} btn-sm btn-block" data-shop="${item.id}">
                  ${eq ? '✅ Taǵılǵan' : owned ? 'Taǵıw' : `🪙 ${item.price} — Satıp alıw`}
                </button>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <div class="cert-box">
        <div style="font-size:2.2rem;">📜🏅</div>
        <div style="font-size:0.78rem; font-weight:900; color:#B27800; letter-spacing:1px;">2-KLASS OQIW SAWATLILIǴI</div>
        <h2 style="margin:6px 0;">BILGIR OQIWSHI SERTIFIKATI</h2>
        <p style="margin:6px 0; font-size:1.1rem;">Bul sertifikat <b>${esc(state.name)}</b> ${getAvatarEmoji()} ǵa</p>
        <p style="margin:4px 0 12px; font-size:0.9rem; color:#5C4500;">
          <b>${readCount} / 24</b> sabaqtı oqıp shıqqanı hám oyınlarda <b>${totalStars} / 72 ⭐</b> juldız toplaǵanı ushın tapsırıladı!
        </p>
        <div style="font-size:0.78rem; color:#7A5E00;">«Bilgir Bala» — Qaraqalpaq tilindegi bilimlendiriw platforması</div>
      </div>
    `;

    document.getElementById('av-dawran').onclick = () => { state.avatar = 'dawran'; saveState(); playSfx('tap'); renderProfileAndShop(root); };
    document.getElementById('av-aysuliw').onclick = () => { state.avatar = 'aysuliw'; saveState(); playSfx('tap'); renderProfileAndShop(root); };

    const inp = document.getElementById('prof-name-input');
    root.querySelectorAll('[data-ins]').forEach(b => {
      b.onclick = () => {
        inp.value += b.dataset.ins;
        inp.focus();
      };
    });
    document.getElementById('btn-save-name').onclick = () => {
      const v = inp.value.trim();
      if (v) {
        state.name = v;
        saveState();
        playSfx('ok');
        showToast('✅ Atıńız saqlandı!');
        renderProfileAndShop(root);
      }
    };

    root.querySelectorAll('[data-shop]').forEach(btn => {
      btn.onclick = () => {
        const item = DATA.shop.find(s => s.id === btn.dataset.shop);
        if (!item) return;
        if (state.ownedItems.includes(item.id)) {
          state.equipped = state.equipped === item.id ? '' : item.id;
          saveState();
          playSfx('ok');
          renderProfileAndShop(root);
        } else if (state.coins >= item.price) {
          state.coins -= item.price;
          state.ownedItems.push(item.id);
          state.equipped = item.id;
          saveState();
          playSfx('win');
          showToast(`🎉 ${item.name} satıp alındı!`);
          renderProfileAndShop(root);
        } else {
          playSfx('err');
          showToast(`🪙 Tanga jetkiliksiz! Jáne ${item.price - state.coins} tanga jıynań.`);
        }
      };
    });
  }

  // =========================================================================
  // INITIALIZE APP & PWA INSTALL HOOKS
  // =========================================================================
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (activeTab === 'lessons' && !subView) renderMain();
  });

  document.addEventListener('DOMContentLoaded', () => {
    renderTopBar();

    document.getElementById('top-user-pill').onclick = () => navigateTab('profile');
    document.getElementById('top-sound').onclick = () => {
      state.sound = !state.sound;
      saveState();
      if (!state.sound) stopKaraoke();
    };

    document.querySelectorAll('.nav-item').forEach(btn => {
      btn.onclick = () => navigateTab(btn.dataset.tab);
    });

    history.replaceState({ tab: 'lessons', subView: null }, '');
    renderMain();

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  });
})();
