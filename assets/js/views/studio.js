import { CONFIG } from '../config.js';
import { icon } from '../icons.js';
import { auth, mutatePublishedContent } from '../github.js';
import { store, setContent } from '../store.js';
import { navigate } from '../router.js';
import {
  escapeHtml,
  escapeAttr,
  sortVideos,
  getCategories,
  localMediaPaths,
  thumbnailInfo,
  isVerticalVideo,
  formatDuration,
  formatDateShort,
  videoSourceLabel,
  truncate,
  formatRelativeDate,
} from '../utils.js';
import {
  showToast,
  showBusy,
  confirmDialog,
  emptyState,
} from '../components.js';
import { ensureStudioAuth, resetVerifiedSession } from '../studio-auth.js';

function studioHead(login, { showActions = true } = {}) {
  return `<header class="studio-head">
    <div>
      <div class="eyebrow">${icon('library', { size: 15 })} Estúdio</div>
      <h1 class="page-title">Seus vídeos</h1>
      <p class="page-lead">Conectado como <strong>@${escapeHtml(login)}</strong> · as publicações vão para <a href="${CONFIG.repoUrl}" target="_blank" rel="noopener noreferrer">${CONFIG.owner}/${CONFIG.repo} ${icon('external', { size: 13 })}</a></p>
    </div>
    ${showActions ? `<div class="studio-head__actions">
      <a class="btn btn-ghost" href="/studio/canal">${icon('edit', { size: 17 })} Editar canal</a>
      <button type="button" class="btn btn-ghost" data-studio-logout>${icon('logout', { size: 17 })} Sair</button>
    </div>` : ''}
  </header>`;
}

function statsHtml(videos) {
  const published = videos.filter((video) => !video.demo).length;
  const demos = videos.length - published;
  const categories = getCategories(videos).length;
  return `<div class="stat-grid">
    <div class="stat-card">
      <span class="stat-card__icon" aria-hidden="true">${icon('library', { size: 21 })}</span>
      <div><strong>${videos.length}</strong><span>${videos.length === 1 ? 'vídeo no catálogo' : 'vídeos no catálogo'}</span></div>
    </div>
    <div class="stat-card">
      <span class="stat-card__icon stat-card__icon--accent" aria-hidden="true">${icon('checkCircle', { size: 21 })}</span>
      <div><strong>${published}</strong><span>${published === 1 ? 'publicado pelo canal' : 'publicados pelo canal'}</span></div>
    </div>
    <div class="stat-card">
      <span class="stat-card__icon" aria-hidden="true">${icon('flame', { size: 21 })}</span>
      <div><strong>${categories}</strong><span>${categories === 1 ? 'categoria' : 'categorias'}${demos ? ` · ${demos} demo` : ''}</span></div>
    </div>
  </div>`;
}

function rowHtml(video, channel) {
  const thumb = thumbnailInfo(video);
  const duration = formatDuration(video.duration);
  const vertical = isVerticalVideo(video);
  const watchHref = `/watch/${encodeURIComponent(video.id)}`;
  const editHref = `/studio/editar/${encodeURIComponent(video.id)}`;
  return `<article class="studio-row" data-row-id="${escapeAttr(video.id)}">
    <a class="studio-row__thumb${vertical ? ' is-vertical' : ''}" href="${watchHref}" target="_blank" rel="noopener" aria-label="Ver vídeo: ${escapeAttr(video.title)}">
      <img src="${escapeAttr(thumb.src)}" data-fallback="${escapeAttr(thumb.fallback)}" alt="" loading="lazy" decoding="async">
      ${duration ? `<span class="duration-badge duration-badge--sm">${escapeHtml(duration)}</span>` : ''}
    </a>
    <div class="studio-row__info">
      <div class="studio-row__title-row">
        <h3 class="studio-row__title">${escapeHtml(video.title)}</h3>
        ${video.demo ? '<span class="badge badge-demo">Demonstração</span>' : ''}
        ${vertical ? '<span class="badge badge-short">Short</span>' : ''}
        ${video.category ? `<span class="badge badge-category">${escapeHtml(video.category)}</span>` : ''}
      </div>
      <p class="studio-row__meta">Publicado em ${escapeHtml(formatDateShort(video.publishedAt))} · ${escapeHtml(videoSourceLabel(video))}${duration ? ` · ${escapeHtml(duration)}` : ''}</p>
      ${video.description ? `<p class="studio-row__desc">${escapeHtml(truncate(video.description.replace(/\s+/g, ' '), 130))}</p>` : ''}
    </div>
    <div class="studio-row__actions">
      <a class="icon-btn" href="${watchHref}" target="_blank" rel="noopener" aria-label="Ver vídeo" title="Ver vídeo no site">${icon('eye', { size: 19 })}</a>
      <a class="icon-btn" href="${editHref}" aria-label="Editar vídeo" title="Editar vídeo">${icon('edit', { size: 19 })}</a>
      <button type="button" class="icon-btn icon-btn--danger" data-delete-video="${escapeAttr(video.id)}" aria-label="Excluir vídeo" title="Excluir vídeo">${icon('trash', { size: 19 })}</button>
    </div>
  </article>`;
}

