import { CONFIG } from './config.js';
import { icon } from './icons.js';
import {
  escapeHtml,
  escapeAttr,
  thumbnailInfo,
  isVerticalVideo,
  formatDuration,
  formatRelativeDate,
  formatDateShort,
  formatDateLong,
  videoCategory,
  avatarSrc,
  videoPublicUrl,
  cleanText,
  truncate,
} from './utils.js';

/* ------------------------------------------------------------------ */
/* Marca e elementos básicos                                           */
/* ------------------------------------------------------------------ */

export function brandHtml() {
  return `<span class="brand">
    <img class="brand__mark" src="/favicon.svg" alt="" width="34" height="34">
    <span class="brand__name"><span class="brand__fenix">Fênix</span><span class="brand__tube">Tube</span></span>
  </span>`;
}

export function avatarHtml(channel, { size = 40, className = '', loading = 'lazy' } = {}) {
  const src = avatarSrc(channel);
  return `<img class="avatar ${className}" src="${escapeAttr(src)}" data-fallback="${escapeAttr(CONFIG.defaultAvatar)}" alt="" width="${size}" height="${size}" loading="${loading}" decoding="async">`;
}

export function avatarFallbackAttr() {
  return `data-fallback="${escapeAttr(CONFIG.defaultAvatar)}"`;
}

/* ------------------------------------------------------------------ */
/* Cartões de vídeo                                                    */
/* ------------------------------------------------------------------ */

export function videoCard(video, channel, { showCategory = true } = {}) {
  const href = `/watch/${encodeURIComponent(video.id)}`;
  const thumb = thumbnailInfo(video);
  const duration = formatDuration(video.duration);
  const category = cleanText(video.category, 40);
  const vertical = isVerticalVideo(video);
  const flag = video.demo
    ? '<span class="video-card__flag badge badge-demo">Demonstração</span>'
    : vertical
      ? '<span class="video-card__flag badge badge-short">Short</span>'
      : '';

  return `<article class="video-card${vertical ? ' video-card--vertical' : ''}" data-video-id="${escapeAttr(video.id)}">
    <a class="video-card__thumb${vertical ? ' is-vertical' : ''}" href="${href}" aria-label="Assistir: ${escapeAttr(video.title)}">
      <img src="${escapeAttr(thumb.src)}" data-fallback="${escapeAttr(thumb.fallback)}" alt="" loading="lazy" decoding="async">
      <span class="video-card__shade" aria-hidden="true"></span>
      <span class="video-card__play" aria-hidden="true">${icon('play', { size: 26 })}</span>
      ${flag}
      ${duration ? `<span class="duration-badge">${escapeHtml(duration)}</span>` : ''}
    </a>
    <div class="video-card__body">
      <a class="video-card__avatar" href="/canal" aria-label="Canal ${escapeAttr(channel.name)}" tabindex="-1">
        ${avatarHtml(channel, { size: 38 })}
      </a>
      <div class="video-card__text">
        <h3 class="video-card__title"><a href="${href}">${escapeHtml(video.title)}</a></h3>
        <a class="video-card__channel" href="/canal">${escapeHtml(channel.name)}</a>
        <div class="video-card__meta">
          <span>${escapeHtml(formatRelativeDate(video.publishedAt))}</span>
          ${showCategory && category ? `<span class="meta-dot" aria-hidden="true">•</span><span>${escapeHtml(category)}</span>` : ''}
        </div>
      </div>
    </div>
  </article>`;
}

export function videoGrid(videos, channel) {
  if (!videos.length) return '';
  return `<div class="video-grid">${videos.map((video) => videoCard(video, channel)).join('')}</div>`;
}

