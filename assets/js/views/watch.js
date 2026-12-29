import { icon } from '../icons.js';
import {
  escapeHtml,
  escapeAttr,
  resolveVideoSource,
  thumbnailInfo,
  isVerticalVideo,
  formatDuration,
  formatDateLong,
  formatRelativeDate,
  videoSourceLabel,
  normalizeText,
  sortVideos,
  isSafeHttpUrl,
  extensionOf,
} from '../utils.js';
import {
  avatarHtml,
  relatedCard,
  emptyState,
  openShareModal,
} from '../components.js';

const VIDEO_MIME = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  ogv: 'video/ogg',
  ogg: 'video/ogg',
  mov: 'video/quicktime',
};

function mimeFor(src) {
  if (src.local) return VIDEO_MIME[extensionOf(src.src)] || 'video/mp4';
  try {
    const ext = extensionOf(new URL(src.src).pathname);
    return VIDEO_MIME[ext] || '';
  } catch {
    return '';
  }
}

function playerHtml(video) {
  const source = resolveVideoSource(video.videoUrl);
  const title = escapeAttr(video.title);
  const verticalClass = isVerticalVideo(video) ? ' player--vertical' : '';

  if (source.kind === 'youtube' || source.kind === 'vimeo') {
    return `<div class="player player--embed${verticalClass}">
      <iframe
        class="player__frame"
        src="${escapeAttr(source.embed)}"
        title="${title}"
        loading="eager"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
        allowfullscreen
        referrerpolicy="strict-origin-when-cross-origin"></iframe>
    </div>`;
  }

  if (source.kind === 'file') {
    const thumb = thumbnailInfo(video);
    const mime = mimeFor(source);
    return `<div class="player player--file${verticalClass}">
      <video id="ftPlayer" class="player__video" controls playsinline preload="metadata" poster="${escapeAttr(thumb.src)}">
        <source src="${escapeAttr(source.src)}"${mime ? ` type="${mime}"` : ''}>
        Seu navegador não conseguiu reproduzir este vídeo. <a href="${escapeAttr(source.src)}" target="_blank" rel="noopener noreferrer">Abrir o arquivo diretamente</a>.
      </video>
      <div class="player__error" data-player-error hidden>
        <span class="player__error-icon" aria-hidden="true">${icon('alert', { size: 30 })}</span>
        <strong>Não foi possível carregar este vídeo</strong>
        <span>O arquivo pode estar em um formato não suportado pelo navegador ou ainda estar sendo publicado.</span>
        <a class="btn btn-ghost btn-sm" href="${escapeAttr(source.src)}" target="_blank" rel="noopener noreferrer">${icon('external', { size: 15 })} Abrir arquivo</a>
      </div>
    </div>`;
  }

  const external = isSafeHttpUrl(video.videoUrl)
    ? `<a class="btn btn-ghost" href="${escapeAttr(video.videoUrl)}" target="_blank" rel="noopener noreferrer">${icon('external', { size: 16 })} Abrir link do vídeo</a>`
    : '';
  return `<div class="player player--missing${verticalClass}">
    <div class="player__missing">
      <span class="player__error-icon" aria-hidden="true">${icon('alert', { size: 32 })}</span>
      <strong>Vídeo indisponível</strong>
      <span>O link deste vídeo não é reconhecido ou não está mais acessível.</span>
      ${external}
    </div>
  </div>`;
}

function sortRelated(videos, current) {
  const currentCategory = normalizeText(current.category);
  const time = (video) => {
    const t = new Date(video.publishedAt).getTime();
    return Number.isNaN(t) ? 0 : t;
  };
  return [...videos]
    .filter((video) => video.id !== current.id)
    .sort((a, b) => {
      const aSame = currentCategory && normalizeText(a.category) === currentCategory ? 1 : 0;
      const bSame = currentCategory && normalizeText(b.category) === currentCategory ? 1 : 0;
      return bSame - aSame || time(b) - time(a);
    });
}

