import { CONFIG } from '../config.js';
import { icon } from '../icons.js';
import { mutatePublishedContent } from '../github.js';
import { store, setContent, setFlash } from '../store.js';
import { navigate } from '../router.js';
import {
  escapeHtml,
  escapeAttr,
  cleanText,
  normalizeHandle,
  isSafeImageUrl,
  avatarSrc,
  bannerSrc,
} from '../utils.js';
import { showBusy, setButtonBusy } from '../components.js';
import { ensureStudioAuth } from '../studio-auth.js';

function channelFormHtml(channel, login) {
  return `<header class="studio-form-head">
      <a class="back-link" href="/studio">${icon('arrowLeft', { size: 16 })} Voltar ao estúdio</a>
      <div class="eyebrow">${icon('user', { size: 15 })} Estúdio</div>
      <h1 class="page-title">Editar canal</h1>
      <p class="page-lead">Personalize o nome, a bio e as imagens que aparecem na página do canal e ao lado dos vídeos.</p>
    </header>
    <div class="studio-account-line">${icon('github', { size: 15 })} Publicando como <strong>@${escapeHtml(login || CONFIG.owner)}</strong> em <code>${CONFIG.owner}/${CONFIG.repo}</code></div>
    <form id="channelForm" class="studio-form" novalidate>
      <div class="form-error form-error--form" data-form-error role="alert" hidden></div>
      <div class="studio-form__grid">
        <div class="studio-form__main">
          <section class="form-card" aria-labelledby="channelCardTitle">
            <div class="form-card__head">
              <h2 class="form-card__title" id="channelCardTitle">Identidade do canal</h2>
              <p class="form-card__sub">Essas informações aparecem no canal, nos cartões de vídeo e na página de assistir.</p>
            </div>
            <div class="field-row">
              <div class="field">
                <label for="chName">Nome do canal <span class="req" aria-hidden="true">*</span></label>
                <input id="chName" type="text" maxlength="80" required autocomplete="off" value="${escapeAttr(channel.name)}" placeholder="Ex.: Fênix Flix">
                <div class="field-foot"><span class="field-error" data-error-for="name"></span></div>
              </div>
              <div class="field">
                <label for="chHandle">@ do canal <span class="opt">(opcional)</span></label>
                <input id="chHandle" type="text" maxlength="30" autocomplete="off" value="${escapeAttr(channel.handle)}" placeholder="@fenixflix">
                <span class="field-hint">Sempre começa com @.</span>
              </div>
            </div>
            <div class="field">
              <label for="chBio">Bio do canal</label>
              <textarea id="chBio" rows="4" maxlength="600" placeholder="Conte em poucas palavras do que se trata o canal...">${escapeHtml(channel.bio)}</textarea>
              <div class="field-foot"><span class="field-error" data-error-for="bio"></span><span class="counter" data-counter-for="bio">${channel.bio.length}/600</span></div>
            </div>
            <div class="field">
              <label for="chAvatar">URL da foto do canal <span class="opt">(opcional)</span></label>
              <input id="chAvatar" type="url" inputmode="url" autocomplete="off" spellcheck="false" value="${escapeAttr(channel.avatar === CONFIG.defaultAvatar ? '' : channel.avatar)}" placeholder="/assets/avatar.jpg ou https://…/avatar.jpg">
              <span class="field-hint">Deixe em branco para usar o emblema padrão do Fênix Tube. Aceita link https:// ou caminho interno do site.</span>
              <div class="field-foot"><span class="field-error" data-error-for="avatar"></span></div>
            </div>
            <div class="field">
              <label for="chBanner">URL da capa do canal <span class="opt">(opcional)</span></label>
              <input id="chBanner" type="url" inputmode="url" autocomplete="off" spellcheck="false" value="${escapeAttr(channel.banner === CONFIG.defaultBanner ? '' : channel.banner)}" placeholder="/assets/banner.jpg ou https://…/banner.jpg">
              <span class="field-hint">Deixe em branco para usar a arte padrão. Recomendado: imagem larga (ex.: 1600 × 400 px). Os links externos do canal ficam em <code>data/content.json</code>, no campo <code>channel.links</code>.</span>
              <div class="field-foot"><span class="field-error" data-error-for="banner"></span></div>
            </div>
          </section>
        </div>

        <aside class="studio-form__side">
          <section class="form-card preview-card" aria-labelledby="channelPreviewTitle">
            <h2 class="form-card__title" id="channelPreviewTitle">Prévia do canal</h2>
            <div class="channel-preview">
              <div class="channel-preview__banner">
                <img id="chBannerPreview" src="${escapeAttr(bannerSrc(channel))}" data-fallback="${escapeAttr(CONFIG.defaultBanner)}" alt="">
              </div>
              <div class="channel-preview__body">
                <div class="channel-preview__avatar">
                  <img id="chAvatarPreview" src="${escapeAttr(avatarSrc(channel))}" data-fallback="${escapeAttr(CONFIG.defaultAvatar)}" alt="">
                </div>
                <strong id="chNamePreview">${escapeHtml(channel.name)}</strong>
                <span id="chHandlePreview">${escapeHtml(channel.handle)}</span>
                <p id="chBioPreview">${escapeHtml(channel.bio)}</p>
              </div>
            </div>
          </section>
          <div class="form-actions-card">
            <button type="submit" class="btn btn-primary btn-lg btn-block" id="saveChannelBtn">${icon('check', { size: 19 })} Salvar canal</button>
            <a class="btn btn-ghost btn-block" href="/studio">Cancelar</a>
            <p class="form-hint">As alterações são publicadas em um novo commit e entram no ar em até 2 minutos.</p>
          </div>
        </aside>
      </div>
    </form>`;
}

