import { CONFIG } from './config.js';
import { icon } from './icons.js';
import { store, loadContent, consumeFlash } from './store.js';
import { auth } from './github.js';
import { navigate } from './router.js';
import { applyTheme, getTheme, toggleTheme, syncThemeUi } from './theme.js';
import {
  escapeHtml,
  escapeAttr,
  getCategories,
  normalizeText,
  avatarSrc,
} from './utils.js';
import {
  brandHtml,
  footerHtml,
  showToast,
  closeModal,
  emptyState,
} from './components.js';
import { renderHome } from './views/home.js';
import { renderExplore } from './views/explore.js';
import { renderSearch } from './views/search.js';
import { renderWatch } from './views/watch.js';
import { renderChannel } from './views/channel.js';
import { renderSettings } from './views/settings.js';
import { renderNotFound } from './views/notfound.js';
import { renderStudio } from './views/studio.js';
import { renderStudioForm } from './views/studio-form.js';
import { renderStudioChannel } from './views/studio-channel.js';

const appEl = document.getElementById('app');
let sidebarEl = null;
let mainEl = null;
let menuToggle = null;
let scrimEl = null;
let searchInput = null;
let mobileSearchInput = null;
let mobileSearchToggle = null;
let headerAvatar = null;
let headerAvatarLink = null;
let renderSeq = 0;
let shellReady = false;

/* ------------------------------------------------------------------ */
/* Utilidades de tela                                                  */
/* ------------------------------------------------------------------ */

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function parseRoute() {
  let path = location.pathname || '/';
  if (path.length > 1) path = path.replace(/\/+$/, '');
  const query = new URLSearchParams(location.search);

  if (path === '/' || path === '/index.html' || path === '/index.htm') return { name: 'home' };
  if (path === '/videos') return { name: 'explore' };
  if (path === '/resultados' || path === '/buscar') return { name: 'search' };
  if (path === '/canal') return { name: 'channel' };
  if (path === '/configuracoes') return { name: 'settings' };
  if (path === '/studio') return { name: 'studio' };
  if (path === '/studio/novo') return { name: 'studio-new' };
  if (path === '/studio/canal') return { name: 'studio-channel' };

  const editMatch = path.match(/^\/studio\/editar\/([^/]+)$/);
  if (editMatch) return { name: 'studio-edit', id: safeDecode(editMatch[1]) };

  const watchMatch = path.match(/^\/watch\/([^/]+)$/);
  if (watchMatch) return { name: 'watch', id: safeDecode(watchMatch[1]) };
  if (path === '/watch') {
    const id = query.get('v') || query.get('id');
    if (id) return { name: 'watch', id };
  }

  return { name: 'notfound' };
}

function setMetaDescription(text) {
  const meta = document.querySelector('meta[name="description"]');
  if (meta && text) meta.setAttribute('content', text);
}

function bootHtml() {
  return `<div class="boot-screen" role="status" aria-live="polite">
    <div class="boot-screen__glow" aria-hidden="true"></div>
    <img class="boot-screen__logo" src="/favicon.svg" alt="" width="86" height="86">
    <div class="boot-screen__brand"><span class="brand__fenix">Fênix</span><span class="brand__tube">Tube</span></div>
    <div class="boot-screen__loading"><span class="spinner" aria-hidden="true"></span><span>Acendendo o Fênix Tube...</span></div>
  </div>`;
}

function bootErrorHtml(message) {
  return `<div class="boot-screen boot-screen--error" role="alert">
    <div class="boot-error">
      <span class="boot-error__icon" aria-hidden="true">${icon('alert', { size: 30 })}</span>
      <h1>Não foi possível carregar o catálogo</h1>
      <p>${escapeHtml(message || 'Tente novamente em alguns instantes.')}</p>
      <button type="button" class="btn btn-primary btn-lg" id="bootRetry">${icon('refresh', { size: 19 })} Tentar novamente</button>
    </div>
  </div>`;
}

