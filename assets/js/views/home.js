import { icon } from '../icons.js';
import { CONFIG } from '../config.js';
import {
  escapeHtml,
  escapeAttr,
  thumbnailInfo,
  isVerticalVideo,
  formatDuration,
  formatRelativeDate,
  sortVideos,
  getCategories,
  truncate,
  videoCategory,
} from '../utils.js';
import { videoGrid, categoryPills, avatarHtml } from '../components.js';

function homeEmptyHtml() {
  return `<section class="home-empty">
    <div class="home-empty__glow" aria-hidden="true"></div>
    <div class="home-empty__icon" aria-hidden="true">${icon('flame', { size: 40 })}</div>
    <div class="eyebrow">${icon('sparkles', { size: 15 })} Seu canal, suas regras</div>
    <h1>O palco está pronto.<br>Falta o primeiro vídeo.</h1>
    <p>Publique seu primeiro vídeo pelo Estúdio do Fênix Tube. Você pode usar um link do YouTube, Vimeo, um link direto de vídeo ou enviar um arquivo pequeno direto para o repositório.</p>
    <div class="home-empty__actions">
      <a class="btn btn-primary btn-lg" href="/studio/novo">${icon('upload', { size: 19 })} Publicar primeiro vídeo</a>
      <a class="btn btn-ghost btn-lg" href="/studio">${icon('library', { size: 19 })} Abrir o Estúdio</a>
    </div>
    <ol class="home-steps">
      <li><span class="home-steps__num">1</span><div><strong>Conecte o GitHub</strong><span>Use um token com acesso ao repositório do site. Ele fica só no seu navegador.</span></div></li>
      <li><span class="home-steps__num">2</span><div><strong>Escolha o vídeo</strong><span>Cole um link do YouTube, Vimeo, arquivo direto ou envie um arquivo de até ${CONFIG.maxVideoUploadMb} MB.</span></div></li>
      <li><span class="home-steps__num">3</span><div><strong>Publique</strong><span>O site é atualizado automaticamente pelo GitHub Pages em até 2 minutos.</span></div></li>
    </ol>
  </section>`;
}

export function renderHome(ctx) {
  const { content } = ctx;
  const ordered = sortVideos(content.videos, 'recentes');

  if (!ordered.length) {
    return {
      title: null,
      description: 'Fênix Tube — o canal de vídeos de Fênix Flix.',
      html: homeEmptyHtml(),
    };
  }

  const featured = ordered.find((video) => !video.demo) || ordered[0];
  const rest = ordered.filter((video) => video.id !== featured.id);
  const categories = getCategories(content.videos);
  const channel = content.channel;

  const thumb = thumbnailInfo(featured);
  const featuredVertical = isVerticalVideo(featured);
  const featuredDuration = formatDuration(featured.duration);
  const desc = truncate((featured.description || 'Assista agora no Fênix Tube.').replace(/\s+/g, ' ').trim(), 230);
  const featuredHref = `/watch/${encodeURIComponent(featured.id)}`;

  const hero = `<section class="hero" aria-labelledby="heroTitle">
    <div class="hero__copy">
      <div class="eyebrow eyebrow--accent">${icon('flame', { size: 15 })} Em destaque no Fênix Tube</div>
      <h1 id="heroTitle" class="hero__title">${escapeHtml(featured.title)}</h1>
      <p class="hero__desc">${escapeHtml(desc)}</p>
      <div class="hero__meta">
        ${avatarHtml(channel, { size: 36 })}
        <div class="hero__meta-text">
          <strong>${escapeHtml(channel.name)}</strong>
          <span>${escapeHtml(formatRelativeDate(featured.publishedAt))}${featured.category ? ` · ${escapeHtml(featured.category)}` : ''}${featuredDuration ? ` · ${escapeHtml(featuredDuration)}` : ''}</span>
        </div>
      </div>
      <div class="hero__actions">
        <a class="btn btn-primary btn-lg" href="${featuredHref}">${icon('play', { size: 18 })} Assistir agora</a>
        <a class="btn btn-ghost btn-lg" href="/videos">Explorar vídeos ${icon('arrowRight', { size: 16 })}</a>
      </div>
    </div>
    <a class="hero__media${featuredVertical ? ' hero__media--vertical' : ''}" href="${featuredHref}" aria-label="Assistir: ${escapeAttr(featured.title)}">
      <img src="${escapeAttr(thumb.src)}" data-fallback="${escapeAttr(thumb.fallback)}" alt="" fetchpriority="high" decoding="async">
      <span class="hero__shade" aria-hidden="true"></span>
      <span class="hero__play" aria-hidden="true">${icon('play', { size: 34 })}</span>
      ${featured.demo ? '<span class="badge badge-demo hero__flag">Demonstração</span>' : (featuredVertical ? '<span class="badge badge-short hero__flag">Short</span>' : '')}
      ${featuredDuration ? `<span class="duration-badge duration-badge--lg">${escapeHtml(featuredDuration)}</span>` : ''}
    </a>
  </section>`;

  const latest = rest.length ? `<section class="section" aria-labelledby="latestTitle">
    <div class="section-head">
      <div>
        <div class="eyebrow">Continue explorando</div>
        <h2 id="latestTitle" class="section-title">Últimos vídeos</h2>
      </div>
      <a class="link-more" href="/videos">Ver todos ${icon('arrowRight', { size: 15 })}</a>
    </div>
    ${categories.length ? `<div class="section-chips">${categoryPills(categories, {
      active: null,
      allHref: '/videos',
      hrefFor: (name) => `/videos?categoria=${encodeURIComponent(name)}`,
      totalCount: content.videos.length,
    })}</div>` : ''}
    ${videoGrid(rest.slice(0, 8), channel)}
    ${rest.length > 8 ? `<div class="section-more"><a class="btn btn-ghost btn-lg" href="/videos">Ver todos os ${content.videos.length} vídeos ${icon('arrowRight', { size: 16 })}</a></div>` : ''}
  </section>` : '';

  const soloNote = !rest.length ? `<section class="section">
    <div class="section-head">
      <div>
        <div class="eyebrow">Começando agora</div>
        <h2 class="section-title">Mais vídeos em breve</h2>
      </div>
    </div>
    <p class="section-lead">Este é o primeiro vídeo do canal. Novos vídeos publicados pelo Estúdio aparecem aqui automaticamente.</p>
  </section>` : '';

  return {
    title: null,
    description: `${channel.name} no Fênix Tube — ${truncate(content.channel.bio, 150)}`,
    html: `${hero}${latest}${soloNote}`,
  };
}
