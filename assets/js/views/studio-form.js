import { CONFIG } from '../config.js';
import { icon } from '../icons.js';
import { mutatePublishedContent } from '../github.js';
import { store, setContent, setFlash } from '../store.js';
import { navigate } from '../router.js';
import {
  escapeHtml,
  escapeAttr,
  cleanText,
  parseTags,
  parseDuration,
  formatDuration,
  slugify,
  randomId,
  resolveVideoSource,
  isSafeHttpUrl,
  isLocalMediaPath,
  fallbackThumb,
  thumbnailInfo,
  isVerticalVideo,
  extensionOf,
  formatFileSize,
  localMediaPaths,
} from '../utils.js';
import {
  showToast,
  showBusy,
  setButtonBusy,
  avatarHtml,
  emptyState,
} from '../components.js';
import { ensureStudioAuth } from '../studio-auth.js';

const MAX_VIDEO_BYTES = CONFIG.maxVideoUploadMb * 1024 * 1024;
const MAX_IMAGE_BYTES = CONFIG.maxImageUploadMb * 1024 * 1024;
const VIDEO_EXTS = new Set(CONFIG.videoExtensions);
const IMAGE_EXTS = new Set(CONFIG.imageExtensions);

function normalizeImageExt(name) {
  const ext = extensionOf(name);
  return ext === 'jpeg' ? 'jpg' : ext;
}

function makeUniqueId(title, videos) {
  const base = slugify(title, 36) || 'video';
  const existing = new Set((videos || []).map((video) => video.id));
  for (let i = 0; i < 8; i += 1) {
    const candidate = `${base}-${randomId(5)}`;
    if (!existing.has(candidate)) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

function captureVideoFrame(video) {
  try {
    const vw = video.videoWidth || 16;
    const vh = video.videoHeight || 9;
    const vertical = vh > vw;
    const canvas = document.createElement('canvas');
    canvas.width = vertical ? 360 : 640;
    canvas.height = vertical ? 640 : 360;
    const ctx = canvas.getContext('2d');
    if (!ctx) return Promise.resolve(null);
    const srcRatio = vw / vh;
    const dstRatio = canvas.width / canvas.height;
    let sx = 0;
    let sy = 0;
    let sw = vw;
    let sh = vh;
    if (srcRatio > dstRatio) {
      sw = vh * dstRatio;
      sx = (vw - sw) / 2;
    } else {
      sh = vw / dstRatio;
      sy = (vh - sh) / 2;
    }
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    return new Promise((resolve) => {
      try {
        canvas.toBlob((blob) => resolve(blob && blob.size > 0 ? blob : null), 'image/jpeg', 0.82);
      } catch {
        resolve(null);
      }
    });
  } catch {
    return Promise.resolve(null);
  }
}

/** Lê duração e extrai um quadro do vídeo local, sem enviar nada para a rede. */
function inspectVideoFile(file) {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    let settled = false;
    let duration = null;
    let thumbBlob = null;
    let vertical = false;
    let hasDimensions = false;
    let capturing = false;

    const finish = (warning = '') => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        video.removeAttribute('src');
        video.load();
      } catch {
        /* ignora */
      }
      URL.revokeObjectURL(objectUrl);
      resolve({ duration, thumbBlob, warning, vertical, hasDimensions });
    };

    const timer = setTimeout(() => {
      finish('O vídeo demorou para ser analisado; a duração ou a capa podem não ter sido preenchidas.');
    }, 12000);

    const captureAndFinish = async () => {
      if (settled || capturing) return;
      capturing = true;
      try {
        if (video.videoWidth && video.videoHeight) {
          thumbBlob = await captureVideoFrame(video);
        }
      } catch {
        thumbBlob = null;
      }
      finish('');
    };

    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;
    video.addEventListener('error', () => {
      finish('Não foi possível analisar o arquivo neste navegador. O upload continua disponível, mas a duração e a capa automática podem ficar vazias.');
    });
    video.addEventListener('loadedmetadata', () => {
      if (video.videoWidth && video.videoHeight) {
        hasDimensions = true;
        vertical = video.videoHeight > video.videoWidth;
      }
      const rawDuration = Number(video.duration);
      if (Number.isFinite(rawDuration) && rawDuration > 0) {
        duration = Math.round(rawDuration);
      }
      const target = Number.isFinite(rawDuration) && rawDuration > 1.2
        ? Math.min(rawDuration * 0.2, rawDuration - 0.3)
        : 0;
      if (target > 0.05) {
        try {
          video.currentTime = target;
        } catch {
          captureAndFinish();
        }
      } else if (video.readyState >= 2) {
        captureAndFinish();
      } else {
        video.addEventListener('loadeddata', captureAndFinish, { once: true });
      }
    });
    video.addEventListener('seeked', captureAndFinish);
    video.src = objectUrl;
  });
}

function formThumbInitial(video) {
  if (video) return thumbnailInfo(video);
  const fallback = fallbackThumb({ title: 'Seu vídeo', category: '', videoUrl: '' });
  return { src: fallback, fallback };
}