/* ------------------------------------------------------------------ */
/* Shell (cabeçalho, busca, menu lateral)                              */
/* ------------------------------------------------------------------ */

function shellHtml() {
  return `<header class="topbar" id="topbar">
    <div class="topbar__left">
      <button type="button" class="icon-btn topbar__menu" id="menuToggle" aria-label="Abrir menu" aria-controls="sidebar" aria-expanded="false">${icon('menu', { size: 22 })}</button>
      <a class="brand-link" href="/" aria-label="Fênix Tube — página inicial">${brandHtml()}</a>
    </div>
    <form class="search" id="searchForm" role="search" autocomplete="off">
      <label class="sr-only" for="searchInput">Pesquisar vídeos</label>
      <span class="search__icon" aria-hidden="true">${icon('search', { size: 19 })}</span>
      <input id="searchInput" name="q" type="search" placeholder="Pesquisar vídeos, canais e tags..." maxlength="120" enterkeyhint="search">
      <button type="submit" class="search__submit" aria-label="Pesquisar">${icon('search', { size: 19 })}<span class="search__submit-label">Pesquisar</span></button>
    </form>
    <div class="topbar__actions">
      <button type="button" class="icon-btn topbar__mobile-search" id="mobileSearchToggle" aria-label="Abrir busca" aria-controls="mobileSearch" aria-expanded="false">${icon('search', { size: 21 })}</button>
      <a class="btn btn-soft topbar__upload" href="/studio/novo" title="Publicar vídeo">${icon('upload', { size: 18 })}<span>Enviar vídeo</span></a>
      <button type="button" class="icon-btn topbar__theme" data-theme-toggle aria-label="Ativar tema claro" title="Ativar tema claro"><span data-theme-icon>${icon('sun', { size: 20 })}</span></button>
      <a class="topbar__avatar" id="headerAvatarLink" href="/studio" aria-label="Abrir o Estúdio" title="Estúdio">
        <img id="headerAvatar" src="/assets/avatar.jpg" data-fallback="/assets/avatar.jpg" alt="" width="36" height="36">
      </a>
    </div>
  </header>
  <div class="mobile-search" id="mobileSearch">
    <form class="mobile-search__form" id="mobileSearchForm" role="search" autocomplete="off">
      <span class="search__icon" aria-hidden="true">${icon('search', { size: 18 })}</span>
      <label class="sr-only" for="mobileSearchInput">Pesquisar vídeos</label>
      <input id="mobileSearchInput" name="q" type="search" placeholder="Pesquisar vídeos..." maxlength="120" enterkeyhint="search">
      <button type="submit" class="btn btn-primary btn-sm">Buscar</button>
      <button type="button" class="icon-btn" id="mobileSearchClose" aria-label="Fechar busca">${icon('close', { size: 20 })}</button>
    </form>
  </div>
  <div class="sidebar-scrim" id="sidebarScrim" hidden></div>
  <aside class="sidebar" id="sidebar" aria-label="Menu lateral"></aside>
  <main id="conteudo" class="main" tabindex="-1"></main>`;
}

