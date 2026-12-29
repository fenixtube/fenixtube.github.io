import { CONFIG } from './config.js';

/* ------------------------------------------------------------------ */
/* Texto e segurança                                                   */
/* ------------------------------------------------------------------ */

const HTML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

export const escapeAttr = escapeHtml;

export function cleanText(value, max = 500, { multiline = false } = {}) {
  let text = String(value ?? '').replace(/\r\n?/g, '\n');
  if (multiline) {
    text = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
    text = text.replace(/\n{4,}/g, '\n\n\n');
  } else {
    text = text.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ');
  }
  return text.trim().slice(0, max);
}

export function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function slugify(value, max = 44) {
  const slug = normalizeText(value)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
  return slug || 'video';
}

export function truncate(value, max = 160) {
  const text = String(value ?? '');
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

export function parseTags(value) {
  const parts = Array.isArray(value) ? value : String(value ?? '').split(',');
  const seen = new Set();
  const tags = [];
  for (const part of parts) {
    const tag = cleanText(part, 30).replace(/^#+/, '').trim();
    if (!tag) continue;
    const key = normalizeText(tag);
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length >= 12) break;
  }
  return tags;
}

export function normalizeHandle(value) {
  const raw = cleanText(value, 40);
  if (!raw) return '';
  return raw.startsWith('@') ? raw : `@${raw}`;
}

export function randomId(length = 6) {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const out = [];
  if (globalThis.crypto?.getRandomValues) {
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    for (const b of bytes) out.push(alphabet[b % alphabet.length]);
  } else {
    for (let i = 0; i < length; i += 1) out.push(alphabet[Math.floor(Math.random() * alphabet.length)]);
  }
  return out.join('');
}

/* ------------------------------------------------------------------ */
/* Datas, duração e tamanho                                            */
/* ------------------------------------------------------------------ */

const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MONTHS_LONG = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

function toDate(value) {
  if (value instanceof Date) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDateShort(value) {
  const date = toDate(value);
  if (!date) return '';
  return `${String(date.getDate()).padStart(2, '0')} ${MONTHS_SHORT[date.getMonth()]} ${date.getFullYear()}`;
}

export function formatDateLong(value) {
  const date = toDate(value);
  if (!date) return '';
  return `${date.getDate()} de ${MONTHS_LONG[date.getMonth()]} de ${date.getFullYear()}`;
}

export function formatDateInput(value) {
  const date = toDate(value);
  if (!date) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatRelativeDate(value) {
  const date = toDate(value);
  if (!date) return '';
  const diff = Date.now() - date.getTime();
  if (diff < 0) return formatDateShort(value);
  const days = Math.floor(diff / 86400000);
  if (days === 0) return 'hoje';
  if (days === 1) return 'ontem';
  if (days < 7) return `há ${days} dias`;
  if (days < 30) {
    const weeks = Math.floor(days / 7);
    return weeks === 1 ? 'há 1 semana' : `há ${weeks} semanas`;
  }
  return formatDateShort(value);
}

export function formatDuration(seconds) {
  const total = Number(seconds);
  if (!Number.isFinite(total) || total <= 0) return '';
  const s = Math.round(total);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

export function parseDuration(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  if (/^\d+$/.test(raw)) {
    const n = Number(raw);
    return n > 0 && n < 864000 ? n : null;
  }
  const match = raw.match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2]);
  const secs = Number(match[3]);
  if (minutes >= 60 || secs >= 60) return null;
  const total = hours * 3600 + minutes * 60 + secs;
  return total > 0 && total < 864000 ? total : null;
}

export function formatFileSize(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return '';
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = n / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const formatted = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: value >= 100 ? 0 : 1 }).format(value);
  return `${formatted} ${units[unit]}`;
}

/* ------------------------------------------------------------------ */
/* URLs e fontes de vídeo                                              */
/* ------------------------------------------------------------------ */

export function isSafeHttpUrl(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return false;
  try {
    const url = new URL(raw);
    return (url.protocol === 'https:' || url.protocol === 'http:') && Boolean(url.hostname);
  } catch {
    return false;
  }
}

export function isSafeImageUrl(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return false;
  if (isSafeHttpUrl(raw)) return true;
  return /^\/(?!\/)[A-Za-z0-9._~\-/]+$/.test(raw) && !raw.includes('..');
}