async function deleteVideo(token, video) {
  const confirmed = await confirmDialog({
    title: 'Excluir este vídeo?',
    message: `“${truncate(video.title, 90)}” será removido do catálogo do Fênix Tube. Se o vídeo ou a capa estiverem hospedados no repositório, os arquivos também serão apagados. Essa ação não pode ser desfeita.`,
    confirmLabel: 'Excluir vídeo',
    danger: true,
    iconName: 'trash',
  });
  if (!confirmed) return;

  const busy = showBusy('Excluindo vídeo do repositório...');
  try {
    const result = await mutatePublishedContent(token, (latest) => {
      const target = latest.videos.find((item) => item.id === video.id);
      if (!target) throw new Error('Este vídeo já foi removido do repositório.');
      return {
        content: { ...latest, videos: latest.videos.filter((item) => item.id !== video.id) },
        removePaths: localMediaPaths(target),
      };
    }, `Excluir vídeo: ${video.title}`);
    setContent(result.content);
    showToast('Vídeo excluído. O site público será atualizado em até 2 minutos.', 'success');
    navigate('/studio', { replace: true });
  } catch (error) {
    showToast(error?.message || 'Não foi possível excluir o vídeo.', 'error', 6500);
  } finally {
    busy.close();
  }
}

async function removeDemos(token) {
  const demos = store.content.videos.filter((video) => video.demo);
  if (!demos.length) return;
  const confirmed = await confirmDialog({
    title: 'Remover vídeos de demonstração?',
    message: `Os ${demos.length} vídeos de demonstração serão excluídos do catálogo. Seus vídeos publicados não serão alterados.`,
    confirmLabel: 'Remover demonstrações',
    danger: true,
    iconName: 'trash',
  });
  if (!confirmed) return;

  const busy = showBusy('Removendo demonstrações...');
  try {
    const result = await mutatePublishedContent(token, (latest) => {
      const targets = latest.videos.filter((video) => video.demo);
      return {
        content: { ...latest, videos: latest.videos.filter((video) => !video.demo) },
        removePaths: targets.flatMap((video) => localMediaPaths(video)),
      };
    }, 'Remover vídeos de demonstração');
    setContent(result.content);
    showToast('Demonstrações removidas. O site público será atualizado em até 2 minutos.', 'success');
    navigate('/studio', { replace: true });
  } catch (error) {
    showToast(error?.message || 'Não foi possível remover as demonstrações.', 'error', 6500);
  } finally {
    busy.close();
  }
}

export async function renderStudio() {
  const { gate, token, login } = await ensureStudioAuth();
  if (gate) return gate;

  const { content } = store;
  const videos = sortVideos(content.videos, 'recentes');
  const demos = videos.filter((video) => video.demo);
  const published = videos.length - demos.length;

  const libraryHead = `<div class="studio-toolbar">
    <div>
      <h2 class="section-title">Biblioteca</h2>
      <p class="section-lead">${videos.length ? `${videos.length} ${videos.length === 1 ? 'vídeo' : 'vídeos'} no catálogo` : 'Nenhum vídeo por aqui ainda'}</p>
    </div>
    <a class="btn btn-primary" href="/studio/novo">${icon('plus', { size: 19 })} Novo vídeo</a>
  </div>`;

  let body;
  if (!videos.length) {
    body = emptyState({
      iconName: 'upload',
      title: 'Publique seu primeiro vídeo',
      text: 'Cole um link do YouTube, Vimeo ou de um arquivo direto — ou envie um arquivo de até ' + CONFIG.maxVideoUploadMb + ' MB. O site é atualizado automaticamente.',
      actionsHtml: `<a class="btn btn-primary btn-lg" href="/studio/novo">${icon('plus', { size: 19 })} Novo vídeo</a>`,
    });
  } else {
    const demoNotice = demos.length ? `<div class="studio-notice">
      <span class="studio-notice__icon" aria-hidden="true">${icon('info', { size: 20 })}</span>
      <div class="studio-notice__text">
        <strong>${demos.length === 1 ? '1 vídeo de demonstração no catálogo' : `${demos.length} vídeos de demonstração no catálogo`}</strong>
        <span>Eles servem para mostrar o layout do site. Quando quiser, remova todos de uma vez.</span>
      </div>
      <button type="button" class="btn btn-ghost btn-sm" data-remove-demos>${icon('trash', { size: 16 })} Remover demonstrações</button>
    </div>` : '';
    body = `${demoNotice}<div class="studio-list" aria-label="Vídeos do catálogo">
      ${videos.map((video) => rowHtml(video, content.channel)).join('')}
    </div>`;
  }

  return {
    title: 'Estúdio',
    description: 'Gerencie e publique os vídeos do Fênix Tube.',
    html: `${studioHead(login)}
      ${statsHtml(videos)}
      ${studioHeadNotice(published)}
      ${libraryHead}
      ${body}`,
    mount(root) {
      root.querySelector('[data-studio-logout]')?.addEventListener('click', () => {
        auth.clear();
        resetVerifiedSession();
        showToast('Você saiu do Estúdio.', 'info');
        navigate(location.pathname + location.search, { replace: true });
      });

      root.querySelector('[data-remove-demos]')?.addEventListener('click', () => removeDemos(token));

      root.querySelectorAll('[data-delete-video]').forEach((button) => {
        button.addEventListener('click', () => {
          const video = store.content.videos.find((item) => item.id === button.dataset.deleteVideo);
          if (video) deleteVideo(token, video);
        });
      });
    },
  };
}

function studioHeadNotice(published) {
  if (published > 0) {
    return `<div class="studio-tip">
      <span aria-hidden="true">${icon('info', { size: 17 })}</span>
      <span>Depois de publicar ou editar, o GitHub Pages normalmente leva de 30 a 120 segundos para atualizar o site para todos os visitantes. Última atualização do catálogo: ${escapeHtml(formatRelativeDate(store.content.updatedAt))}.</span>
    </div>`;
  }
  return `<div class="studio-tip">
    <span aria-hidden="true">${icon('info', { size: 17 })}</span>
    <span>Dica: o catálogo aceita links do YouTube (incluindo Shorts), Vimeo, arquivos diretos e arquivos enviados de até ${CONFIG.maxVideoUploadMb} MB.</span>
  </div>`;
}