function sidebarHtml(route, query, content) {
  const categories = getCategories(content.videos).slice(0, 12);
  const activeCategory = route.name === 'explore' ? (query.get('categoria') || '') : '';
  const isStudioSection = ['studio', 'studio-edit', 'studio-channel'].includes(route.name);
  const link = (href, iconName, label, { active = false, count = '', cls = '' } = {}) => `<a class="side-link${active ? ' is-active' : ''}${cls ? ` ${cls}` : ''}" href="${href}"${active ? ' aria-current="page"' : ''}>${icon(iconName, { size: 20 })}<span class="side-link__label">${escapeHtml(label)}</span>${count !== '' ? `<span class="side-count">${count}</span>` : ''}</a>`;

  const categoryLinks = categories.map((category) => link(
    `/videos?categoria=${encodeURIComponent(category.name)}`,
    'tag',
    category.name,
    { active: Boolean(activeCategory) && normalizeText(activeCategory) === normalizeText(category.name), count: category.count, cls: 'side-link--cat' },
  )).join('');

  return `<nav class="side-nav" aria-label="Navegação do site">
      ${link('/', 'home', 'Início', { active: route.name === 'home' })}
      ${link('/videos', 'compass', 'Explorar', { active: route.name === 'explore' && !activeCategory })}
      ${link('/canal', 'channel', 'Canal', { active: route.name === 'channel' })}
    </nav>
    <div class="side-divider" role="separator"></div>
    <nav class="side-nav" aria-label="Estúdio">
      <div class="side-title">Estúdio</div>
      ${link('/studio/novo', 'upload', 'Enviar vídeo', { active: route.name === 'studio-new' })}
      ${link('/studio', 'library', 'Gerenciar vídeos', { active: isStudioSection })}
      ${link('/configuracoes', 'settings', 'Configurações', { active: route.name === 'settings' })}
    </nav>
    ${categories.length ? `<div class="side-divider" role="separator"></div>
    <nav class="side-nav" aria-label="Categorias">
      <div class="side-title">Categorias</div>
      ${categoryLinks}
    </nav>` : ''}
    <div class="side-foot">
      <div class="side-foot__brand"><img src="/favicon.svg" alt="" width="22" height="22"><span>Fênix Tube</span><span class="side-foot__ver">v${CONFIG.version}</span></div>
      <p>Vídeos que acendem. Site estático publicado com GitHub Pages.</p>
    </div>`;
}

function buildShell() {
  appEl.innerHTML = shellHtml();
  shellReady = true;

  sidebarEl = document.getElementById('sidebar');
  mainEl = document.getElementById('conteudo');
  menuToggle = document.getElementById('menuToggle');
  scrimEl = document.getElementById('sidebarScrim');
  searchInput = document.getElementById('searchInput');
  mobileSearchInput = document.getElementById('mobileSearchInput');
  mobileSearchToggle = document.getElementById('mobileSearchToggle');
  headerAvatar = document.getElementById('headerAvatar');
  headerAvatarLink = document.getElementById('headerAvatarLink');

  const searchForm = document.getElementById('searchForm');
  const mobileSearchForm = document.getElementById('mobileSearchForm');
  const mobileSearchClose = document.getElementById('mobileSearchClose');
  const themeButton = document.querySelector('[data-theme-toggle]');

  menuToggle?.addEventListener('click', () => setSidebarOpen(!document.body.classList.contains('sidebar-open')));
  scrimEl?.addEventListener('click', () => setSidebarOpen(false));

  searchForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    const q = searchInput.value.trim();
    if (!q) {
      searchInput.focus();
      return;
    }
    navigate(`/resultados?q=${encodeURIComponent(q)}`);
  });

  mobileSearchToggle?.addEventListener('click', () => {
    const open = !document.body.classList.contains('mobile-search-open');
    document.body.classList.toggle('mobile-search-open', open);
    mobileSearchToggle.setAttribute('aria-expanded', String(open));
    mobileSearchToggle.setAttribute('aria-label', open ? 'Fechar busca' : 'Abrir busca');
    if (open) {
      mobileSearchInput.value = searchInput?.value || mobileSearchInput.value;
      requestAnimationFrame(() => mobileSearchInput.focus());
    }
  });

  mobileSearchClose?.addEventListener('click', () => setMobileSearchOpen(false));

  mobileSearchForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    const q = mobileSearchInput.value.trim();
    if (!q) {
      mobileSearchInput.focus();
      return;
    }
    navigate(`/resultados?q=${encodeURIComponent(q)}`);
  });

  themeButton?.addEventListener('click', () => {
    toggleTheme();
  });

  syncThemeUi();
}

function setSidebarOpen(open) {
  if (!shellReady) return;
  document.body.classList.toggle('sidebar-open', open);
  menuToggle?.setAttribute('aria-expanded', String(open));
  if (scrimEl) scrimEl.hidden = !open;
}