function mountChannelForm({ root, token }) {
  const form = root.querySelector('#channelForm');
  if (!form) return;
  const el = {
    name: root.querySelector('#chName'),
    handle: root.querySelector('#chHandle'),
    bio: root.querySelector('#chBio'),
    avatar: root.querySelector('#chAvatar'),
    banner: root.querySelector('#chBanner'),
    avatarPreview: root.querySelector('#chAvatarPreview'),
    bannerPreview: root.querySelector('#chBannerPreview'),
    namePreview: root.querySelector('#chNamePreview'),
    handlePreview: root.querySelector('#chHandlePreview'),
    bioPreview: root.querySelector('#chBioPreview'),
    errorBox: root.querySelector('[data-form-error]'),
    submit: root.querySelector('#saveChannelBtn'),
  };
  let submitting = false;

  const setError = (name, message) => {
    const slot = root.querySelector(`[data-error-for="${name}"]`);
    if (slot) slot.textContent = message || '';
    const inputs = { name: el.name, avatar: el.avatar, banner: el.banner };
    const input = inputs[name];
    if (input) {
      input.classList.toggle('is-invalid', Boolean(message));
      input.setAttribute('aria-invalid', message ? 'true' : 'false');
    }
  };
  const clearErrors = () => {
    ['name', 'bio', 'avatar', 'banner'].forEach((name) => setError(name, ''));
    if (el.errorBox) el.errorBox.hidden = true;
  };
  const showFormError = (message) => {
    if (!el.errorBox) return;
    el.errorBox.innerHTML = `${icon('alert', { size: 18 })}<span>${escapeHtml(message)}</span>`;
    el.errorBox.hidden = false;
    el.errorBox.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };

  const setImg = (img, src) => {
    if (!img) return;
    const safe = isSafeImageUrl(src) ? src : img.dataset.fallback;
    if (img.dataset.currentSrc !== safe) {
      img.dataset.currentSrc = safe;
      delete img.dataset.failed;
      img.src = safe;
    }
  };

  const updatePreview = () => {
    const name = el.name.value.trim() || 'Nome do canal';
    const handle = normalizeHandle(el.handle.value) || '@fenixflix';
    const bio = el.bio.value.trim() || 'A bio do canal aparece aqui.';
    el.namePreview.textContent = name;
    el.handlePreview.textContent = handle;
    el.bioPreview.textContent = bio;
    const counter = root.querySelector('[data-counter-for="bio"]');
    if (counter) counter.textContent = `${el.bio.value.length}/600`;
    setImg(el.avatarPreview, el.avatar.value.trim() || CONFIG.defaultAvatar);
    setImg(el.bannerPreview, el.banner.value.trim() || CONFIG.defaultBanner);
  };

  el.name.addEventListener('input', () => {
    setError('name', '');
    updatePreview();
  });
  el.handle.addEventListener('input', updatePreview);
  el.bio.addEventListener('input', () => {
    setError('bio', '');
    updatePreview();
  });
  el.avatar.addEventListener('input', () => {
    setError('avatar', '');
    updatePreview();
  });
  el.banner.addEventListener('input', () => {
    setError('banner', '');
    updatePreview();
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submitting) return;
    clearErrors();

    const nameRaw = el.name.value.trim();
    let firstInvalid = null;
    if (!nameRaw) {
      setError('name', 'Informe o nome do canal.');
      firstInvalid = el.name;
    } else if (nameRaw.length > 80) {
      setError('name', 'O nome do canal pode ter no máximo 80 caracteres.');
      firstInvalid = el.name;
    }

    const avatarRaw = el.avatar.value.trim();
    const bannerRaw = el.banner.value.trim();
    if (avatarRaw && !isSafeImageUrl(avatarRaw)) {
      setError('avatar', 'Informe um link https:// válido ou um caminho interno começando com /.');
      firstInvalid ||= el.avatar;
    }
    if (bannerRaw && !isSafeImageUrl(bannerRaw)) {
      setError('banner', 'Informe um link https:// válido ou um caminho interno começando com /.');
      firstInvalid ||= el.banner;
    }
    if (firstInvalid) {
      firstInvalid.focus();
      firstInvalid.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }

    const nextChannel = {
      name: cleanText(nameRaw, 80),
      handle: normalizeHandle(el.handle.value) || '@fenixflix',
      bio: cleanText(el.bio.value, 600, { multiline: true }) || store.content.channel.bio,
      avatar: avatarRaw || CONFIG.defaultAvatar,
      banner: bannerRaw || CONFIG.defaultBanner,
    };

    submitting = true;
    setButtonBusy(el.submit, true, 'Salvando...');
    const busy = showBusy('Salvando as informações do canal...');
    let succeeded = false;
    try {
      const result = await mutatePublishedContent(token, (latest) => ({
        content: {
          ...latest,
          channel: {
            ...latest.channel,
            ...nextChannel,
            links: latest.channel.links,
          },
        },
      }), `Atualizar canal: ${nextChannel.name}`);
      succeeded = true;
      setContent(result.content);
      setFlash({ type: 'success', message: 'Canal atualizado! O site público pode levar até 2 minutos para atualizar.' });
      navigate('/studio');
    } catch (error) {
      showFormError(error?.message || 'Não foi possível salvar as informações do canal.');
    } finally {
      busy.close();
      if (!succeeded) {
        submitting = false;
        setButtonBusy(el.submit, false);
      }
    }
  });

  updatePreview();
}

export async function renderStudioChannel() {
  const { gate, token, login } = await ensureStudioAuth();
  if (gate) return gate;

  return {
    title: 'Editar canal',
    description: 'Edite as informações e imagens do canal do Fênix Tube.',
    html: channelFormHtml(store.content.channel, login),
    mount(root) {
      mountChannelForm({ root, token });
    },
  };
}