export function isLocalMediaPath(value, folder = '') {
  const raw = String(value ?? '');
  const prefix = folder ? `^/media/${folder}/[A-Za-z0-9][A-Za-z0-9._-]*$` : '^/media/[A-Za-z0-9._/-]+$';
  return new RegExp(prefix).test(raw) && !raw.includes('..') && !raw.includes('//');
}

export function extensionOf(name) {
  const match = String(name ?? '').toLowerCase().match(/\.([a-z0-9]{1,8})$/);
  return match ? match[1] : '';
}

function parseStartParam(value) {
  if (!value) return 0;
  const raw = String(value).trim().toLowerCase();
  if (/^\d+$/.test(raw)) {
    const n = Number(raw);
    return n > 0 && n < 864000 ? n : 0;
  }
  const match = raw.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (!match || (!match[1] && !match[2] && !match[3])) return 0;
  const total = Number(match[1] || 0) * 3600 + Number(match[2] || 0) * 60 + Number(match[3] || 0);
  return total > 0 && total < 864000 ? total : 0;
}

/**
 * Identifica a origem do vídeo: YouTube, Vimeo, arquivo direto ou caminho local.
 * Retorna { kind: 'youtube' | 'vimeo' | 'file' | 'unknown' | 'none', ... }.
 * Links do YouTube Shorts (/shorts/ID) também retornam short: true.
 */
export function resolveVideoSource(rawValue) {
  const raw = String(rawValue ?? '').trim();
  if (!raw) return { kind: 'none', src: '' };

  if (raw.startsWith('/')) {
    if (isLocalMediaPath(raw, 'videos')) return { kind: 'file', src: raw, local: true, label: 'Arquivo no repositório' };
    return { kind: 'unknown', src: raw };
  }

  let url;
  try {
    url = new URL(raw);
  } catch {
    return { kind: 'unknown', src: raw };
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return { kind: 'unknown', src: raw };
  }

  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  let youtubeId = null;
  let youtubeShort = false;

  if (host === 'youtu.be') {
    youtubeId = url.pathname.split('/').filter(Boolean)[0] || null;
  } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (url.pathname === '/watch') {
      youtubeId = url.searchParams.get('v');
    } else {
      const match = url.pathname.match(/^\/(shorts|embed|live|v)\/([^/?#]+)/);
      youtubeId = match ? match[2] : null;
      youtubeShort = Boolean(match && match[1] === 'shorts');
    }
  }

  if (youtubeId) {
    const id = String(youtubeId).split('&')[0].split('?')[0];
    if (/^[A-Za-z0-9_-]{6,20}$/.test(id)) {
      const start = parseStartParam(url.searchParams.get('t') || url.searchParams.get('start') || url.searchParams.get('time_continue'));
      const embedParams = new URLSearchParams({ rel: '0', modestbranding: '1', playsinline: '1' });
      if (start > 0) embedParams.set('start', String(start));
      return {
        kind: 'youtube',
        id,
        short: youtubeShort,
        src: `https://www.youtube.com/watch?v=${id}${start > 0 ? `&t=${start}s` : ''}`,
        embed: `https://www.youtube-nocookie.com/embed/${id}?${embedParams.toString()}`,
        thumb: `https://i.ytimg.com/vi/${id}/${youtubeShort ? 'oar2' : 'hqdefault'}.jpg`,
        start,
        label: 'YouTube',
      };
    }
    return { kind: 'unknown', src: url.href };
  }

  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const match = url.pathname.match(/\/(\d{5,12})(?:\/|$)/);
    if (match) {
      const id = match[1];
      return {
        kind: 'vimeo',
        id,
        src: `https://vimeo.com/${id}`,
        embed: `https://player.vimeo.com/video/${id}?title=0&byline=0&portrait=0&dnt=1`,
        thumb: null,
        label: 'Vimeo',
      };
    }
    return { kind: 'unknown', src: url.href };
  }

  if (/\.(mp4|m4v|webm|ogv|ogg|mov)$/i.test(url.pathname)) {
    return { kind: 'file', src: url.href, local: false, label: 'Link direto de vídeo' };
  }

  return { kind: 'unknown', src: url.href };
}

export function videoSourceLabel(video) {
  const source = resolveVideoSource(video?.videoUrl);
  if (source.kind === 'none') return 'Sem vídeo';
  return source.label || 'Indisponível';
}

export function isAllowedVideoUrl(value) {
  const source = resolveVideoSource(value);
  return source.kind === 'youtube' || source.kind === 'vimeo' || source.kind === 'file';
}

export function getThumbnail(video) {
  const stored = String(video?.thumbnail ?? '').trim();
  if (stored && isSafeImageUrl(stored)) return stored;
  const source = resolveVideoSource(video?.videoUrl);
  if (source.kind === 'youtube') return source.thumb;
  return '';
}

/** Indica se o vídeo deve usar o formato vertical (Short, 9:16). */
export function isVerticalVideo(video) {
  if (!video) return false;
  if (typeof video.vertical === 'boolean') return video.vertical;
  const source = resolveVideoSource(video.videoUrl);
  return source.kind === 'youtube' && Boolean(source.short);
}

export function hashString(value) {
  let hash = 2166136261;
  const text = String(value ?? '');
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function wrapSvgText(text, maxChars, maxLines) {
  const words = String(text ?? '').split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word.length > maxChars ? `${word.slice(0, maxChars - 1)}…` : word;
      if (lines.length === maxLines) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length + 1) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = last.length >= maxChars ? `${last.slice(0, maxChars - 1)}…` : `${last}…`;
  }
  return lines;
}