function setMobileSearchOpen(open) {
  if (!shellReady) return;
  document.body.classList.toggle('mobile-search-open', open);
  mobileSearchToggle?.setAttribute('aria-expanded', String(open));
  mobileSearchToggle?.setAttribute('aria-label', open ? 'Fechar busca' : 'Abrir busca');
  if (open) requestAnimationFrame(() => mobileSearchInput?.focus());
  else if (mobileSearchInput) mobileSearchInput.value = searchInput?.value || '';
}

function syncShell(route, query) {
  if (!shellReady || !store.content) return;
  const content = store.content;
  const channel = content.channel;

  if (headerAvatar) {
    const src = avatarSrc(channel);
    if (headerAvatar.dataset.currentSrc !== src) {
      headerAvatar.dataset.currentSrc = src;
      delete headerAvatar.dataset.failed;
      headerAvatar.src = src;
    }
  }
  if (headerAvatarLink) {
    const authed = auth.isAuthenticated();
    headerAvatarLink.classList.toggle('is-authed', authed);
    headerAvatarLink.title = authed ? `Estúdio — conectado como @${auth.login || CONFIG.owner}` : 'Abrir o Estúdio';
    headerAvatarLink.setAttribute('aria-label', authed ? 'Abrir o Estúdio (conectado)' : 'Abrir o Estúdio');
  }

  if (sidebarEl) sidebarEl.innerHTML = sidebarHtml(route, query, content);

  const q = route.name === 'search' ? (query.get('q') || '') : '';
  if (searchInput) searchInput.value = q;
  if (mobileSearchInput) mobileSearchInput.value = q;
  syncThemeUi();
}

/* ------------------------------------------------------------------ */
/* Roteamento                                                          */
/* ------------------------------------------------------------------ */

function currentCtx(route, query) {
  return { route, query, content: store.content };
}

async function resolveView(route, query) {
  const ctx = currentCtx(route, query);
  switch (route.name) {
    case 'home':
      return renderHome(ctx);
    case 'explore':
      return renderExplore(ctx);
    case 'search':
      return renderSearch(ctx);
    case 'watch':
      return renderWatch(ctx);
    case 'channel':
      return renderChannel(ctx);
    case 'settings':
      return renderSettings(ctx);
    case 'studio':
      return renderStudio(ctx);
    case 'studio-new':
    case 'studio-edit':
      return renderStudioForm(ctx);
    case 'studio-channel':
      return renderStudioChannel(ctx);
    default:
      return renderNotFound(ctx);
  }
}

async function renderRoute({ keepScroll = false, initial = false } = {}) {
  if (!shellReady || !store.content) return;
  const seq = ++renderSeq;
  closeModal();
  setSidebarOpen(false);
  setMobileSearchOpen(false);
  document.body.classList.remove('mobile-search-open');

  let route = parseRoute();
  let query = new URLSearchParams(location.search);
  syncShell(route, query);

  let view;
  try {
    view = await resolveView(route, query);
  } catch (error) {
    console.error('Erro ao renderizar a página:', error);
    view = {
      title: 'Erro',
      html: emptyState({
        iconName: 'alert',
        title: 'Algo saiu do trilho',
        text: 'Não foi possível mostrar esta página agora. Tente novamente.',
        actionsHtml: `<a class="btn btn-primary" href="/">${icon('home', { size: 18 })} Voltar ao início</a>`,
      }),
    };
  }
  if (seq !== renderSeq) return;

  // O Estúdio pode sincronizar o conteúdo do repositório durante a renderização.
  route = parseRoute();
  query = new URLSearchParams(location.search);
  syncShell(route, query);

  if (!view || typeof view.html !== 'string') {
    view = { title: 'Erro', html: '' };
  }

  document.title = view.title ? `${view.title} • ${CONFIG.siteName}` : `${CONFIG.siteName} — ${CONFIG.tagline}`;
  setMetaDescription(view.description || `${CONFIG.siteName} — ${CONFIG.tagline}`);

  mainEl.innerHTML = `${view.html}${view.hideFooter ? '' : footerHtml()}`;
  document.documentElement.dataset.view = route.name;

  if (typeof view.mount === 'function') {
    try {
      await view.mount(mainEl, currentCtx(route, query));
    } catch (error) {
      console.error('Erro ao inicializar a página:', error);
    }
  }
  if (seq !== renderSeq) return;

  const flash = consumeFlash();
  if (flash) showToast(flash.message, flash.type || 'success', 5600);

  if (!keepScroll) window.scrollTo(0, 0);
  if (!initial) {
    try {
      mainEl.focus({ preventScroll: true });
    } catch {
      /* ignora */
    }
  }
}

