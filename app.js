(function () {
  'use strict';

  let root = document.getElementById('cecp-pm') || document.getElementById('app');
  let activeNavCleanup = null;
  let activeNavDock = null;
  const el = (tag, className, content) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content != null) node.textContent = String(content);
    return node;
  };
  const append = (parent, ...children) => {
    children.filter(Boolean).forEach(child => parent.appendChild(child));
    return parent;
  };
  const safeUrl = value => window.PMFeatures.safeUrl(value);
  const emptyState = message => el('p', 'empty-state', message);
  const link = (label, href) => {
    const a = el('a', 'resource-link', label + ' ↗');
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
  };
  const section = (id, title) => {
    const box = el('section', 'content-section');
    box.id = id;
    box.appendChild(el('h2', '', title));
    return box;
  };

  function getHostHeaderBottom(dock) {
    let maxBottom = 0;
    const candidates = document.querySelectorAll('#header-menu, header[role="banner"], .site-header, .navbar-fixed-top');
    for (let i = 0; i < candidates.length; i++) {
      const elH = candidates[i];
      if (!elH || (root && root.contains(elH)) || (dock && dock.contains(elH))) continue;
      const cs = window.getComputedStyle ? window.getComputedStyle(elH) : null;
      if (!cs) continue;
      if ((cs.position === 'fixed' || cs.position === 'sticky') &&
          cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity || '1') > 0.05) {
        const r = elH.getBoundingClientRect();
        if (r.height >= 24 && r.height <= 120 && r.top <= 4 && r.bottom > 16 && r.width > 120) {
          maxBottom = Math.max(maxBottom, Math.round(r.bottom));
        }
      }
    }
    return maxBottom;
  }

  function reduceMotion() {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function scrollToSection(id) {
    if (!id) return;
    const target = document.getElementById(id);
    if (!target) return;
    if (document.documentElement.classList.contains('pm-embed')) {
      const targetTop = target.getBoundingClientRect().top;
      window.parent.postMessage({ type: 'cecp-pm-scroll', top: targetTop }, '*');
    } else {
      const behavior = reduceMotion() ? 'auto' : 'smooth';
      const hostBottom = getHostHeaderBottom(activeNavDock);
      const dockHeight = activeNavDock ? (activeNavDock.offsetHeight || 44) : 0;
      const clearance = (hostBottom > 0 ? hostBottom + 8 : 10) + (dockHeight ? dockHeight + 14 : 14);
      const scroller = document.scrollingElement || document.documentElement;
      const docScrollable = scroller && scroller.scrollHeight > window.innerHeight + 4;
      if (docScrollable) {
        const targetY = Math.max(0, window.scrollY + target.getBoundingClientRect().top - clearance);
        window.scrollTo({ top: targetY, behavior });
      } else {
        target.scrollIntoView({ behavior, block: 'start' });
      }
    }
    if (history.pushState) history.pushState(null, '', '#' + id);
  }

  function attachSlidingIndicator(trackEl, itemSelector, indicatorClass) {
    const indicator = el('span', indicatorClass);
    indicator.setAttribute('aria-hidden', 'true');
    trackEl.insertBefore(indicator, trackEl.firstChild);

    function sync(targetEl, immediate) {
      const elItem = targetEl || trackEl.querySelector(itemSelector + '.active') || trackEl.querySelector(itemSelector);
      if (!elItem) {
        indicator.classList.remove('ready');
        return;
      }
      const w = elItem.offsetWidth;
      if (!w) return;
      const x = elItem.offsetLeft;
      if (immediate) {
        indicator.style.transition = 'none';
        indicator.style.width = w.toFixed(1) + 'px';
        indicator.style.transform = 'translate3d(' + x.toFixed(1) + 'px,0,0)';
        indicator.classList.add('ready');
        void indicator.offsetWidth;
        indicator.style.transition = '';
      } else {
        indicator.style.width = w.toFixed(1) + 'px';
        indicator.style.transform = 'translate3d(' + x.toFixed(1) + 'px,0,0)';
        indicator.classList.add('ready');
      }
    }

    function syncCurrent(immediate) {
      const active = trackEl.querySelector(itemSelector + '.active') || trackEl.querySelector(itemSelector);
      sync(active, immediate);
    }

    const onResize = () => {
      if (!trackEl.isConnected) {
        destroy();
        return;
      }
      syncCurrent(true);
    };
    window.addEventListener('resize', onResize, { passive: true });

    let ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        if (!trackEl.isConnected) {
          destroy();
          return;
        }
        syncCurrent(!indicator.classList.contains('ready'));
      });
      ro.observe(trackEl);
    }

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (trackEl.isConnected) syncCurrent(true);
      }).catch(() => {});
    }

    if (window.requestAnimationFrame) {
      requestAnimationFrame(() => {
        if (trackEl.isConnected) syncCurrent(!indicator.classList.contains('ready'));
      });
    }

    function destroy() {
      window.removeEventListener('resize', onResize);
      if (ro) {
        ro.disconnect();
        ro = null;
      }
    }

    return { sync, destroy, element: indicator };
  }

  const isSermonSection = key => /^sermon(?:-\d+|\d+)?$/.test(key || '');

  function sermonDataFor(data, item, ordinal) {
    if (item && item.sermon && typeof item.sermon === 'object') return item.sermon;
    const match = String(item?.section || '').match(/^sermon(?:-?(\d+))$/);
    const index = match ? Math.max(0, Number(match[1]) - 1) : ordinal;
    if (Array.isArray(data.sermons)) {
      if (data.sermons[index] && typeof data.sermons[index] === 'object') return data.sermons[index];
      if (data.sermons[ordinal] && typeof data.sermons[ordinal] === 'object') return data.sermons[ordinal];
    }
    if (index === 0 && data.sermon && typeof data.sermon === 'object') return data.sermon;
    const keyed = data['sermon' + (index + 1)] || data['sermon-' + (index + 1)];
    if (keyed && typeof keyed === 'object') return keyed;
    return {};
  }

  const NAV_ITEMS = {
    flow: { label: '聚会流程' },
    worship: { label: '诗歌敬拜' },
    reading: { label: '读经献诗' },
    sermon: { label: '证道' },
    roster: { label: '服事安排' },
    announcements: { label: '通知' },
    replay: { label: '直播回放' }
  };

  function navMeta(sec) {
    if (NAV_ITEMS[sec.id]) return { label: NAV_ITEMS[sec.id].label, themeKey: sec.id };
    if (isSermonSection(sec.id)) {
      return {
        label: sec.querySelector('h2')?.textContent?.trim() || '证道',
        themeKey: 'sermon'
      };
    }
    return null;
  }

  function buildStickyNav(page) {
    const sections = Array.from(page.querySelectorAll('section.content-section'))
      .map(sec => ({ sec, meta: navMeta(sec) }))
      .filter(entry => Boolean(entry.meta));
    if (sections.length < 2) return null;

    const slot = el('div', 'pm-nav-slot');
    const dock = el('div', 'pm-nav-dock');
    const scrollEl = el('div', 'pm-nav-scroll');
    const navEl = el('nav', 'pm-nav');
    navEl.setAttribute('aria-label', '聚会板块导航');
    scrollEl.appendChild(navEl);
    dock.appendChild(scrollEl);

    const buttons = [];
    sections.forEach(({ sec, meta }, idx) => {
      const key = sec.id;
      const btn = el('button', 'pm-nav-link' + (idx === 0 ? ' active' : ''), meta.label);
      btn.type = 'button';
      btn.dataset.section = key;
      btn.dataset.sectionType = meta.themeKey;
      btn.dataset.target = '#' + key;
      if (idx === 0) btn.setAttribute('aria-current', 'location');
      navEl.appendChild(btn);
      buttons.push(btn);
    });

    const colorSchemeMql = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    function resolveDockTheme() {
      const rootTheme = root?.dataset?.theme;
      if (rootTheme === 'dark' || rootTheme === 'light') return rootTheme;
      const htmlEl = document.documentElement;
      const htmlResolved = htmlEl?.dataset?.resolvedTheme || htmlEl?.dataset?.theme;
      if (htmlResolved === 'dark' || htmlResolved === 'light') return htmlResolved;
      if (htmlEl?.classList?.contains('dark')) return 'dark';
      if (htmlEl?.classList?.contains('light')) return 'light';
      return colorSchemeMql?.matches ? 'dark' : 'light';
    }
    function syncDockTheme() {
      dock.dataset.theme = resolveDockTheme();
    }
    syncDockTheme();

    let themeMo = null;
    if (typeof MutationObserver !== 'undefined') {
      themeMo = new MutationObserver(syncDockTheme);
      if (root) themeMo.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
      if (document.documentElement) {
        themeMo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-resolved-theme', 'class'] });
      }
    }
    if (colorSchemeMql?.addEventListener) {
      colorSchemeMql.addEventListener('change', syncDockTheme);
    }

    function syncActiveAccent(btn) {
      const key = btn ? (btn.dataset.sectionType || btn.dataset.section) : 'flow';
      const val = 'var(--pm-sec-' + key + ', var(--pm-nav-accent))';
      dock.style.setProperty('--nav-active-accent', val);
      navEl.style.setProperty('--nav-active-accent', val);
    }
    syncActiveAccent(buttons[0]);

    const navIndicator = attachSlidingIndicator(navEl, '.pm-nav-link', 'pm-nav-indicator');
    slot.appendChild(dock);
    activeNavDock = dock;

    function updateOverflowMask() {
      const hasOverflow = scrollEl.scrollWidth > scrollEl.clientWidth + 4;
      const atEnd = scrollEl.scrollLeft + scrollEl.clientWidth >= scrollEl.scrollWidth - 4;
      scrollEl.classList.toggle('is-overflowing', hasOverflow && !atEnd);
    }

    function centerNavBtn(btn) {
      if (!btn || scrollEl.scrollWidth <= scrollEl.clientWidth + 2) return;
      const targetLeft = Math.max(0, btn.offsetLeft - (scrollEl.clientWidth - btn.offsetWidth) / 2);
      scrollEl.scrollTo({ left: targetLeft, behavior: reduceMotion() ? 'auto' : 'smooth' });
    }

    function activateBtn(btn) {
      if (!btn || btn.classList.contains('active')) return;
      buttons.forEach(b => {
        b.classList.remove('active');
        b.removeAttribute('aria-current');
      });
      btn.classList.add('active');
      btn.setAttribute('aria-current', 'location');
      syncActiveAccent(btn);
      navIndicator.sync(btn);
      centerNavBtn(btn);
    }

    let stuck = false;
    let lastTop = '';
    let lastLeft = '';
    let lastWidth = '';
    let lastWNum = 0;
    let slotRo = null;
    let spyRaf = 0;
    let spyLockUntil = 0;
    let cleaned = false;

    function cleanupNav() {
      if (cleaned) return;
      cleaned = true;
      if (spyRaf) {
        cancelAnimationFrame(spyRaf);
        spyRaf = 0;
      }
      window.removeEventListener('scroll', scheduleSync);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('orientationchange', onViewportChange);
      document.removeEventListener('scroll', onDocumentScroll, true);
      if (window.visualViewport) window.visualViewport.removeEventListener('resize', onViewportChange);
      if (colorSchemeMql?.removeEventListener) colorSchemeMql.removeEventListener('change', syncDockTheme);
      if (themeMo) { themeMo.disconnect(); themeMo = null; }
      if (slotRo) { slotRo.disconnect(); slotRo = null; }
      navIndicator.destroy();
      if (activeNavDock === dock) activeNavDock = null;
      if (dock.parentNode === document.body) dock.remove();
    }

    function syncDockPosition() {
      if (!slot.isConnected) {
        cleanupNav();
        return;
      }
      if (document.documentElement.classList.contains('pm-embed')) return;
      const slotRect = slot.getBoundingClientRect();
      const rootRect = (root && root.isConnected) ? root.getBoundingClientRect() : null;
      const hostBottom = getHostHeaderBottom(dock);
      const stickyTop = hostBottom > 0 ? (hostBottom + 8) : 10;
      const shouldStick = slotRect.top <= stickyTop && (!rootRect || rootRect.bottom > stickyTop + 64);

      if (shouldStick) {
        const wasStuck = stuck;
        if (!stuck) {
          const h = Math.ceil(dock.getBoundingClientRect().height || dock.offsetHeight || 44);
          slot.style.minHeight = h + 'px';
          if (dock.parentNode !== document.body && document.body) {
            document.body.appendChild(dock);
          }
          dock.classList.add('is-stuck');
          dock.style.right = 'auto';
          dock.style.bottom = 'auto';
          stuck = true;
        }
        const vw = document.documentElement.clientWidth || window.innerWidth || 0;
        const pad = vw <= 480 ? 10 : 12;
        const baseW = slotRect.width > 0 ? slotRect.width : (vw - pad * 2);
        const w = Math.min(Math.max(baseW, 240), Math.max(240, vw - pad * 2));
        const left = Math.max(pad, Math.min(slotRect.left, vw - pad - w));
        const topVal = hostBottom > 0 ? (stickyTop + 'px') : 'max(10px, calc(10px + env(safe-area-inset-top, 0px)))';
        const leftVal = left.toFixed(1) + 'px';
        const widthVal = w.toFixed(1) + 'px';
        if (lastTop !== topVal) { dock.style.top = topVal; lastTop = topVal; }
        if (lastLeft !== leftVal) { dock.style.left = leftVal; lastLeft = leftVal; }
        if (lastWidth !== widthVal) { dock.style.width = widthVal; lastWidth = widthVal; }
        if (!wasStuck || Math.abs(w - lastWNum) > 1) {
          lastWNum = w;
          navIndicator.sync(null, true);
          updateOverflowMask();
        }
      } else if (stuck) {
        dock.classList.remove('is-stuck');
        dock.style.top = '';
        dock.style.left = '';
        dock.style.width = '';
        dock.style.right = '';
        dock.style.bottom = '';
        if (dock.parentNode !== slot) slot.appendChild(dock);
        slot.style.minHeight = '';
        stuck = false;
        lastTop = '';
        lastLeft = '';
        lastWidth = '';
        lastWNum = 0;
        navIndicator.sync(null, true);
        updateOverflowMask();
      }
    }

    buttons.forEach(btn => {
      btn.addEventListener('click', () => {
        activateBtn(btn);
        spyLockUntil = Date.now() + 750;
        scrollToSection(btn.dataset.section);
      });
    });

    function updateSpy() {
      spyRaf = 0;
      if (!slot.isConnected) {
        cleanupNav();
        return;
      }
      syncDockPosition();
      if (Date.now() < spyLockUntil) return;
      const scroller = document.scrollingElement || document.documentElement;
      const atBottom = (window.innerHeight + window.scrollY) >= (scroller.scrollHeight - 24);
      const hostBottom = getHostHeaderBottom(dock);
      const stickyTop = hostBottom > 0 ? (hostBottom + 8) : 10;
      const threshold = stickyTop + (dock.offsetHeight || 44) + 48;
      let current = buttons[0];
      if (atBottom) {
        for (let j = buttons.length - 1; j >= 0; j--) {
          if (document.getElementById(buttons[j].dataset.section)) {
            current = buttons[j];
            break;
          }
        }
      } else {
        for (let i = 0; i < buttons.length; i++) {
          const target = document.getElementById(buttons[i].dataset.section);
          if (!target) continue;
          if (target.getBoundingClientRect().top <= threshold) current = buttons[i];
        }
      }
      activateBtn(current);
    }

    function scheduleSync() {
      if (!spyRaf) spyRaf = requestAnimationFrame(updateSpy);
    }

    function onViewportChange() {
      updateOverflowMask();
      scheduleSync();
    }

    function onDocumentScroll(e) {
      if (e && (e.target === document || e.target === document.documentElement || e.target === document.body)) {
        scheduleSync();
      } else if (e && e.target && e.target.nodeType === 1 && !dock.contains(e.target) && e.target.contains(slot)) {
        scheduleSync();
      }
    }

    scrollEl.addEventListener('scroll', updateOverflowMask, { passive: true });
    window.addEventListener('scroll', scheduleSync, { passive: true });
    window.addEventListener('resize', onViewportChange, { passive: true });
    window.addEventListener('orientationchange', onViewportChange, { passive: true });
    document.addEventListener('scroll', onDocumentScroll, { passive: true, capture: true });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', onViewportChange, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      slotRo = new ResizeObserver(() => {
        if (!slot.isConnected) { cleanupNav(); return; }
        updateOverflowMask();
        scheduleSync();
      });
      slotRo.observe(slot);
      slotRo.observe(scrollEl);
    }
    if (window.requestAnimationFrame) {
      requestAnimationFrame(() => {
        if (!slot.isConnected) return;
        updateOverflowMask();
        syncDockPosition();
        navIndicator.sync(null, true);
      });
    }

    activeNavCleanup = cleanupNav;
    return slot;
  }

  function render(data) {
    if (activeNavCleanup) {
      activeNavCleanup();
      activeNavCleanup = null;
    }
    const date = data.date || '';
    const dateLabel = /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(date + 'T12:00:00Z'))
      : date;
    if (root?.id === 'app') document.title = `${dateLabel}｜主日下午聚会`;
    root.replaceChildren();

    const page = el('main', 'page');
    if (data.preview) page.appendChild(el('p', 'preview-banner', '功能预览 · 此页用于查看功能，不代表本周聚会歌单与回放'));
    const hero = el('header', 'hero');
    append(hero,
      el('p', 'eyebrow', data.venue || '主日相聚'),
      el('h1', '', data.title || '主日下午聚会'),
      el('p', 'hero-date', dateLabel),
      el('p', 'hero-meta', data.time || '')
    );
    const heroSermons = Array.isArray(data.sermons) ? data.sermons : [data.sermon, data.sermon2];
    const heroTopic = heroSermons
      .map(s => (s && typeof s === 'object' ? String(s.title || '').trim() : ''))
      .filter(Boolean)
      .join(' · ');
    if (heroTopic) hero.appendChild(el('p', 'hero-topic', heroTopic));
    page.appendChild(hero);

    if (Array.isArray(data.schedule) && data.schedule.length) {
      const box = section('flow', '聚会流程');
      const list = el('ul', 'schedule');
      list.style.padding = '0';
      list.style.paddingLeft = '0';
      list.style.marginLeft = '0';
      list.style.listStyle = 'none';
      data.schedule.forEach(item => {
        const row = el('li', 'schedule-row');
        if (/^[a-z][a-z0-9-]*$/.test(item.section || '')) {
          row.dataset.section = item.section;
          if (isSermonSection(item.section)) row.dataset.sectionType = 'sermon';
        }
        const time = [item.start, item.end].filter(Boolean).join('–');
        const title = el('span', 'schedule-title', item.title || '');
        const jump = /^[a-z][a-z0-9-]*$/.test(item.section || '') ? el('a', 'schedule-jump') : null;
        if (jump) {
          jump.href = '#' + item.section;
          jump.appendChild(title);
          jump.addEventListener('click', event => {
            event.preventDefault();
            scrollToSection(item.section);
          });
        }
        append(row, el('time', 'schedule-time', time), jump || title);
        if (Array.isArray(item.roles) && item.roles.length) {
          const people = el('p', 'schedule-people'); people.dataset.roles = item.roles.join(','); people.hidden = true;
          row.appendChild(people);
        }
        list.appendChild(row);
      });
      box.appendChild(list);
      page.appendChild(box);
      window.PMFeatures.mountSchedule(date, data.schedule, list, data.timeZone || 'Europe/Rome');
    }

    // 正文直接依照同一份 schedule 数组输出，时间表与内容不会出现不同顺序。
    const hasReadingSection = (data.schedule || []).some(item => item && item.section === 'reading');
    const appendReadingAndOffering = (box, onlyWhenFilled = false) => {
      const raw = data.reading;
      const refStr = typeof raw === 'string' ? raw.trim() : (raw && typeof raw.ref === 'string' ? raw.ref.trim() : '');
      const reading = (refStr ? window.PMBible.parseRef(refStr) : null) || (raw && typeof raw === 'object' ? raw : null);
      const note = raw && typeof raw === 'object' ? raw.note : undefined;
      const hasReading = Boolean(reading?.reference);
      const offeringSongs = window.PMFeatures.filledSongs(data.offeringSongs);
      const hasOffering = Boolean(offeringSongs.length || data.offering);

      if (!onlyWhenFilled || hasReading) {
        box.appendChild(el('h3', 'stage-subheading', '读经'));
        if (hasReading) {
          const card = el('div', 'reading-card');
          append(card, el('p', 'reading-ref', reading.reference));
          const readerName = raw && typeof raw === 'object' ? String(raw.reader || '').trim() : '';
          const reader = el('p', 'muted', readerName ? '读经 · ' + readerName : '');
          reader.hidden = !readerName;
          if (!readerName) reader.dataset.rosterReader = 'true';
          card.appendChild(reader);
          if (note) card.appendChild(el('p', 'muted', note));
          box.appendChild(card);
          window.PMBible.mount(box, reading, root.dataset.bibleApi);
        } else {
          box.appendChild(emptyState('本周读经经文尚未公布，同工正在准备中。'));
        }
      }

      if (!onlyWhenFilled || hasOffering) {
        box.appendChild(el('h3', 'stage-subheading stage-subheading-offering', '献诗'));
        if (offeringSongs.length) {
          const offeringHost = el('div', 'song-host'); box.appendChild(offeringHost);
          window.PMSongs.mount(offeringHost, offeringSongs, root.dataset);
        } else if (data.offering) {
          box.appendChild(el('p', 'stage-description', data.offering));
        } else {
          box.appendChild(emptyState('本周献诗尚未公布，同工正在准备中。'));
        }
      }
    };

    const sermonSectionCount = (data.schedule || []).filter(item => isSermonSection(item?.section)).length;
    let sermonOrdinal = 0;

    (data.schedule || []).forEach(item => {
      const key = item.section;
      if (!/^[a-z][a-z0-9-]*$/.test(key || '')) return;
      const box = section(key, item.title || '聚会环节');
      box.classList.add('stage-section');
      if (isSermonSection(key)) box.dataset.sectionType = 'sermon';
      box.insertBefore(el('p', 'stage-time', [item.start, item.end].filter(Boolean).join('–')), box.querySelector('h2'));
      if (Array.isArray(item.roles) && item.roles.length) {
        const people = el('p', 'stage-people'); people.dataset.roles = item.roles.join(','); people.hidden = true;
        box.appendChild(people);
      }
      if (key === 'prayer' && data.prayerText) box.appendChild(el('p', 'stage-description', data.prayerText));
      if (key === 'worship') {
        const songs = window.PMFeatures.filledSongs(data.songs);
        if (songs.length) {
          const songHost = el('div', 'song-host'); box.appendChild(songHost);
          window.PMSongs.mount(songHost, songs, root.dataset);
        } else {
          box.appendChild(emptyState('本周敬拜诗歌尚未公布，同工正在准备中。'));
        }
        if (!hasReadingSection) {
          appendReadingAndOffering(box, true);
        }
      }
      if (key === 'reading') {
        appendReadingAndOffering(box, false);
      }
      if (isSermonSection(key)) {
        const raw = sermonDataFor(data, item, sermonOrdinal++);
        // 支持 ref 缩写：sermon: { ref: "gldqs 3 1 23", title: "...", ... }
        const parsed = raw.ref ? window.PMBible.parseRef(raw.ref) : null;
        const sermon = parsed ? { ...parsed, ...raw, reference: raw.reference || parsed.reference } : { ...raw };
        sermon.outline = Array.isArray(sermon.outline) ? sermon.outline.filter(point => String(point || '').trim()) : [];
        const hasSermon = sermon.title || sermon.speaker || sermon.reference || sermon.outline.length;
        if (hasSermon) {
          const card = el('div', 'sermon-card');
          if (sermon.title) card.appendChild(el('h3', '', sermon.title));
          if (sermon.reference) card.appendChild(el('p', 'sermon-ref', sermon.reference));
          const speaker = el('p', 'muted', sermon.speaker ? '讲员 · ' + sermon.speaker : '');
          speaker.hidden = !sermon.speaker;
          if (!sermon.speaker) speaker.dataset.rosterSpeaker = 'true';
          card.appendChild(speaker);
          if (Array.isArray(sermon.outline) && sermon.outline.length) {
            const outline = el('div', 'outline');
            outline.textContent = sermon.outline.map(point => String(point || '').trim()).filter(Boolean).join('\n');
            card.appendChild(outline);
          }
          box.appendChild(card);
          window.PMBible.mount(box, sermon, root.dataset.bibleApi);
        } else {
          const emptyMsg = sermonSectionCount > 1 && item.title
            ? `${item.title}信息尚未公布，同工正在准备中。`
            : '本周证道信息尚未公布，同工正在准备中。';
          box.appendChild(emptyState(emptyMsg));
        }
      }
      page.appendChild(box);
    });

    if (root.dataset.api) {
      const box = section('roster', '本周服事安排');
      const body = el('div', 'roster-body');
      body.setAttribute('aria-live', 'polite');
      body.setAttribute('aria-atomic', 'true');
      box.appendChild(body);
      page.appendChild(box);
      loadRoster(body, date);
    }

    {
      const box = section('announcements', '通知');
      const announcements = window.PMFeatures.announcementCards(data.announcements);
      announcements.forEach(item => {
        box.appendChild(window.PMFeatures.announcementCard(item));
      });
      if (!announcements.length) box.appendChild(emptyState('本周暂无通知。'));
      page.appendChild(box);
    }

    const replay = safeUrl(data.replayUrl);
    const replayBox = section('replay', '直播回放');
    if (replay) {
      const embed = window.PMFeatures.videoEmbed(replay);
      if (embed) {
        const frame = el('iframe', 'replay-frame'); frame.src = embed; frame.title = '直播回放'; frame.loading = 'lazy'; frame.allowFullscreen = true;
        frame.allow = 'encrypted-media; picture-in-picture; fullscreen'; frame.referrerPolicy = 'strict-origin-when-cross-origin';
        replayBox.appendChild(frame);
      } else if (/\.(mp4|webm)(?:\?|$)/i.test(replay)) {
        const video = el('video', 'replay-frame'); video.controls = true; video.preload = 'none'; video.src = replay;
        video.setAttribute('aria-label', '直播回放'); replayBox.appendChild(video);
      }
      replayBox.appendChild(link('打开回放', replay));
    } else {
      replayBox.appendChild(el('p', 'replay-empty', '本周暂无直播回放。'));
    }
    page.appendChild(replayBox);

    if (data.invitation) {
      const box = section('invitation', '一同相聚');
      box.appendChild(el('p', 'invitation', data.invitation)); page.appendChild(box);
    }

    if (root?.id === 'app') {
      append(page, el('footer', 'footer', [data.venue, '主日下午聚会'].filter(Boolean).join(' · ')));
    }
    const navSlot = buildStickyNav(page);
    if (navSlot) hero.after(navSlot);
    root.appendChild(page);

    const initialHash = location.hash.replace(/^#/, '');
    if (initialHash) {
      setTimeout(() => scrollToSection(initialHash), 300);
    }
  }

  const ROSTER_GROUPS = [
    { id: 'lead', title: '领会与祷告', keys: ['leader', 'worship', 'prayerLeader', 'praisePrayer', 'memorialPrayer'] },
    { id: 'worship', title: '敬拜与司琴乐队', keys: ['piano', 'drums', 'guitar', 'bass'] },
    { id: 'word', title: '读经与证道', keys: ['reading', 'note'] },
    { id: 'media', title: '音控 · 投影 · 转播', keys: ['sound', 'ppt', 'broadcast'] }
  ];
  const PERSON_PALETTES = [
    { bg: '#e8f5ee', fg: '#1e6f43', bd: '#bbe3cd', dBg: 'rgba(46, 160, 95, 0.20)', dFg: '#7ee2a8', dBd: 'rgba(84, 198, 132, 0.36)' },
    { bg: '#e8f2fa', fg: '#1c5d99', bd: '#b8d8f2', dBg: 'rgba(56, 139, 219, 0.20)', dFg: '#85c6ff', dBd: 'rgba(96, 170, 240, 0.36)' },
    { bg: '#f3ecfa', fg: '#5e358c', bd: '#d8c2f0', dBg: 'rgba(148, 102, 214, 0.22)', dFg: '#c8a6ff', dBd: 'rgba(172, 130, 235, 0.36)' },
    { bg: '#fdf0ed', fg: '#9a3422', bd: '#f3c6bd', dBg: 'rgba(219, 98, 76, 0.20)', dFg: '#ffaba0', dBd: 'rgba(235, 125, 108, 0.36)' },
    { bg: '#fbf3e4', fg: '#855312', bd: '#edd4a7', dBg: 'rgba(212, 148, 52, 0.20)', dFg: '#f5c97b', dBd: 'rgba(230, 172, 85, 0.36)' },
    { bg: '#e6f5f6', fg: '#19676d', bd: '#b2e0e3', dBg: 'rgba(42, 162, 171, 0.20)', dFg: '#7de2e8', dBd: 'rgba(79, 193, 201, 0.36)' },
    { bg: '#f9edf3', fg: '#8f2d59', bd: '#ecc1d4', dBg: 'rgba(209, 86, 141, 0.20)', dFg: '#f79ec6', dBd: 'rgba(227, 118, 166, 0.36)' },
    { bg: '#eef0fa', fg: '#394393', bd: '#c4caed', dBg: 'rgba(99, 113, 219, 0.20)', dFg: '#a8b3ff', dBd: 'rgba(130, 143, 235, 0.36)' }
  ];
  const PM_HIDDEN_ROLES_KEY = 'cecp_pm_hidden_roles_v1';

  function readHiddenRosterRoles() {
    try {
      const raw = localStorage.getItem(PM_HIDDEN_ROLES_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function writeHiddenRosterRoles(list) {
    try {
      localStorage.setItem(PM_HIDDEN_ROLES_KEY, JSON.stringify(list));
    } catch (_) {}
  }

  function personPalette(name) {
    const clean = String(name || '').replace(/\s+/g, '');
    let hash = 0;
    for (let i = 0; i < clean.length; i++) {
      hash = ((hash << 5) - hash) + clean.charCodeAt(i);
      hash |= 0;
    }
    return PERSON_PALETTES[Math.abs(hash) % PERSON_PALETTES.length];
  }

  function splitDutyTokens(duty) {
    const raw = String(duty.value || '').trim();
    if (!raw) return { prefixChip: '', names: [] };
    if (duty.key === 'reading') {
      const m = raw.match(/^(\S+)\s+(.+)$/);
      if (m) {
        return {
          prefixChip: m[1],
          names: m[2].split(/[\/、,，]+/).map(s => s.trim()).filter(Boolean)
        };
      }
    }
    return {
      prefixChip: '',
      names: raw.split(/[\/、,，]+/).map(s => s.trim()).filter(Boolean)
    };
  }

  function eyeIcon(off) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    if (off) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', 'M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A10.7 10.7 0 0 1 12 5c5 0 9.3 3.1 11 7.5a11.8 11.8 0 0 1-4 5.2M6.6 6.6A11.8 11.8 0 0 0 1 12.5C2.7 16.9 7 20 12 20c1.8 0 3.5-.4 5-1.1');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.8');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(path);
    } else {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', 'M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7Z');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.8');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('cx', '12');
      circle.setAttribute('cy', '12');
      circle.setAttribute('r', '3');
      circle.setAttribute('fill', 'none');
      circle.setAttribute('stroke', 'currentColor');
      circle.setAttribute('stroke-width', '1.8');
      svg.append(path, circle);
    }
    return svg;
  }

  function positionRosterFilterMenu(details, topBar) {
    if (!details || !details.open) return;
    const menu = details.querySelector('.roster-filter-menu');
    if (!menu) return;
    menu.classList.remove('is-align-left', 'is-align-right');
    menu.style.left = '';
    menu.style.right = '';

    const vw = document.documentElement?.clientWidth || window.innerWidth || 0;
    if (!vw) return;
    const pad = 12;
    const anchorRect = details.getBoundingClientRect();
    const barRect = topBar ? topBar.getBoundingClientRect() : null;
    const menuW = menu.offsetWidth || Math.min(230, Math.max(160, vw - pad * 2));

    const safeLeft = pad;
    const safeRight = vw - pad;
    const boundLeft = barRect ? Math.max(safeLeft, barRect.left) : safeLeft;
    const boundRight = barRect ? Math.min(safeRight, barRect.right) : safeRight;

    const anchorCenter = (anchorRect.left + anchorRect.right) / 2;
    const barCenter = barRect ? (barRect.left + barRect.right) / 2 : vw / 2;
    const preferLeft = anchorCenter <= barCenter;

    const fitsLeft = leftEdge => leftEdge >= boundLeft - 0.5 && leftEdge + menuW <= boundRight + 0.5;
    const fitsViewport = leftEdge => leftEdge >= safeLeft - 0.5 && leftEdge + menuW <= safeRight + 0.5;

    const leftAlignPos = anchorRect.left;
    const rightAlignPos = anchorRect.right - menuW;

    if (preferLeft) {
      if (fitsLeft(leftAlignPos) || (!fitsLeft(rightAlignPos) && fitsViewport(leftAlignPos))) {
        menu.classList.add('is-align-left');
        return;
      }
      if (fitsLeft(rightAlignPos) || fitsViewport(rightAlignPos)) {
        menu.classList.add('is-align-right');
        return;
      }
    } else {
      if (fitsLeft(rightAlignPos) || (!fitsLeft(leftAlignPos) && fitsViewport(rightAlignPos))) {
        menu.classList.add('is-align-right');
        return;
      }
      if (fitsLeft(leftAlignPos) || fitsViewport(leftAlignPos)) {
        menu.classList.add('is-align-left');
        return;
      }
    }

    const preferredLeft = preferLeft ? leftAlignPos : rightAlignPos;
    const clampedLeft = Math.max(safeLeft, Math.min(preferredLeft, Math.max(safeLeft, safeRight - menuW)));
    menu.style.left = `${Math.round(clampedLeft - anchorRect.left)}px`;
    menu.style.right = 'auto';
  }

  let rosterOutsideBound = false;
  function bindRosterOutsideClose() {
    if (rosterOutsideBound || typeof document === 'undefined') return;
    rosterOutsideBound = true;
    document.addEventListener('click', event => {
      document.querySelectorAll('.roster-filter[open]').forEach(details => {
        if (!details.contains(event.target)) details.open = false;
      });
    });
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', () => {
        document.querySelectorAll('.roster-filter[open]').forEach(details => {
          positionRosterFilterMenu(details, details.closest('.roster-bar'));
        });
      });
    }
  }

  function renderRosterBoard(body, roster, keepMenuOpen = false) {
    bindRosterOutsideClose();
    body.replaceChildren();
    let activePerson = '';

    const updatePersonHighlight = person => {
      activePerson = activePerson === person ? '' : person;
      body.classList.toggle('has-person-highlight', Boolean(activePerson));
      body.querySelectorAll('.roster-person-badge').forEach(btn => {
        const matched = Boolean(activePerson) && btn.dataset.person === activePerson;
        btn.classList.toggle('is-active', matched);
        btn.setAttribute('aria-pressed', matched ? 'true' : 'false');
      });
      body.querySelectorAll('.roster-duty').forEach(row => {
        const people = (row.dataset.people || '').split('|').filter(Boolean);
        row.classList.toggle('is-highlighted', Boolean(activePerson) && people.includes(activePerson));
      });
    };

    const hiddenKeys = readHiddenRosterRoles();
    const visibleDuties = roster.duties.filter(d => !hiddenKeys.includes(d.key));

    // Top bar
    const topBar = el('div', 'roster-bar');
    const metaWrap = el('div', 'roster-meta');
    append(
      metaWrap,
      el('p', 'roster-caption', roster.label + ' · 主日下午'),
      el('span', 'roster-subhint', '点击姓名可高亮同工全部服事')
    );

    const actionsWrap = el('div', 'roster-actions');
    const filterDetails = el('details', 'roster-filter');
    if (keepMenuOpen) filterDetails.open = true;
    const filterSummary = el('summary', 'roster-filter-btn');
    if (hiddenKeys.length) filterSummary.classList.add('has-hidden');
    append(
      filterSummary,
      eyeIcon(false),
      el('span', '', hiddenKeys.length ? `岗位筛选 (已隐藏 ${hiddenKeys.length})` : '岗位筛选')
    );
    const filterMenu = el('div', 'roster-filter-menu');
    const filterHead = el('div', 'roster-filter-head');
    filterHead.appendChild(el('span', '', '点击切换显示 / 隐藏'));
    const resetBtn = el('button', 'roster-filter-reset', '全部显示');
    resetBtn.type = 'button';
    resetBtn.disabled = !hiddenKeys.length;
    resetBtn.addEventListener('click', event => {
      event.stopPropagation();
      writeHiddenRosterRoles([]);
      renderRosterBoard(body, roster, true);
    });
    filterHead.appendChild(resetBtn);
    filterMenu.appendChild(filterHead);

    const filterList = el('div', 'roster-filter-list');
    roster.duties.forEach(duty => {
      const hidden = hiddenKeys.includes(duty.key);
      const itemBtn = el('button', 'roster-filter-item' + (hidden ? ' is-hidden' : ''));
      itemBtn.type = 'button';
      const itemLeft = el('span', 'roster-filter-item-left');
      append(itemLeft, eyeIcon(hidden), el('span', '', duty.label));
      const itemState = el('span', 'roster-filter-item-state', hidden ? '已隐藏' : '显示中');
      append(itemBtn, itemLeft, itemState);
      itemBtn.addEventListener('click', event => {
        event.stopPropagation();
        const next = readHiddenRosterRoles().filter(k => k !== duty.key);
        if (!hidden) next.push(duty.key);
        writeHiddenRosterRoles(next);
        renderRosterBoard(body, roster, true);
      });
      filterList.appendChild(itemBtn);
    });
    filterMenu.appendChild(filterList);
    append(filterDetails, filterSummary, filterMenu);
    filterDetails.addEventListener('toggle', () => {
      if (filterDetails.open) positionRosterFilterMenu(filterDetails, topBar);
    });
    actionsWrap.appendChild(filterDetails);
    append(topBar, metaWrap, actionsWrap);
    body.appendChild(topBar);
    if (keepMenuOpen) positionRosterFilterMenu(filterDetails, topBar);

    // Hidden roles restore bar
    const hiddenDuties = roster.duties.filter(d => hiddenKeys.includes(d.key));
    if (hiddenDuties.length) {
      const hiddenBar = el('div', 'roster-hidden-bar');
      hiddenBar.appendChild(el('span', 'roster-hidden-label', '已隐藏岗位（点击恢复）：'));
      hiddenDuties.forEach(duty => {
        const chip = el('button', 'roster-hidden-chip');
        chip.type = 'button';
        chip.title = `点击重新显示「${duty.label}」`;
        append(chip, eyeIcon(false), el('span', '', duty.label));
        chip.addEventListener('click', () => {
          writeHiddenRosterRoles(readHiddenRosterRoles().filter(k => k !== duty.key));
          renderRosterBoard(body, roster);
        });
        hiddenBar.appendChild(chip);
      });
      const showAll = el('button', 'roster-hidden-reset', '恢复全部');
      showAll.type = 'button';
      showAll.addEventListener('click', () => {
        writeHiddenRosterRoles([]);
        renderRosterBoard(body, roster);
      });
      hiddenBar.appendChild(showAll);
      body.appendChild(hiddenBar);
    }

    if (!visibleDuties.length) {
      body.appendChild(el('p', 'roster-status', '所有岗位均已隐藏，请点击上方按钮恢复显示。'));
      return;
    }

    const board = el('div', 'roster-board');
    const groupedKeys = new Set();

    ROSTER_GROUPS.forEach(group => {
      const groupDuties = visibleDuties.filter(d => d.group === group.id || group.keys.includes(d.key));
      if (!groupDuties.length) return;
      groupDuties.forEach(d => groupedKeys.add(d.key));

      const groupBox = el('div', 'roster-group');
      groupBox.dataset.group = group.id;
      const groupHd = el('div', 'roster-group-hd');
      append(
        groupHd,
        el('span', 'roster-group-title', group.title),
        el('span', 'roster-group-count', `${groupDuties.length} 项`)
      );
      groupBox.appendChild(groupHd);

      const list = el('dl', 'roster-grid');
      groupDuties.forEach(duty => {
        const row = el('div', 'roster-duty');
        row.dataset.roleKey = duty.key;
        const dt = el('dt', '');
        const labelSpan = el('span', 'roster-duty-label', duty.label);
        const hideBtn = el('button', 'roster-duty-hide');
        hideBtn.type = 'button';
        hideBtn.title = `隐藏「${duty.label}」`;
        hideBtn.setAttribute('aria-label', `隐藏${duty.label}`);
        hideBtn.appendChild(eyeIcon(true));
        hideBtn.addEventListener('click', event => {
          event.stopPropagation();
          const next = readHiddenRosterRoles();
          if (!next.includes(duty.key)) next.push(duty.key);
          writeHiddenRosterRoles(next);
          renderRosterBoard(body, roster);
        });
        append(dt, labelSpan, hideBtn);

        const dd = el('dd', '');
        const { prefixChip, names } = splitDutyTokens(duty);
        const normalizedPeople = [];
        if (prefixChip) {
          const refChip = el('span', 'roster-ref-chip');
          append(refChip, window.PMFeatures.yesicon('book-2', 'roster-ref-icon'), el('span', '', prefixChip));
          dd.appendChild(refChip);
        }
        names.forEach(name => {
          const cleanName = name.replace(/\s+/g, '');
          normalizedPeople.push(cleanName);
          const pal = personPalette(cleanName);
          const badge = el('button', 'roster-person-badge', name);
          badge.type = 'button';
          badge.dataset.person = cleanName;
          badge.setAttribute('aria-pressed', 'false');
          badge.style.setProperty('--p-bg', pal.bg);
          badge.style.setProperty('--p-fg', pal.fg);
          badge.style.setProperty('--p-bd', pal.bd);
          badge.style.setProperty('--p-bg-dark', pal.dBg);
          badge.style.setProperty('--p-fg-dark', pal.dFg);
          badge.style.setProperty('--p-bd-dark', pal.dBd);
          badge.addEventListener('click', () => updatePersonHighlight(cleanName));
          dd.appendChild(badge);
        });
        row.dataset.people = normalizedPeople.join('|');
        append(row, dt, dd);
        list.appendChild(row);
      });

      groupBox.appendChild(list);
      board.appendChild(groupBox);
    });

    body.appendChild(board);
  }

  async function loadRoster(body, date) {
    body.setAttribute('aria-busy', 'true');
    body.replaceChildren(el('p', 'roster-status', '正在读取本周服事安排…'));
    try {
      const roster = await window.PMRoster.load(root.dataset.api, date);
      body.replaceChildren();
      if (!roster || !roster.duties.length) {
        body.appendChild(el('p', 'roster-status', '这一天的下午服事安排尚未公布。'));
        return;
      }
      renderRosterBoard(body, roster);
      const duties = Object.fromEntries(roster.duties.map(duty => [duty.key, duty]));
      root.querySelectorAll('[data-roles]').forEach(slot => {
        slot.textContent = slot.dataset.roles.split(',').map(key => duties[key] ? duties[key].label + ' · ' + duties[key].value : '').filter(Boolean).join(' / ');
        slot.hidden = !slot.textContent;
      });
      if (duties.note?.value) root.querySelectorAll('[data-roster-speaker]').forEach(slot => {
        slot.textContent = '证道安排 · ' + duties.note.value; slot.hidden = false;
      });
      if (duties.reading?.value) root.querySelectorAll('[data-roster-reader]').forEach(slot => {
        slot.textContent = '读经 · ' + duties.reading.value; slot.hidden = false;
      });
    } catch (_) {
      const retry = el('button', 'roster-retry', '重新加载');
      retry.type = 'button';
      retry.addEventListener('click', () => loadRoster(body, date));
      body.replaceChildren(el('p', 'roster-status', '暂时无法读取服事安排，请稍后重试。'), retry);
    } finally {
      body.setAttribute('aria-busy', 'false');
    }
  }

  async function loadJson(path) {
    return window.PMFeatures.json(path);
  }

  async function start(targetRoot, options = {}) {
    if (targetRoot) root = targetRoot;
    if (!root) root = document.getElementById('cecp-pm') || document.getElementById('app');
    if (!root) return;

    const ds = root.dataset;
    ds.api = (ds.api || options.api || 'https://script.google.com/macros/s/AKfycbxJaY7RxxThCIGMeuxnlPW7diAJs0M34b5lK8Qn_CzxbIbCZY3AeuYKJadPF8gsLpvK/exec')
      .replace('AKfycbzGQA4R7AFyCOnWX6E74WpnZkF1z_im2DD3sX_bmTCzhW9FVu_Wl77AmPT6GaWfP2nX', 'AKfycbxJaY7RxxThCIGMeuxnlPW7diAJs0M34b5lK8Qn_CzxbIbCZY3AeuYKJadPF8gsLpvK');
    ds.songBase = ds.songBase || options.songBase || 'https://cye04.github.io/songs/';
    ds.songEngine = ds.songEngine || options.songEngine || 'https://cye04.github.io/Cecp/youth-engine.js?v=20261231-zoom-v2';
    ds.songEngineLocal = ds.songEngineLocal || options.songEngineLocal || '../youth-engine.js?v=20261231-zoom-v2';
    ds.mediaBase = ds.mediaBase || options.mediaBase || 'https://cecp.it/';
    ds.bibleApi = ds.bibleApi || options.bibleApi || 'https://bible.cecp.workers.dev/';

    const baseUrl = new URL(options.baseUrl || './', location.href).href;

    try {
      let date = options.date || ds.date || new URLSearchParams(location.search).get('date');
      if (!date) {
        if (location.protocol === 'file:' && window.PMWeeklyData?.latest?.date) {
          date = window.PMWeeklyData.latest.date;
        } else {
          const latestData = await loadJson(new URL('weekly/latest.json', baseUrl).href);
          date = latestData.date;
        }
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error('日期格式不正确，请使用例如 2026-09-20 的日期');
      let data = null;
      if (location.protocol === 'file:' && (window.PMPreviewData || window.PMWeeklyData?.weeks?.[date])) {
        data = window.PMPreviewData || window.PMWeeklyData.weeks[date];
      } else {
        const weeklyUrl = ds.content ? new URL(ds.content, baseUrl).href : new URL('weekly/' + date + '.json', baseUrl).href;
        data = await loadJson(weeklyUrl);
      }
      if (!data) throw new Error('找不到这一周的聚会内容');
      if (data.date !== date) throw new Error('内容日期与文件名不一致');
      render(data);
    } catch (error) {
      const message = '聚会内容暂时无法打开，请检查日期或稍后重试。';
      const box = el('div', 'error', message);
      box.appendChild(window.PMFeatures.button('重新加载', () => start(root, options)));
      root.replaceChildren(box);
    }
  }

  window.PMEngine = {
    render: (targetRoot, options) => start(targetRoot, options),
    start,
    isSermonSection,
    sermonDataFor
  };

  // 独立页面（含 #app）自动启动；嵌入模式由 embed.js 或外部调用 PMEngine.render
  if (document.getElementById('app') && !document.getElementById('cecp-pm')) {
    document.body?.classList.add('pm-standalone');
    start(document.getElementById('app'));
  }
})();