export function renderWatch(ctx) {
  const { content, route } = ctx;
  const channel = content.channel;
  const video = content.videos.find((item) => item.id === route.id);

  if (!video) {
    return {
      title: 'Vídeo não encontrado',
      description: 'O vídeo que você procura não está disponível no Fênix Tube.',
      html: emptyState({
        iconName: 'film',
        title: 'Vídeo não encontrado',
        text: 'O link pode estar incorreto ou o vídeo foi removido do catálogo.',
        actionsHtml: `<a class="btn btn-primary" href="/">${icon('home', { size: 18 })} Voltar ao início</a>
          <a class="btn btn-ghost" href="/videos">${icon('compass', { size: 18 })} Explorar vídeos</a>`,
      }),
    };
  }

  const related = sortRelated(sortVideos(content.videos, 'recentes'), video).slice(0, 8);
  const duration = formatDuration(video.duration);
  const tags = video.tags || [];
  const vertical = isVerticalVideo(video);

  const html = `<div class="watch-layout">
    <div class="watch-main">
      ${playerHtml(video)}

      <header class="watch-head">
        <div class="watch-badges">
          ${video.demo ? '<span class="badge badge-demo">Demonstração</span>' : ''}
          ${vertical ? '<span class="badge badge-short">Short</span>' : ''}
          ${video.category ? `<a class="badge badge-category" href="/videos?categoria=${encodeURIComponent(video.category)}">${escapeHtml(video.category)}</a>` : ''}
          ${duration ? `<span class="badge badge-muted">${icon('clock', { size: 14 })} ${escapeHtml(duration)}</span>` : ''}
        </div>
        <h1 class="watch-title">${escapeHtml(video.title)}</h1>
      </header>

      <div class="watch-bar">
        <div class="watch-channel">
          <a class="watch-channel__avatar" href="/canal" aria-label="Canal ${escapeAttr(channel.name)}">
            ${avatarHtml(channel, { size: 44, loading: 'eager' })}
          </a>
          <div class="watch-channel__text">
            <a class="watch-channel__name" href="/canal">${escapeHtml(channel.name)}</a>
            <span class="watch-channel__handle">${escapeHtml(channel.handle)}</span>
          </div>
        </div>
        <div class="watch-actions">
          <button type="button" class="btn btn-soft" data-share-video>${icon('share', { size: 18 })} Compartilhar</button>
        </div>
      </div>

      <section class="watch-description" aria-label="Descrição do vídeo">
        <div class="watch-description__meta">
          <span>${icon('calendar', { size: 15 })} Publicado em ${escapeHtml(formatDateLong(video.publishedAt))}</span>
          <span>${icon('film', { size: 15 })} ${escapeHtml(videoSourceLabel(video))}</span>
        </div>
        <p class="watch-description__text">${escapeHtml(video.description || 'Este vídeo ainda não tem descrição.')}</p>
        ${tags.length ? `<div class="watch-tags">${tags.map((tag) => `<a class="tag" href="/resultados?q=${encodeURIComponent(tag)}">#${escapeHtml(tag)}</a>`).join('')}</div>` : ''}
        ${video.demo ? `<div class="watch-demo-note">${icon('info', { size: 16 })} <span>Este é um vídeo de demonstração do Fênix Tube. Você pode removê-lo pelo Estúdio quando quiser.</span></div>` : ''}
      </section>
    </div>

    <aside class="watch-side" aria-label="Próximos vídeos e canal">
      ${related.length ? `<div class="watch-side__head">
        <h2>Próximos vídeos</h2>
        <span>${related.length}</span>
      </div>
      <div class="related-list">
        ${related.map((item) => relatedCard(item, channel)).join('')}
      </div>` : ''}
      <div class="side-channel">
        <div class="side-channel__head">
          ${avatarHtml(channel, { size: 48 })}
          <div>
            <strong>${escapeHtml(channel.name)}</strong>
            <span>${escapeHtml(channel.handle)}</span>
          </div>
        </div>
        <p>${escapeHtml(channel.bio)}</p>
        <a class="btn btn-ghost btn-block" href="/canal">Ver canal ${icon('arrowRight', { size: 15 })}</a>
      </div>
    </aside>
  </div>`;

  return {
    title: video.title,
    description: video.description ? video.description.slice(0, 160) : `${video.title} no Fênix Tube.`,
    html,
    mount(root) {
      root.querySelector('[data-share-video]')?.addEventListener('click', () => openShareModal(video));

      const player = root.querySelector('#ftPlayer');
      const errorBox = root.querySelector('[data-player-error]');
      if (player && errorBox) {
        const showError = () => {
          player.classList.add('is-error');
          errorBox.hidden = false;
        };
        player.addEventListener('error', showError);
        player.querySelector('source')?.addEventListener('error', showError);
        player.addEventListener('playing', () => {
          player.classList.remove('is-error');
          errorBox.hidden = true;
        });
      }
    },
  };
}