const FALLBACK_PALETTES = [
  ['#1c0808', '#6b1010', '#b22222', '#ffb8b2'],
  ['#170a2a', '#4c1d95', '#c026d3', '#f5c2ff'],
  ['#061a2b', '#0c4a6e', '#0ea5e9', '#bae6fd'],
  ['#071f17', '#065f46', '#10b981', '#bbf7d0'],
  ['#1e1206', '#6b3b10', '#d19a3c', '#ffe7b8'],
];

/** Miniatura SVG gerada quando o vídeo não tem capa. */
export function fallbackThumb(video = {}) {
  const palette = FALLBACK_PALETTES[hashString(`${video.category || ''}|${video.title || ''}`) % FALLBACK_PALETTES.length];
  const [bg, bg2, accent, light] = palette;
  const pill = cleanText(video.category, 22).toUpperCase() || 'FÊNIX TUBE';
  const title = cleanText(video.title, 90) || 'Vídeo do Fênix Tube';

  if (isVerticalVideo(video)) {
    const vLines = wrapSvgText(title, 20, 3);
    const vText = vLines
      .map((line, index) => `<text x="26" y="${496 + index * 38}" font-family="Segoe UI, Arial, sans-serif" font-size="30" font-weight="700" fill="#ffffff">${escapeHtml(line)}</text>`)
      .join('');
    const vSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 640">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="360" y2="640" gradientUnits="userSpaceOnUse"><stop stop-color="${bg}"/><stop offset="1" stop-color="${bg2}"/></linearGradient>
<radialGradient id="glow" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(290 40) rotate(135) scale(320 300)"><stop stop-color="${accent}" stop-opacity=".78"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient>
</defs>
<rect width="360" height="640" fill="url(#bg)"/>
<rect width="360" height="640" fill="url(#glow)"/>
<g fill="none" stroke="${light}" stroke-opacity=".18"><circle cx="312" cy="74" r="92" stroke-width="2"/><circle cx="312" cy="74" r="148" stroke-width="1.5" stroke-dasharray="4 12"/></g>
<g opacity=".14" fill="${light}" transform="translate(198 232) scale(4.4)"><path d="M33 6.5c1.4 7.4 11.7 12.7 11.7 25.7 0 12.6-6.2 24-17.3 25.3C18.8 56.2 14 48.6 14 39.4c0-6.5 3.4-10.8 8-15.4.3 4.6 2.2 7.6 5.2 9.5C26.5 24 29.4 14.4 33 6.5Z"/></g>
<g transform="translate(24 70)"><rect width="${Math.max(118, pill.length * 10 + 34)}" height="32" rx="16" fill="#000000" fill-opacity=".32" stroke="${light}" stroke-opacity=".28"/><text x="17" y="21" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700" letter-spacing="1.6" fill="${light}">${escapeHtml(pill)}</text></g>
<text x="336" y="54" text-anchor="end" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700" letter-spacing="2.2" fill="#ffffff" fill-opacity=".55">FÊNIX TUBE</text>
<circle cx="180" cy="300" r="54" fill="#0b0b0f" fill-opacity=".45"/>
<circle cx="180" cy="300" r="47" fill="#ffffff"/>
<path d="M166 278.5v43c0 2.8 3.1 4.5 5.4 2.9l33-21.5c2.1-1.4 2.1-4.4 0-5.8l-33-21.5c-2.3-1.6-5.4.1-5.4 2.9Z" fill="${bg2}"/>
${vText}
</svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(vSvg)}`;
  }

  const lines = wrapSvgText(title, 28, 2);
  const textLines = lines
    .map((line, index) => `<text x="44" y="${274 + index * 38}" font-family="Segoe UI, Arial, sans-serif" font-size="29" font-weight="700" fill="#ffffff">${escapeHtml(line)}</text>`)
    .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="640" y2="360" gradientUnits="userSpaceOnUse"><stop stop-color="${bg}"/><stop offset="1" stop-color="${bg2}"/></linearGradient>
<radialGradient id="glow" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(520 20) rotate(135) scale(360 300)"><stop stop-color="${accent}" stop-opacity=".78"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient>
</defs>
<rect width="640" height="360" fill="url(#bg)"/>
<rect width="640" height="360" fill="url(#glow)"/>
<g fill="none" stroke="${light}" stroke-opacity=".18"><circle cx="560" cy="60" r="96" stroke-width="2"/><circle cx="560" cy="60" r="154" stroke-width="1.5" stroke-dasharray="4 12"/></g>
<g opacity=".16" fill="${light}" transform="translate(478 16) scale(2.6)"><path d="M33 6.5c1.4 7.4 11.7 12.7 11.7 25.7 0 12.6-6.2 24-17.3 25.3C18.8 56.2 14 48.6 14 39.4c0-6.5 3.4-10.8 8-15.4.3 4.6 2.2 7.6 5.2 9.5C26.5 24 29.4 14.4 33 6.5Z"/></g>
<g transform="translate(44 36)"><rect width="${Math.max(118, pill.length * 10 + 34)}" height="32" rx="16" fill="#000000" fill-opacity=".32" stroke="${light}" stroke-opacity=".28"/><text x="17" y="21" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700" letter-spacing="1.6" fill="${light}">${escapeHtml(pill)}</text></g>
<text x="596" y="58" text-anchor="end" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700" letter-spacing="2.4" fill="#ffffff" fill-opacity=".55">FÊNIX TUBE</text>
<circle cx="320" cy="150" r="46" fill="#0b0b0f" fill-opacity=".45"/>
<circle cx="320" cy="150" r="40" fill="#ffffff"/>
<path d="M308 132.5v35c0 2.4 2.6 3.8 4.6 2.5l27.6-17.5c1.8-1.2 1.8-3.8 0-5L312.6 130c-2-1.3-4.6.1-4.6 2.5Z" fill="${bg2}"/>
${textLines}
</svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

export function thumbnailInfo(video) {
  const fallback = fallbackThumb(video);
  const src = getThumbnail(video);
  return { src: src || fallback, fallback, hasCustom: Boolean(src) };
}

export function avatarSrc(channel) {
  const avatar = String(channel?.avatar ?? '').trim();
  return avatar && isSafeImageUrl(avatar) ? avatar : CONFIG.defaultAvatar;
}

export function bannerSrc(channel) {
  const banner = String(channel?.banner ?? '').trim();
  return banner && isSafeImageUrl(banner) ? banner : CONFIG.defaultBanner;
}

export function localMediaPaths(video) {
  const paths = [];
  const videoUrl = String(video?.videoUrl ?? '');
  const thumb = String(video?.thumbnail ?? '');
  if (isLocalMediaPath(videoUrl, 'videos')) paths.push(videoUrl);
  if (isLocalMediaPath(thumb, 'thumbs')) paths.push(thumb);
  return [...new Set(paths)];
}

export function videoPublicUrl(videoId) {
  return `${location.origin}/watch/${encodeURIComponent(videoId)}`;
}

/* ------------------------------------------------------------------ */
/* Conteúdo                                                            */
/* ------------------------------------------------------------------ */

const DEFAULT_CHANNEL = {
  name: 'Fênix Flix',
  handle: '@fenixflix',
  bio: 'Canal oficial de Fênix Flix no Fênix Tube. Tutoriais, novidades e vídeos especiais — tudo em um só lugar.',
  avatar: CONFIG.defaultAvatar,
  banner: CONFIG.defaultBanner,
  links: [
    { label: 'GitHub', url: CONFIG.profileUrl },
    { label: 'Add-on Fênix Flix', url: 'https://fenixflix.github.io/team-fenix/' },
  ],
};

function cleanId(value) {
  const id = String(value ?? '').trim();
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(id) ? id : '';
}

function normalizeStoredImage(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  return isSafeImageUrl(raw) ? raw : '';
}

function normalizeIsoDate(value, fallback = null) {
  const date = toDate(value);
  if (!date) return fallback;
  return date.toISOString();
}

export function normalizeContent(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const rawChannel = source.channel && typeof source.channel === 'object' ? source.channel : {};

  const channel = {
    name: cleanText(rawChannel.name, 80) || DEFAULT_CHANNEL.name,
    handle: normalizeHandle(rawChannel.handle) || DEFAULT_CHANNEL.handle,
    bio: cleanText(rawChannel.bio, 600, { multiline: true }) || DEFAULT_CHANNEL.bio,
    avatar: normalizeStoredImage(rawChannel.avatar) || DEFAULT_CHANNEL.avatar,
    banner: normalizeStoredImage(rawChannel.banner) || DEFAULT_CHANNEL.banner,
    links: Array.isArray(rawChannel.links)
      ? rawChannel.links
          .map((link) => ({
            label: cleanText(link?.label, 40),
            url: String(link?.url ?? '').trim(),
          }))
          .filter((link) => link.label && isSafeHttpUrl(link.url))
          .slice(0, 8)
      : DEFAULT_CHANNEL.links.map((link) => ({ ...link })),
  };

  const videos = [];
  const seen = new Set();
  if (Array.isArray(source.videos)) {
    for (const item of source.videos) {
      if (!item || typeof item !== 'object') continue;
      const id = cleanId(item.id);
      const title = cleanText(item.title, 160);
      const videoUrl = String(item.videoUrl ?? '').trim();
      if (!id || !title || !videoUrl || seen.has(id) || !isAllowedVideoUrl(videoUrl)) continue;
      seen.add(id);

      const durationNumber = Number(item.duration);
      const duration = Number.isFinite(durationNumber) && durationNumber > 0
        ? Math.round(durationNumber)
        : null;

      videos.push({
        id,
        title,
        description: cleanText(item.description, 3000, { multiline: true }),
        videoUrl,
        thumbnail: normalizeStoredImage(item.thumbnail),
        duration,
        category: cleanText(item.category, 40),
        tags: parseTags(Array.isArray(item.tags) ? item.tags : []),
        publishedAt: normalizeIsoDate(item.publishedAt, new Date(0).toISOString()),
        vertical: typeof item.vertical === 'boolean' ? item.vertical : Boolean(resolveVideoSource(videoUrl).short),
        demo: Boolean(item.demo),
      });
    }
  }

  return {
    schemaVersion: 1,
    updatedAt: normalizeIsoDate(source.updatedAt, new Date().toISOString()),
    channel,
    videos,
  };
}

export function sortVideos(videos, order = 'recentes') {
  const list = [...(videos || [])];
  const time = (v) => {
    const t = new Date(v.publishedAt).getTime();
    return Number.isNaN(t) ? 0 : t;
  };
  if (order === 'antigos') {
    return list.sort((a, b) => time(a) - time(b));
  }
  if (order === 'az') {
    return list.sort((a, b) => a.title.localeCompare(b.title, 'pt-BR', { sensitivity: 'base' }));
  }
  return list.sort((a, b) => time(b) - time(a));
}

export function getCategories(videos) {
  const map = new Map();
  for (const video of videos || []) {
    const category = cleanText(video.category, 40);
    if (!category) continue;
    const key = normalizeText(category);
    const entry = map.get(key) || { name: category, count: 0 };
    entry.count += 1;
    map.set(key, entry);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }));
}

export function searchVideos(videos, query, channel) {
  const tokens = normalizeText(query).split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  const channelText = `${channel?.name || ''} ${channel?.handle || ''}`;
  return (videos || []).filter((video) => {
    const haystack = normalizeText([
      video.title,
      video.description,
      video.category,
      (video.tags || []).join(' '),
      channelText,
    ].join(' '));
    return tokens.every((token) => haystack.includes(token));
  });
}

export function videoCategory(video) {
  return cleanText(video?.category, 40) || 'Geral';
}

export function debounce(fn, wait = 180) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}