/* ------------------------------------------------------------------ */
/* Eventos globais                                                     */
/* ------------------------------------------------------------------ */

function bindGlobalEvents() {
  // Intercepta links internos para navegação SPA.
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!anchor) return;
    if (anchor.target === '_blank' || anchor.hasAttribute('download') || anchor.dataset.external !== undefined) return;

    const rawHref = anchor.getAttribute('href');
    if (!rawHref || rawHref.startsWith('#') || /^(mailto|tel):/i.test(rawHref)) return;

    let url;
    try {
      url = new URL(anchor.href, location.href);
    } catch {
      return;
    }
    if (url.origin !== location.origin) return;
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
    // Âncora na mesma página: deixa o navegador rolar.
    if (url.pathname === location.pathname && url.search === location.search && url.hash) return;

    event.preventDefault();
    const target = `${url.pathname}${url.search}${url.hash}`;
    const current = `${location.pathname}${location.search}${location.hash}`;
    // Fecha menus antes de navegar para links do próprio menu.
    setSidebarOpen(false);
    document.body.classList.remove('mobile-search-open');
    navigate(target, { replace: target === current });
  });

  window.addEventListener('popstate', (event) => {
    renderRoute({ keepScroll: Boolean(event.state?.keepScroll) }).catch((error) => console.error(error));
  });

  // Fallback visual para imagens que falham (miniaturas, avatares, capas).
  document.addEventListener('error', (event) => {
    const img = event.target;
    if (!(img instanceof HTMLImageElement)) return;
    const fallback = img.dataset.fallback;
    if (!fallback || img.dataset.failed === '1') return;
    if (img.getAttribute('src') === fallback) return;
    img.dataset.failed = '1';
    img.src = fallback;
  }, true);

  // Atalho "/" foca a busca (quando não está digitando em um campo).
  document.addEventListener('keydown', (event) => {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target;
    const typing = target instanceof Element && (target.closest('input, textarea, select, [contenteditable="true"]') || target.getAttribute('role') === 'textbox');
    if (typing) return;
    if (document.body.classList.contains('modal-open')) return;
    if (!searchInput) return;
    event.preventDefault();
    searchInput.focus();
    searchInput.select();
  });

  // Fecha o menu lateral se a janela passar para o layout desktop.
  window.addEventListener('resize', () => {
    if (window.innerWidth > 1024) {
      setSidebarOpen(false);
      document.body.classList.remove('mobile-search-open');
      mobileSearchToggle?.setAttribute('aria-expanded', 'false');
    }
  });
}

/* ------------------------------------------------------------------ */
/* Inicialização                                                       */
/* ------------------------------------------------------------------ */

async function boot() {
  applyTheme(getTheme(), { persist: false });
  bindGlobalEvents();
  appEl.innerHTML = bootHtml();

  const content = await loadContent();
  if (!content || store.error) {
    appEl.innerHTML = bootErrorHtml(store.error || 'Não foi possível carregar o catálogo.');
    document.getElementById('bootRetry')?.addEventListener('click', () => window.location.reload());
    return;
  }

  buildShell();
  await renderRoute({ initial: true });
}

boot().catch((error) => {
  console.error(error);
  appEl.innerHTML = bootErrorHtml(error?.message || 'Erro inesperado.');
  document.getElementById('bootRetry')?.addEventListener('click', () => window.location.reload());
});