export function relatedCard(video, channel) {
  const href = `/watch/${encodeURIComponent(video.id)}`;
  const thumb = thumbnailInfo(video);
  const duration = formatDuration(video.duration);
  const vertical = isVerticalVideo(video);
  return `<a class="related-card" href="${href}">
    <span class="related-card__thumb${vertical ? ' is-vertical' : ''}">
      <img src="${escapeAttr(thumb.src)}" data-fallback="${escapeAttr(thumb.fallback)}" alt="" loading="lazy" decoding="async">
      ${duration ? `<span class="duration-badge duration-badge--sm">${escapeHtml(duration)}</span>` : ''}
    </span>
    <span class="related-card__body">
      <span class="related-card__title">${escapeHtml(video.title)}</span>
      <span class="related-card__channel">${escapeHtml(channel.name)}</span>
      <span class="related-card__meta">${escapeHtml(formatRelativeDate(video.publishedAt))}${video.category ? ` • ${escapeHtml(video.category)}` : ''}</span>
    </span>
  </a>`;
}

/* ------------------------------------------------------------------ */
/* Chips, estados vazios e rodapé                                      */
/* ------------------------------------------------------------------ */

export function categoryPills(categories, { active = null, hrefFor, allHref = '/videos', totalCount = null } = {}) {
  const makeHref = hrefFor || ((name) => `/videos?categoria=${encodeURIComponent(name)}`);
  const pill = (href, label, isActive, count) => `<a class="chip${isActive ? ' is-active' : ''}" href="${href}"${isActive ? ' aria-current="true"' : ''}>${escapeHtml(label)}${count !== null && count !== undefined ? `<span class="chip__count">${count}</span>` : ''}</a>`;
  return `<nav class="chips" aria-label="Filtrar por categoria">
    ${pill(allHref, 'Todos', !active, totalCount)}
    ${categories.map((category) => pill(makeHref(category.name), category.name, active === category.name, category.count)).join('')}
  </nav>`;
}

export function emptyState({ iconName = 'film', title, text = '', actionsHtml = '', extraHtml = '' }) {
  return `<div class="empty-state">
    <div class="empty-state__icon" aria-hidden="true">${icon(iconName, { size: 34 })}</div>
    <h2 class="empty-state__title">${escapeHtml(title)}</h2>
    ${text ? `<p class="empty-state__text">${escapeHtml(text)}</p>` : ''}
    ${actionsHtml ? `<div class="empty-state__actions">${actionsHtml}</div>` : ''}
    ${extraHtml}
  </div>`;
}

export function footerHtml() {
  const year = new Date().getFullYear();
  return `<footer class="site-footer">
    <div class="site-footer__brand">
      <img src="/favicon.svg" alt="" width="22" height="22">
      <span><strong>Fênix Tube</strong> · Vídeos que acendem.</span>
    </div>
    <nav class="site-footer__links" aria-label="Links do rodapé">
      <a href="/videos">Explorar</a>
      <a href="/canal">Canal</a>
      <a href="/studio">Estúdio</a>
      <a href="${CONFIG.repoUrl}" target="_blank" rel="noopener noreferrer">GitHub ${icon('external', { size: 13 })}</a>
    </nav>
    <span class="site-footer__copy">© ${year} Fênix Flix</span>
  </footer>`;
}

/* ------------------------------------------------------------------ */
/* Toasts                                                              */
/* ------------------------------------------------------------------ */