function existingFileNameFromPath(path) {
  const raw = String(path || '');
  const name = raw.split('/').pop() || raw;
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

function backHeader(editing) {
  return `<header class="studio-form-head">
    <a class="back-link" href="/studio">${icon('arrowLeft', { size: 16 })} Voltar ao estúdio</a>
    <div class="eyebrow">${icon(editing ? 'edit' : 'upload', { size: 15 })} ${editing ? 'Editar publicação' : 'Nova publicação'}</div>
    <h1 class="page-title">${editing ? 'Editar vídeo' : 'Publicar novo vídeo'}</h1>
    <p class="page-lead">${editing ? 'Atualize as informações do vídeo. As mudanças entram no ar em até 2 minutos.' : 'Preencha as informações, escolha a origem do vídeo e publique. O site é atualizado automaticamente.'}</p>
  </header>`;
}

function studioFormHtml({ video, content, editing, login }) {
  const editingLocalFile = Boolean(video && isLocalMediaPath(video.videoUrl, 'videos'));
  const initialMode = editingLocalFile ? 'file' : 'link';
  const urlValue = video && initialMode === 'link' ? video.videoUrl : '';
  const initialThumb = formThumbInitial(video);
  const initialDuration = video?.duration ? formatDuration(video.duration) : '';
  const initialVertical = isVerticalVideo(video);
  const titleValue = video?.title || '';
  const descriptionValue = video?.description || '';
  const existingFileName = editingLocalFile ? existingFileNameFromPath(video.videoUrl) : '';

  return `${backHeader(editing)}
  <div class="studio-account-line">${icon('github', { size: 15 })} Publicando como <strong>@${escapeHtml(login || CONFIG.owner)}</strong> em <code>${CONFIG.owner}/${CONFIG.repo}</code></div>
  <form id="videoForm" class="studio-form" novalidate>
    <div class="form-error form-error--form" data-form-error role="alert" hidden></div>
    <div class="studio-form__grid">
      <div class="studio-form__main">
        <section class="form-card" aria-labelledby="infoCardTitle">
          <div class="form-card__head">
            <h2 class="form-card__title" id="infoCardTitle">Informações do vídeo</h2>
            <p class="form-card__sub">Título, descrição e detalhes que aparecem no site.</p>
          </div>
          <div class="field">
            <label for="vTitle">Título <span class="req" aria-hidden="true">*</span></label>
            <input id="vTitle" name="title" type="text" maxlength="120" required autocomplete="off" placeholder="Ex.: Como instalar o add-on Fênix Flix no Kodi" value="${escapeAttr(titleValue)}">
            <div class="field-foot">
              <span class="field-error" data-error-for="title"></span>
              <span class="counter" data-counter-for="title">${titleValue.length}/120</span>
            </div>
          </div>
          <div class="field">
            <label for="vDescription">Descrição</label>
            <textarea id="vDescription" name="description" rows="5" maxlength="3000" placeholder="Conte do que se trata o vídeo, links úteis, créditos...">${escapeHtml(descriptionValue)}</textarea>
            <div class="field-foot">
              <span class="field-error" data-error-for="description"></span>
              <span class="counter" data-counter-for="description">${descriptionValue.length}/3000</span>
            </div>
          </div>
          <div class="field-row">
            <div class="field">
              <label for="vCategory">Categoria <span class="opt">(opcional)</span></label>
              <input id="vCategory" name="category" type="text" list="categoryList" maxlength="40" autocomplete="off" placeholder="Ex.: Tutoriais" value="${escapeAttr(video?.category || '')}">
              <datalist id="categoryList">
                ${CONFIG.categorySuggestions.map((category) => `<option value="${escapeAttr(category)}"></option>`).join('')}
              </datalist>
              <span class="field-hint">Usada para filtrar os vídeos na página Explorar.</span>
            </div>
            <div class="field">
              <label for="vDuration">Duração <span class="opt">(opcional)</span></label>
              <input id="vDuration" name="duration" type="text" inputmode="numeric" maxlength="10" autocomplete="off" placeholder="Ex.: 12:34" value="${escapeAttr(initialDuration)}">
              <div class="field-foot"><span class="field-error" data-error-for="duration"></span></div>
              <span class="field-hint">Preenchida automaticamente ao enviar um arquivo.</span>
            </div>
          </div>
          <div class="field">
            <label for="vTags">Tags <span class="opt">(opcional)</span></label>
            <input id="vTags" name="tags" type="text" maxlength="220" autocomplete="off" placeholder="Ex.: tutorial, kodi, add-on" value="${escapeAttr((video?.tags || []).join(', '))}">
            <span class="field-hint">Separe por vírgula. Cada tag vira um link clicável na página do vídeo.</span>
          </div>
        </section>

        <section class="form-card" aria-labelledby="sourceCardTitle">
          <div class="form-card__head">
            <h2 class="form-card__title" id="sourceCardTitle">Origem do vídeo</h2>
            <p class="form-card__sub">Use um link (recomendado) ou envie um arquivo pequeno para o repositório.</p>
          </div>
          <div class="segmented" role="tablist" aria-label="Origem do vídeo">
            <button type="button" class="segmented__btn" id="tabLink" role="tab" aria-selected="${initialMode === 'link'}" aria-controls="panelLink" data-source-tab="link">${icon('link', { size: 17 })} Link externo</button>
            <button type="button" class="segmented__btn" id="tabFile" role="tab" aria-selected="${initialMode === 'file'}" aria-controls="panelFile" data-source-tab="file">${icon('upload', { size: 17 })} Enviar arquivo</button>
          </div>

          <div class="source-panel" id="panelLink" data-source-panel="link"${initialMode === 'link' ? '' : ' hidden'}>
            <div class="field">
              <label for="vUrl">Link do vídeo <span class="req" aria-hidden="true">*</span></label>
              <input id="vUrl" name="videoUrl" type="url" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://www.youtube.com/watch?v=… ou https://exemplo.com/video.mp4" value="${escapeAttr(urlValue)}" aria-describedby="urlHint">
              <div class="source-status" data-source-status aria-live="polite"></div>
              <p class="field-hint" id="urlHint">Aceitamos YouTube (incluindo Shorts), Vimeo e links diretos terminados em .mp4, .webm, .ogv, .ogg ou .mov.</p>
              <div class="field-foot"><span class="field-error" data-error-for="videoUrl"></span></div>
            </div>
          </div>

          <div class="source-panel" id="panelFile" data-source-panel="file"${initialMode === 'file' ? '' : ' hidden'}>
            ${existingFileName ? `<div class="current-file">
              <span class="current-file__icon" aria-hidden="true">${icon('film', { size: 18 })}</span>
              <div><strong>Arquivo atual no repositório</strong><span>${escapeHtml(existingFileName)}</span></div>
            </div>` : ''}
            <div class="dropzone" id="dropzone" role="button" tabindex="0" aria-label="Selecionar arquivo de vídeo">
              <input type="file" id="vFile" accept="video/mp4,video/webm,video/ogg,video/quicktime,video/x-m4v,.mp4,.m4v,.webm,.ogv,.ogg,.mov" hidden>
              <span class="dropzone__icon" aria-hidden="true">${icon('upload', { size: 26 })}</span>
              <span class="dropzone__title">${existingFileName ? 'Clique ou arraste para substituir o vídeo' : 'Clique ou arraste um arquivo de vídeo aqui'}</span>
              <span class="dropzone__hint">MP4, WebM, OGV ou MOV · máximo ${CONFIG.maxVideoUploadMb} MB</span>
              <span class="dropzone__file" data-file-info hidden></span>
            </div>
            <div class="field-foot"><span class="field-error" data-error-for="videoFile"></span></div>
            <div class="file-status" data-file-status aria-live="polite" hidden></div>
            <p class="field-hint">O arquivo é gravado em <code>media/videos/</code> no repositório do GitHub. Para vídeos longos ou maiores que ${CONFIG.maxVideoUploadMb} MB, use YouTube, Vimeo ou outro link direto na aba <strong>Link externo</strong>.</p>
          </div>

          <label class="check-field" for="vVertical">
            <input id="vVertical" name="vertical" type="checkbox"${initialVertical ? ' checked' : ''}>
            <span class="check-field__box" aria-hidden="true">${icon('check', { size: 14 })}</span>
            <span class="check-field__text">
              <strong>Vídeo vertical (Short)</strong>
              <span>Formato 9:16 para Shorts, Reels e vídeos em pé. Links do YouTube Shorts e arquivos verticais ativam esta opção automaticamente.</span>
            </span>
          </label>
        </section>
      </div>

      <aside class="studio-form__side">
        <section class="form-card preview-card" aria-labelledby="previewCardTitle">
          <h2 class="form-card__title" id="previewCardTitle">Prévia no site</h2>
          <div class="form-preview${initialVertical ? ' is-vertical' : ''}" id="formPreview">
            <div class="form-preview__thumb">
              <img id="thumbPreview" src="${escapeAttr(initialThumb.src)}" data-fallback="${escapeAttr(initialThumb.fallback)}" alt="">
              <span class="form-preview__play" aria-hidden="true">${icon('play', { size: 24 })}</span>
              <span class="duration-badge duration-badge--sm" id="durationPreview"${initialDuration ? '' : ' hidden'}>${escapeHtml(initialDuration)}</span>
            </div>
            <div class="form-preview__body">
              ${avatarHtml(content.channel, { size: 34 })}
              <div class="form-preview__text">
                <div class="form-preview__title" id="titlePreview">${escapeHtml(titleValue || 'Título do vídeo')}</div>
                <div class="form-preview__meta">${escapeHtml(content.channel.name)} · agora</div>
              </div>
            </div>
          </div>
        </section>

        <section class="form-card" aria-labelledby="thumbCardTitle">
          <div class="form-card__head">
            <h2 class="form-card__title" id="thumbCardTitle">Capa do vídeo</h2>
            <p class="form-card__sub">Opcional. Sem capa personalizada, usamos a miniatura automática.</p>
          </div>
          <div class="thumb-edit">
            <div class="thumb-edit__preview${initialVertical ? ' is-vertical' : ''}">
              <img id="thumbEditPreview" src="${escapeAttr(initialThumb.src)}" data-fallback="${escapeAttr(initialThumb.fallback)}" alt="Prévia da capa">
            </div>
            <div class="thumb-edit__actions">
              <button type="button" class="btn btn-soft btn-sm" id="pickThumbBtn">${icon('image', { size: 17 })} Enviar capa</button>
              <button type="button" class="btn btn-ghost btn-sm" id="autoThumbBtn">${icon('sparkles', { size: 17 })} Usar automática</button>
              <input type="file" id="vThumbFile" accept="image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif" hidden>
              <p class="field-hint" data-thumb-hint></p>
              <div class="field-foot"><span class="field-error" data-error-for="thumbnail"></span></div>
            </div>
          </div>
        </section>

        <div class="form-actions-card">
          <button type="submit" class="btn btn-primary btn-lg btn-block" id="submitVideoBtn">
            ${editing ? `${icon('check', { size: 19 })} Salvar alterações` : `${icon('upload', { size: 19 })} Publicar vídeo`}
          </button>
          <a class="btn btn-ghost btn-block" href="/studio">Cancelar</a>
          <p class="form-hint">${editing ? 'As alterações são publicadas em um novo commit no repositório.' : 'O vídeo entra no ar em até 2 minutos após a publicação.'}</p>
        </div>
      </aside>
    </div>
  </form>`;
}

function mountStudioForm({ root, video, editing, token }) {
  const form = root.querySelector('#videoForm');
  if (!form) return;

  const $ = (selector) => root.querySelector(selector);
  const el = {
    title: $('#vTitle'),
    description: $('#vDescription'),
    category: $('#vCategory'),
    duration: $('#vDuration'),
    tags: $('#vTags'),
    url: $('#vUrl'),
    file: $('#vFile'),
    vertical: $('#vVertical'),
    formPreview: $('#formPreview'),
    thumbEditBox: $('.thumb-edit__preview'),
    thumbFile: $('#vThumbFile'),
    dropzone: $('#dropzone'),
    submit: $('#submitVideoBtn'),
    thumbPreview: $('#thumbPreview'),
    thumbEditPreview: $('#thumbEditPreview'),
    titlePreview: $('#titlePreview'),
    durationPreview: $('#durationPreview'),
    thumbHint: $('[data-thumb-hint]'),
    statusBox: $('[data-source-status]'),
    fileInfo: $('[data-file-info]'),
    fileStatus: $('[data-file-status]'),
    formError: $('[data-form-error]'),
  };

  const editingLocalFile = Boolean(video && isLocalMediaPath(video.videoUrl, 'videos'));
  const initialSource = resolveVideoSource(video?.videoUrl || '');
  const initialUrlShort = initialSource.kind === 'youtube' && Boolean(initialSource.short);
  const state = {
    editing: Boolean(editing),
    existingVideo: video || null,
    sourceMode: editingLocalFile ? 'file' : 'link',
    verticalAuto: initialUrlShort && isVerticalVideo(video),
    lastUrlShort: initialUrlShort,
    newFile: null,
    analyzing: false,
    analysisToken: 0,
    existingThumb: video?.thumbnail || '',
    thumbAction: 'keep',
    customThumbFile: null,
    customThumbUrl: '',
    autoThumbBlob: null,
    autoThumbUrl: '',
    newFileWarning: '',
    submitting: false,
  };

  const cleanupUrls = () => {
    if (state.customThumbUrl) URL.revokeObjectURL(state.customThumbUrl);
    if (state.autoThumbUrl) URL.revokeObjectURL(state.autoThumbUrl);
    state.customThumbUrl = '';
    state.autoThumbUrl = '';
  };

  /* ------------------------- erros e status ------------------------- */

  function setFieldError(name, message) {
    const slot = root.querySelector(`[data-error-for="${name}"]`);
    if (slot) slot.textContent = message || '';
    const map = {
      title: el.title,
      description: el.description,
      duration: el.duration,
      videoUrl: el.url,
      videoFile: el.dropzone,
      thumbnail: root.querySelector('#pickThumbBtn'),
    };
    const target = map[name];
    if (target) {
      if (message) target.classList.add('is-invalid');
      else target.classList.remove('is-invalid');
      if (name === 'title' || name === 'duration' || name === 'videoUrl') target.setAttribute('aria-invalid', message ? 'true' : 'false');
    }
  }

  function clearFieldError(name) {
    setFieldError(name, '');
  }

  function clearFieldErrors() {
    ['title', 'description', 'duration', 'videoUrl', 'videoFile', 'thumbnail'].forEach(clearFieldError);
  }

  function showFormError(message) {
    if (!el.formError) return;
    el.formError.innerHTML = `${icon('alert', { size: 18 })}<span>${escapeHtml(message)}</span>`;
    el.formError.hidden = false;
    el.formError.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  function hideFormError() {
    if (el.formError) el.formError.hidden = true;
  }

  function updateCounter(name, max) {
    const input = name === 'title' ? el.title : el.description;
    const counter = root.querySelector(`[data-counter-for="${name}"]`);
    if (counter && input) counter.textContent = `${input.value.length}/${max}`;
  }

  /* --------------------------- capa/prévia -------------------------- */

  function autoFallbackForForm() {
    return fallbackThumb({
      title: el.title.value.trim() || 'Seu vídeo',
      category: el.category.value.trim(),
      videoUrl: '',
      vertical: Boolean(el.vertical?.checked),
    });
  }

  function computeThumb() {
    const fallback = autoFallbackForForm();
    if (state.thumbAction === 'replace' && state.customThumbUrl) {
      return { src: state.customThumbUrl, fallback, label: 'Capa personalizada' };
    }
    if (state.thumbAction === 'keep' && state.existingThumb) {
      return { src: state.existingThumb, fallback, label: 'Capa atual do vídeo' };
    }
    if (state.sourceMode === 'file') {
      if (state.autoThumbUrl) return { src: state.autoThumbUrl, fallback, label: 'Capa gerada a partir do quadro do vídeo' };
      return { src: fallback, fallback, label: 'Capa automática (prévia do vídeo)' };
    }
    const resolved = resolveVideoSource(el.url.value.trim());
    if (resolved.kind === 'youtube') {
      return { src: resolved.thumb, fallback, label: 'Capa automática do YouTube' };
    }
    return { src: fallback, fallback, label: 'Capa automática' };
  }

  function setPreviewImage(img, src, fallback) {
    if (!img) return;
    if (img.dataset.currentSrc !== src) {
      img.dataset.currentSrc = src;
      delete img.dataset.failed;
      img.src = src;
    }
    img.dataset.fallback = fallback;
  }

  function updateThumbPreview() {
    const info = computeThumb();
    setPreviewImage(el.thumbPreview, info.src, info.fallback);
    setPreviewImage(el.thumbEditPreview, info.src, info.fallback);
    if (el.thumbHint) {
      let hint = `${info.label}.`;
      if (state.analyzing && state.sourceMode === 'file') hint = 'Analisando o arquivo para gerar a capa...';
      el.thumbHint.textContent = hint;
    }
  }

  function updateDurationPreview() {
    if (!el.durationPreview) return;
    const raw = el.duration.value.trim();
    const value = raw ? parseDuration(raw) : null;
    if (value) {
      el.durationPreview.textContent = formatDuration(value);
      el.durationPreview.hidden = false;
    } else {
      el.durationPreview.hidden = true;
    }
  }

  function updatePreview() {
    if (el.titlePreview) el.titlePreview.textContent = el.title.value.trim() || 'Título do vídeo';
    const vertical = Boolean(el.vertical?.checked);
    if (el.formPreview) el.formPreview.classList.toggle('is-vertical', vertical);
    if (el.thumbEditBox) el.thumbEditBox.classList.toggle('is-vertical', vertical);
    updateThumbPreview();
    updateDurationPreview();
  }

  /* ------------------------------ URL ------------------------------- */

  function syncVerticalFromUrl() {
    if (!el.vertical) return;
    const resolved = resolveVideoSource(el.url.value.trim());
    const isShort = resolved.kind === 'youtube' && Boolean(resolved.short);
    if (isShort === state.lastUrlShort) return;
    state.lastUrlShort = isShort;
    if (isShort) {
      if (!el.vertical.checked) {
        el.vertical.checked = true;
        state.verticalAuto = true;
      }
    } else if (state.verticalAuto) {
      el.vertical.checked = false;
      state.verticalAuto = false;
    }
  }

  function updateUrlStatus() {
    syncVerticalFromUrl();
    if (!el.statusBox) return;
    const raw = el.url.value.trim();
    el.statusBox.className = 'source-status';
    if (!raw) {
      el.statusBox.innerHTML = '';
      return;
    }
    if (!/^https?:\/\//i.test(raw) || !isSafeHttpUrl(raw)) {
      el.statusBox.classList.add('is-error');
      el.statusBox.innerHTML = `${icon('alert', { size: 15 })}<span>Informe um link completo começando com https://</span>`;
      return;
    }
    const resolved = resolveVideoSource(raw);
    if (resolved.kind === 'youtube' || resolved.kind === 'vimeo' || resolved.kind === 'file') {
      const label = resolved.kind === 'youtube'
        ? (resolved.short
          ? 'YouTube Shorts detectado — vídeo vertical (9:16) com capa automática.'
          : 'YouTube detectado — a capa será preenchida automaticamente.')
        : resolved.kind === 'vimeo'
          ? 'Vimeo detectado.'
          : 'Link direto de vídeo detectado.';
      el.statusBox.classList.add('is-ok');
      el.statusBox.innerHTML = `${icon('checkCircle', { size: 15 })}<span>${label}</span>`;
      return;
    }
    el.statusBox.classList.add('is-error');
    el.statusBox.innerHTML = `${icon('alert', { size: 15 })}<span>Link não reconhecido. Use YouTube, Vimeo ou um link direto .mp4, .webm, .ogv ou .mov.</span>`;
  }

  /* --------------------------- abas de origem ----------------------- */

  function setSourceMode(mode) {
    state.sourceMode = mode === 'file' ? 'file' : 'link';
    root.querySelectorAll('[data-source-tab]').forEach((btn) => {
      btn.setAttribute('aria-selected', String(btn.dataset.sourceTab === state.sourceMode));
    });
    root.querySelectorAll('[data-source-panel]').forEach((panel) => {
      panel.hidden = panel.dataset.sourcePanel !== state.sourceMode;
    });
    clearFieldError('videoUrl');
    clearFieldError('videoFile');
    updatePreview();
  }

  root.querySelectorAll('[data-source-tab]').forEach((btn) => {
    btn.addEventListener('click', () => setSourceMode(btn.dataset.sourceTab));
  });

  /* ---------------------------- arquivo de vídeo -------------------- */

  function updateFileInfo() {
    if (!el.fileInfo) return;
    if (state.newFile) {
      el.fileInfo.hidden = false;
      el.fileInfo.innerHTML = `${icon('film', { size: 16 })}<span>${escapeHtml(state.newFile.name)}</span><span class="dropzone__size">${escapeHtml(formatFileSize(state.newFile.size))}</span>`;
      el.dropzone?.classList.add('has-file');
    } else {
      el.fileInfo.hidden = true;
      el.fileInfo.innerHTML = '';
      el.dropzone?.classList.remove('has-file');
    }
  }

  function updateFileStatus(message, tone = 'info', spinner = false) {
    if (!el.fileStatus) return;
    if (!message) {
      el.fileStatus.hidden = true;
      el.fileStatus.innerHTML = '';
      return;
    }
    el.fileStatus.hidden = false;
    el.fileStatus.className = `file-status is-${tone}`;
    const iconHtml = spinner
      ? '<span class="spinner spinner--sm" aria-hidden="true"></span>'
      : icon(tone === 'ok' ? 'checkCircle' : tone === 'error' ? 'alert' : 'info', { size: 16 });
    el.fileStatus.innerHTML = `${iconHtml}<span>${escapeHtml(message)}</span>`;
  }

  function rejectVideoFile(message) {
    state.analysisToken += 1;
    state.analyzing = false;
    state.newFile = null;
    el.file.value = '';
    updateFileInfo();
    updateFileStatus('', 'info');
    setFieldError('videoFile', message);
    updatePreview();
  }

  async function handleVideoFile(file) {
    if (!file) return;
    const ext = extensionOf(file.name);
    if (!VIDEO_EXTS.has(ext)) {
      rejectVideoFile('Formato não aceito. Use MP4, WebM, OGV ou MOV.');
      return;
    }
    if (file.size <= 0) {
      rejectVideoFile('O arquivo selecionado está vazio.');
      return;
    }
    if (file.size > MAX_VIDEO_BYTES) {
      rejectVideoFile(`Arquivo muito grande (${formatFileSize(file.size)}). O limite é ${CONFIG.maxVideoUploadMb} MB. Para vídeos maiores, use um link externo.`);
      return;
    }

    clearFieldError('videoFile');
    hideFormError();
    state.analysisToken += 1;
    const tokenId = state.analysisToken;
    state.newFile = file;
    state.analyzing = true;
    state.newFileWarning = '';
    state.autoThumbBlob = null;
    if (state.autoThumbUrl) {
      URL.revokeObjectURL(state.autoThumbUrl);
      state.autoThumbUrl = '';
    }
    if (state.existingThumb && state.thumbAction === 'keep') {
      state.thumbAction = 'clear';
    }
    updateFileInfo();
    updateFileStatus('Analisando o vídeo para obter duração e capa...', 'info', true);
    updatePreview();

    const result = await inspectVideoFile(file);
    if (tokenId !== state.analysisToken) return;

    state.analyzing = false;
    if (result.duration) {
      el.duration.value = formatDuration(result.duration);
      clearFieldError('duration');
    }
    if (result.thumbBlob) {
      state.autoThumbBlob = result.thumbBlob;
      state.autoThumbUrl = URL.createObjectURL(result.thumbBlob);
    }
    if (result.hasDimensions && el.vertical) {
      el.vertical.checked = Boolean(result.vertical);
      state.verticalAuto = true;
      updatePreview();
    }
    state.newFileWarning = result.warning || (!result.duration ? 'Não foi possível obter a duração automaticamente. Preencha o campo Duração se quiser exibi-la.' : '');
    if (state.newFileWarning) {
      updateFileStatus(state.newFileWarning, 'warn');
    } else {
      updateFileStatus(result.thumbBlob ? 'Vídeo analisado: duração e capa automática preenchidas.' : 'Vídeo selecionado.', 'ok');
    }
    updatePreview();
  }

  el.file?.addEventListener('click', (event) => event.stopPropagation());
  el.file?.addEventListener('change', () => {
    const file = el.file.files?.[0];
    if (file) handleVideoFile(file);
  });
  el.dropzone?.addEventListener('click', (event) => {
    if (event.target === el.file) return;
    el.file?.click();
  });
  el.dropzone?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      el.file?.click();
    }
  });
  ['dragenter', 'dragover'].forEach((eventName) => {
    el.dropzone?.addEventListener(eventName, (event) => {
      event.preventDefault();
      event.stopPropagation();
      el.dropzone.classList.add('is-dragover');
    });
  });
  ['dragleave', 'dragend'].forEach((eventName) => {
    el.dropzone?.addEventListener(eventName, (event) => {
      event.preventDefault();
      event.stopPropagation();
      el.dropzone.classList.remove('is-dragover');
    });
  });
  el.dropzone?.addEventListener('drop', (event) => {
    event.preventDefault();
    event.stopPropagation();
    el.dropzone.classList.remove('is-dragover');
    const file = event.dataTransfer?.files?.[0];
    if (file) handleVideoFile(file);
  });

  // Evita que soltar um arquivo fora da área de upload faça o navegador abrir o arquivo.
  form.addEventListener('dragover', (event) => {
    if (state.sourceMode === 'file') event.preventDefault();
  });
  form.addEventListener('drop', (event) => {
    if (state.sourceMode === 'file') event.preventDefault();
  });

  /* ------------------------------ capa ------------------------------ */

  root.querySelector('#pickThumbBtn')?.addEventListener('click', () => el.thumbFile?.click());
  el.thumbFile?.addEventListener('change', () => {
    const file = el.thumbFile.files?.[0];
    if (!file) return;
    const ext = extensionOf(file.name);
    if (!IMAGE_EXTS.has(ext)) {
      setFieldError('thumbnail', 'Formato de imagem não aceito. Use JPG, PNG, WebP ou GIF.');
      el.thumbFile.value = '';
      return;
    }
    if (file.size <= 0) {
      setFieldError('thumbnail', 'A imagem selecionada está vazia.');
      el.thumbFile.value = '';
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setFieldError('thumbnail', `Imagem muito grande (${formatFileSize(file.size)}). O limite é ${CONFIG.maxImageUploadMb} MB.`);
      el.thumbFile.value = '';
      return;
    }
    clearFieldError('thumbnail');
    if (state.customThumbUrl) URL.revokeObjectURL(state.customThumbUrl);
    state.customThumbFile = file;
    state.customThumbUrl = URL.createObjectURL(file);
    state.thumbAction = 'replace';
    updatePreview();
  });

  root.querySelector('#autoThumbBtn')?.addEventListener('click', () => {
    state.thumbAction = 'clear';
    state.customThumbFile = null;
    el.thumbFile.value = '';
    if (state.customThumbUrl) {
      URL.revokeObjectURL(state.customThumbUrl);
      state.customThumbUrl = '';
    }
    clearFieldError('thumbnail');
    updatePreview();
  });

  /* --------------------------- campos em tempo real ----------------- */

  el.title.addEventListener('input', () => {
    clearFieldError('title');
    updateCounter('title', 120);
    updatePreview();
  });
  el.description.addEventListener('input', () => {
    clearFieldError('description');
    updateCounter('description', 3000);
  });
  el.category.addEventListener('input', updatePreview);
  el.duration.addEventListener('input', () => {
    clearFieldError('duration');
    updateDurationPreview();
  });
  el.url.addEventListener('input', () => {
    clearFieldError('videoUrl');
    updateUrlStatus();
    updatePreview();
  });
  el.vertical?.addEventListener('change', () => {
    state.verticalAuto = false;
    updatePreview();
  });

  /* ----------------------------- validação -------------------------- */

  function validateForm() {
    clearFieldErrors();
    hideFormError();
    let firstInvalid = null;
    const mark = (input) => {
      if (!firstInvalid) firstInvalid = input;
    };

    const titleRaw = el.title.value.trim();
    const title = cleanText(titleRaw, 120);
    if (!title) {
      setFieldError('title', 'Informe um título para o vídeo.');
      mark(el.title);
    } else if (titleRaw.length > 120) {
      setFieldError('title', 'O título pode ter no máximo 120 caracteres.');
      mark(el.title);
    }

    const durationRaw = el.duration.value.trim();
    let duration = null;
    if (durationRaw) {
      duration = parseDuration(durationRaw);
      if (duration === null) {
        setFieldError('duration', 'Use o formato mm:ss ou hh:mm:ss (ex.: 12:34).');
        mark(el.duration);
      }
    }

    let videoUrl = '';
    if (state.sourceMode === 'link') {
      const rawUrl = el.url.value.trim();
      if (!rawUrl) {
        setFieldError('videoUrl', 'Cole o link do vídeo.');
        mark(el.url);
      } else if (!/^https?:\/\//i.test(rawUrl) || !isSafeHttpUrl(rawUrl)) {
        setFieldError('videoUrl', 'Informe um link completo começando com https://');
        mark(el.url);
      } else {
        const resolved = resolveVideoSource(rawUrl);
        if (resolved.kind !== 'youtube' && resolved.kind !== 'vimeo' && resolved.kind !== 'file') {
          setFieldError('videoUrl', 'Link não reconhecido. Use YouTube, Vimeo ou um link direto .mp4, .webm, .ogv ou .mov.');
          mark(el.url);
        } else {
          videoUrl = rawUrl;
        }
      }
    } else {
      if (state.analyzing) {
        setFieldError('videoFile', 'Aguarde a análise do arquivo terminar.');
        mark(el.dropzone);
      }
      const hasExistingLocal = Boolean(state.editing && state.existingVideo && isLocalMediaPath(state.existingVideo.videoUrl, 'videos'));
      if (!state.newFile && !hasExistingLocal) {
        setFieldError('videoFile', 'Escolha um arquivo de vídeo para enviar.');
        mark(el.dropzone);
      } else if (state.newFile) {
        const ext = extensionOf(state.newFile.name);
        if (!VIDEO_EXTS.has(ext)) {
          setFieldError('videoFile', 'Formato não aceito. Use MP4, WebM, OGV ou MOV.');
          mark(el.dropzone);
        } else if (state.newFile.size > MAX_VIDEO_BYTES) {
          setFieldError('videoFile', `Arquivo muito grande (${formatFileSize(state.newFile.size)}). O limite é ${CONFIG.maxVideoUploadMb} MB.`);
          mark(el.dropzone);
        }
      }
    }

    if (state.thumbAction === 'replace' && !state.customThumbFile) {
      setFieldError('thumbnail', 'Escolha uma imagem de capa ou use a capa automática.');
      mark(root.querySelector('#pickThumbBtn'));
    }

    if (firstInvalid) {
      firstInvalid.scrollIntoView({ block: 'center', behavior: 'smooth' });
      try {
        firstInvalid.focus({ preventScroll: true });
      } catch {
        /* ignora */
      }
      return null;
    }

    return {
      title,
      description: cleanText(el.description.value, 3000, { multiline: true }),
      category: cleanText(el.category.value, 40),
      duration,
      tags: parseTags(el.tags.value),
      videoUrl,
    };
  }

  /* ------------------------------ envio ----------------------------- */

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (state.submitting) return;
    const fields = validateForm();
    if (!fields) return;

    const id = state.editing && state.existingVideo
      ? state.existingVideo.id
      : makeUniqueId(fields.title, store.content.videos);

    const extraFiles = [];
    let finalVideoUrl = fields.videoUrl;
    let finalThumbnail = '';

    if (state.sourceMode === 'file') {
      if (state.newFile) {
        const ext = extensionOf(state.newFile.name);
        const repoPath = `media/videos/${id}.${ext}`;
        extraFiles.push({ path: repoPath, data: state.newFile });
        finalVideoUrl = `/${repoPath}`;
      } else if (state.editing && state.existingVideo) {
        finalVideoUrl = state.existingVideo.videoUrl;
      }
    }

    if (state.thumbAction === 'replace' && state.customThumbFile) {
      const ext = normalizeImageExt(state.customThumbFile.name);
      const repoPath = `media/thumbs/${id}.${ext}`;
      extraFiles.push({ path: repoPath, data: state.customThumbFile });
      finalThumbnail = `/${repoPath}`;
    } else if (state.thumbAction === 'keep' && state.editing && state.existingThumb) {
      finalThumbnail = state.existingThumb;
    } else if (state.sourceMode === 'file' && state.newFile && state.autoThumbBlob) {
      const repoPath = `media/thumbs/${id}.jpg`;
      extraFiles.push({ path: repoPath, data: state.autoThumbBlob });
      finalThumbnail = `/${repoPath}`;
    }

    state.submitting = true;
    setButtonBusy(el.submit, true, state.editing ? 'Salvando...' : 'Publicando...');
    const busy = showBusy(state.newFile ? 'Preparando o envio do vídeo...' : state.editing ? 'Salvando alterações...' : 'Publicando vídeo...');
    let succeeded = false;

    try {
      const result = await mutatePublishedContent(token, (latest) => {
        const index = latest.videos.findIndex((item) => item.id === id);
        if (state.editing && index === -1) {
          throw new Error('Este vídeo não existe mais no catálogo. Ele pode ter sido excluído em outro lugar.');
        }
        if (!state.editing && index !== -1) {
          throw new Error('Já existe um vídeo com este identificador. Tente publicar novamente.');
        }
        const previous = state.editing ? latest.videos[index] : null;
        const nextVideo = {
          id,
          title: fields.title,
          description: fields.description,
          videoUrl: state.sourceMode === 'file' && !state.newFile && previous ? previous.videoUrl : finalVideoUrl,
          thumbnail: finalThumbnail,
          duration: fields.duration,
          category: fields.category,
          tags: fields.tags,
          publishedAt: previous ? previous.publishedAt : new Date().toISOString(),
          vertical: Boolean(el.vertical?.checked),
          demo: previous ? Boolean(previous.demo) : false,
        };
        const videos = state.editing
          ? latest.videos.map((item, i) => (i === index ? nextVideo : item))
          : [nextVideo, ...latest.videos];
        const previousPaths = new Set(previous ? localMediaPaths(previous) : []);
        const nextPaths = new Set(localMediaPaths(nextVideo));
        const removePaths = [...previousPaths].filter((path) => !nextPaths.has(path));
        return { content: { ...latest, videos }, extraFiles, removePaths };
      }, state.editing ? `Atualizar vídeo: ${fields.title}` : `Publicar vídeo: ${fields.title}`);

      succeeded = true;
      setContent(result.content);
      setFlash({
        type: 'success',
        message: state.editing
          ? 'Alterações salvas! O site público pode levar até 2 minutos para atualizar.'
          : 'Vídeo publicado! O site público pode levar até 2 minutos para atualizar.',
      });
      cleanupUrls();
      navigate('/studio');
    } catch (error) {
      showFormError(error?.message || 'Não foi possível publicar o vídeo. Tente novamente.');
    } finally {
      busy.close();
      if (!succeeded) {
        state.submitting = false;
        setButtonBusy(el.submit, false);
      }
    }
  });

  /* ------------------------------ início ---------------------------- */

  setSourceMode(state.sourceMode);
  updateUrlStatus();
  updateFileInfo();
  updateThumbPreview();
  updateDurationPreview();
  updatePreview();
}

export async function renderStudioForm(ctx) {
  const { gate, token, login } = await ensureStudioAuth();
  if (gate) return gate;

  const editing = ctx.route.name === 'studio-edit';
  const video = editing ? store.content.videos.find((item) => item.id === ctx.route.id) : null;

  if (editing && !video) {
    return {
      title: 'Vídeo não encontrado',
      description: 'O vídeo que você tentou editar não existe no catálogo.',
      html: `${backHeader(true)}
        ${emptyState({
          iconName: 'film',
          title: 'Vídeo não encontrado',
          text: 'Ele pode ter sido excluído em outro lugar. Volte ao Estúdio para ver a lista atualizada.',
          actionsHtml: `<a class="btn btn-primary" href="/studio">${icon('arrowLeft', { size: 18 })} Voltar ao Estúdio</a>`,
        })}`,
    };
  }

  return {
    title: editing ? 'Editar vídeo' : 'Novo vídeo',
    description: editing ? 'Edite as informações de um vídeo do Fênix Tube.' : 'Publique um novo vídeo no Fênix Tube.',
    html: studioFormHtml({ video, content: store.content, editing, login }),
    mount(root) {
      mountStudioForm({ root, video, editing, token });
    },
  };
}