export function showToast(message, type = 'success', duration = 4500) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  while (root.children.length >= 4) root.firstElementChild?.remove();

  const el = document.createElement('div');
  el.className = `toast toast--${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  const iconName = type === 'error' ? 'alert' : type === 'info' ? 'info' : 'checkCircle';
  el.innerHTML = `<span class="toast__icon" aria-hidden="true">${icon(iconName, { size: 20 })}</span>
    <span class="toast__text">${escapeHtml(message)}</span>
    <button type="button" class="toast__close" aria-label="Fechar aviso">${icon('close', { size: 16 })}</button>`;

  let removed = false;
  const remove = () => {
    if (removed) return;
    removed = true;
    el.classList.remove('is-visible');
    setTimeout(() => el.remove(), 220);
  };
  el.querySelector('.toast__close')?.addEventListener('click', remove);
  root.appendChild(el);
  requestAnimationFrame(() => el.classList.add('is-visible'));
  if (duration > 0) setTimeout(remove, duration);
}

/** Coloca um botão em estado de carregamento, preservando o conteúdo original. */
export function setButtonBusy(button, busy, label = 'Aguarde...') {
  if (!button) return;
  if (busy) {
    if (!button.dataset.originalHtml) button.dataset.originalHtml = button.innerHTML;
    button.disabled = true;
    button.classList.add('is-busy');
    button.innerHTML = `<span class="spinner" aria-hidden="true"></span><span>${escapeHtml(label)}</span>`;
  } else {
    button.disabled = false;
    button.classList.remove('is-busy');
    if (button.dataset.originalHtml) {
      button.innerHTML = button.dataset.originalHtml;
      delete button.dataset.originalHtml;
    }
  }
}

/* ------------------------------------------------------------------ */
/* Overlay de progresso                                                */
/* ------------------------------------------------------------------ */

export function showBusy(message = 'Processando...') {
  const el = document.createElement('div');
  el.className = 'busy-overlay';
  el.setAttribute('role', 'alert');
  el.setAttribute('aria-live', 'assertive');
  el.innerHTML = `<div class="busy-card">
    <span class="spinner spinner--lg" aria-hidden="true"></span>
    <div class="busy-text">${escapeHtml(message)}</div>
  </div>`;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('is-visible'));
  let closed = false;
  return {
    update(nextMessage) {
      const target = el.querySelector('.busy-text');
      if (target) target.textContent = nextMessage;
    },
    close() {
      if (closed) return;
      closed = true;
      el.classList.remove('is-visible');
      setTimeout(() => el.remove(), 220);
    },
  };
}

/* ------------------------------------------------------------------ */
/* Modais                                                              */
/* ------------------------------------------------------------------ */

let activeModalClose = null;

/** Fecha o modal atualmente aberto (se houver). */
export function closeModal() {
  if (typeof activeModalClose === 'function') activeModalClose();
}

export function openModal(html, mount, { onClose = null, className = '' } = {}) {
  const root = document.getElementById('modal-root');
  if (!root) return { close() {}, el: null };

  if (typeof activeModalClose === 'function') activeModalClose();

  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  root.innerHTML = `<div class="modal-backdrop" data-modal-backdrop>
    <div class="modal-card ${className}" role="dialog" aria-modal="true" aria-labelledby="modalTitle" tabindex="-1">${html}</div>
  </div>`;
  document.body.classList.add('modal-open');

  const backdrop = root.querySelector('[data-modal-backdrop]');
  const card = root.querySelector('.modal-card');
  let closed = false;

  const focusables = () => [...card.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
    .filter((el) => el.getClientRects().length > 0);

  const onKey = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === 'Tab') {
      const items = focusables();
      if (!items.length) {
        event.preventDefault();
        card.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === card)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  function close() {
    if (closed) return;
    closed = true;
    if (activeModalClose === close) activeModalClose = null;
    document.removeEventListener('keydown', onKey, true);
    root.innerHTML = '';
    document.body.classList.remove('modal-open');
    if (previousFocus && document.contains(previousFocus)) {
      previousFocus.focus({ preventScroll: true });
    }
    if (typeof onClose === 'function') onClose();
  }

  activeModalClose = close;

  backdrop.addEventListener('mousedown', (event) => {
    if (event.target === backdrop) close();
  });
  root.querySelectorAll('[data-modal-close]').forEach((btn) => {
    btn.addEventListener('click', (event) => {
      event.preventDefault();
      close();
    });
  });
  document.addEventListener('keydown', onKey, true);

  if (typeof mount === 'function') mount(card, close);

  const auto = card.querySelector('[data-autofocus]')
    || card.querySelector('input:not([type="hidden"]), button:not([data-modal-close]), a[href]')
    || card;
  requestAnimationFrame(() => {
    if (closed) return;
    try {
      auto.focus({ preventScroll: true });
      if (auto instanceof HTMLInputElement && auto.type === 'text') auto.select();
    } catch {
      /* ignora */
    }
  });

  return { close, el: card };
}

export function confirmDialog({
  title,
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  danger = false,
  iconName = 'alert',
}) {
  return new Promise((resolve) => {
    let settled = false;
    openModal(
      `<div class="modal-head">
        <div class="confirm-title">
          <span class="confirm-icon${danger ? ' is-danger' : ''}" aria-hidden="true">${icon(iconName, { size: 22 })}</span>
          <h2 id="modalTitle">${escapeHtml(title)}</h2>
        </div>
        <button type="button" class="icon-btn" data-modal-close aria-label="Fechar">${icon('close')}</button>
      </div>
      <p class="modal-text">${escapeHtml(message)}</p>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" data-modal-close>${escapeHtml(cancelLabel)}</button>
        <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-confirm data-autofocus>${escapeHtml(confirmLabel)}</button>
      </div>`,
      (card, close) => {
        card.querySelector('[data-confirm]')?.addEventListener('click', () => {
          settled = true;
          close();
          resolve(true);
        });
      },
      {
        onClose: () => {
          if (!settled) resolve(false);
        },
      },
    );
  });
}

export function openShareModal(video) {
  const url = videoPublicUrl(video.id);
  const text = `${video.title} — ${CONFIG.siteName}`;
  const links = [
    { label: 'WhatsApp', href: `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, cls: 'share-wa' },
    { label: 'X', href: `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`, cls: 'share-x' },
    { label: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`, cls: 'share-fb' },
    { label: 'Telegram', href: `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`, cls: 'share-tg' },
    { label: 'E-mail', href: `mailto:?subject=${encodeURIComponent(text)}&body=${encodeURIComponent(`${text}\n${url}`)}`, cls: 'share-mail' },
  ];
  const canNativeShare = typeof navigator.share === 'function';

  openModal(
    `<div class="modal-head">
      <h2 id="modalTitle">Compartilhar vídeo</h2>
      <button type="button" class="icon-btn" data-modal-close aria-label="Fechar">${icon('close')}</button>
    </div>
    <p class="modal-sub">${escapeHtml(truncate(video.title, 110))}</p>
    <div class="share-link">
      <input type="text" readonly value="${escapeAttr(url)}" aria-label="Link do vídeo" data-share-url>
      <button type="button" class="btn btn-primary" data-copy-link>${icon('copy', { size: 18 })} Copiar</button>
    </div>
    <div class="share-grid">
      ${links.map((link) => `<a class="share-option" href="${escapeAttr(link.href)}" target="_blank" rel="noopener noreferrer"><span class="share-option__dot ${link.cls}" aria-hidden="true"></span>${escapeHtml(link.label)}</a>`).join('')}
    </div>
    ${canNativeShare ? `<button type="button" class="btn btn-ghost btn-block" data-native-share>${icon('share', { size: 18 })} Mais opções de compartilhamento</button>` : ''}`,
    (card, close) => {
      const input = card.querySelector('[data-share-url]');
      input?.addEventListener('focus', () => input.select());
      card.querySelector('[data-copy-link]')?.addEventListener('click', async () => {
        let copied = false;
        try {
          await navigator.clipboard.writeText(url);
          copied = true;
        } catch {
          try {
            input.focus();
            input.select();
            copied = document.execCommand('copy');
          } catch {
            copied = false;
          }
        }
        showToast(copied ? 'Link copiado!' : 'Não foi possível copiar. Selecione o link e copie manualmente.', copied ? 'success' : 'error');
      });
      card.querySelector('[data-native-share]')?.addEventListener('click', async () => {
        try {
          await navigator.share({ title: text, text, url });
          close();
        } catch (error) {
          if (error?.name !== 'AbortError') showToast('Não foi possível abrir o compartilhamento do sistema.', 'error');
        }
      });
    },
  );
}

/* Reexportações usadas em vários lugares */
export { formatDateShort, formatDateLong, videoCategory };
