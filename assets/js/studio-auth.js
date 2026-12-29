import { CONFIG } from './config.js';
import { icon } from './icons.js';
import { auth, verifyToken, fetchLatestContent, GitHubError } from './github.js';
import { setContent } from './store.js';
import { navigate, currentUrl } from './router.js';
import { escapeHtml, normalizeContent } from './utils.js';
import { showToast, setButtonBusy } from './components.js';

let verified = { token: null, at: 0, login: null };

export function resetVerifiedSession() {
  verified = { token: null, at: 0, login: null };
}

function rememberVerified(token, login) {
  verified = { token, at: Date.now(), login };
}

function loginHtml(errorMessage = '') {
  return `<section class="login-layout" aria-labelledby="loginTitle">
    <div class="login-aside">
      <div class="login-aside__brand">
        <img src="/favicon.svg" alt="" width="46" height="46">
        <div><strong>Fênix Tube</strong><span>Estúdio de publicação</span></div>
      </div>
      <h1>Seus vídeos,<br>no ar em <span class="text-accent">poucos minutos.</span></h1>
      <p>Conecte sua conta do GitHub uma única vez e publique pelo próprio navegador. O Estúdio salva o catálogo e os arquivos direto no repositório do site.</p>
      <ul class="login-points">
        <li>
          <span class="login-points__icon" aria-hidden="true">${icon('link', { size: 19 })}</span>
          <div><strong>Links ou arquivos</strong><span>YouTube, Vimeo, links diretos ou arquivos de até ${CONFIG.maxVideoUploadMb} MB.</span></div>
        </li>
        <li>
          <span class="login-points__icon" aria-hidden="true">${icon('image', { size: 19 })}</span>
          <div><strong>Capas automáticas</strong><span>O YouTube gera a capa sozinho e arquivos enviados ganham uma prévia do próprio vídeo.</span></div>
        </li>
        <li>
          <span class="login-points__icon" aria-hidden="true">${icon('lock', { size: 19 })}</span>
          <div><strong>Token só neste navegador</strong><span>Nenhum token ou senha é salvo no repositório ou no site.</span></div>
        </li>
      </ul>
    </div>

    <div class="login-card">
      <div class="login-card__head">
        <div class="eyebrow">${icon('lock', { size: 14 })} Acesso do dono do canal</div>
        <h2 id="loginTitle">Conectar ao GitHub</h2>
        <p>Use um token fine-grained com permissão de escrita no repositório <code>${CONFIG.owner}/${CONFIG.repo}</code> do site.</p>
      </div>

      <div class="form-error" data-login-error role="alert"${errorMessage ? '' : ' hidden'}>
        ${icon('alert', { size: 18 })}<span>${escapeHtml(errorMessage)}</span>
      </div>

      <form id="loginForm" novalidate>
        <div class="field">
          <label for="ghToken">Token de acesso pessoal</label>
          <div class="input-with-btn">
            <input id="ghToken" name="token" type="password" placeholder="github_pat_… ou ghp_…" autocomplete="off" autocapitalize="off" spellcheck="false" required aria-describedby="tokenHint">
            <button type="button" class="icon-btn" data-toggle-token aria-label="Mostrar token" title="Mostrar token">${icon('eye', { size: 19 })}</button>
          </div>
          <p class="field-hint" id="tokenHint">O token precisa da permissão <strong>Contents: Read and write</strong> no repositório <code>${CONFIG.owner}/${CONFIG.repo}</code>.</p>
        </div>
        <label class="check">
          <input type="checkbox" id="rememberToken" checked>
          <span>Lembrar neste dispositivo</span>
        </label>
        <button type="submit" class="btn btn-primary btn-lg btn-block" id="loginSubmit">
          ${icon('github', { size: 19 })} Conectar ao GitHub
        </button>
      </form>

      <details class="token-help" open>
        <summary>${icon('info', { size: 16 })} Como criar o token em 1 minuto</summary>
        <ol>
          <li>Abra a página de <a href="${CONFIG.tokenUrl}" target="_blank" rel="noopener noreferrer">criação de token no GitHub ${icon('external', { size: 12 })}</a> logado na sua conta (ex.: <strong>@fenixflix</strong>).</li>
          <li>Em <em>Resource owner</em>, selecione <code>${CONFIG.owner}</code>. Dê um nome como <strong>Fênix Tube Studio</strong> e escolha a validade (ex.: 90 dias ou 1 ano).</li>
          <li>Em <em>Repository access</em>, escolha <strong>Only select repositories</strong> e marque <code>${CONFIG.owner}/${CONFIG.repo}</code>.</li>
          <li>Em <em>Repository permissions</em>, mude <strong>Contents</strong> para <strong>Read and write</strong>.</li>
          <li>Clique em <strong>Generate token</strong>, copie o token e cole no campo acima. Se a organização pedir aprovação do token, aprove-o no GitHub.</li>
        </ol>
      </details>

      <p class="login-foot">${icon('lock', { size: 13 })} O token é enviado somente para <code>api.github.com</code> e fica guardado apenas neste navegador. Para revogar, desconecte ou apague o token no GitHub.</p>
    </div>
  </section>`;
}

function mountLogin(root) {
  const form = root.querySelector('#loginForm');
  if (!form) return;
  const input = form.querySelector('#ghToken');
  const remember = form.querySelector('#rememberToken');
  const submit = form.querySelector('#loginSubmit');
  const errorBox = root.querySelector('[data-login-error]');
  const errorText = errorBox?.querySelector('span');
  const toggle = form.querySelector('[data-toggle-token]');

  const showError = (message) => {
    if (!errorBox || !errorText) return;
    errorText.textContent = message;
    errorBox.hidden = false;
    errorBox.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const hideError = () => {
    if (errorBox) errorBox.hidden = true;
  };

  toggle?.addEventListener('click', () => {
    const showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    toggle.innerHTML = icon(showing ? 'eye' : 'eyeOff', { size: 19 });
    toggle.setAttribute('aria-label', showing ? 'Mostrar token' : 'Ocultar token');
    toggle.setAttribute('title', showing ? 'Mostrar token' : 'Ocultar token');
    input.focus();
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    hideError();
    const token = input.value.trim();
    if (token.length < 20) {
      showError('Cole o token completo do GitHub antes de conectar.');
      input.focus();
      return;
    }
    setButtonBusy(submit, true, 'Validando token...');
    try {
      const info = await verifyToken(token);
      auth.save(token, info.login, remember.checked);
      rememberVerified(token, info.login);
      showToast(`Conectado como @${info.login}.`, 'success');
      navigate(currentUrl(), { replace: true });
    } catch (error) {
      showError(error?.message || 'Não foi possível validar o token. Tente novamente.');
      setButtonBusy(submit, false);
    }
  });
}

/** View de login do Estúdio. */
export function loginView(errorMessage = '') {
  return {
    title: 'Estúdio — Entrar',
    description: 'Conecte sua conta do GitHub para publicar vídeos no Fênix Tube.',
    html: loginHtml(errorMessage),
    mount(root) {
      mountLogin(root);
    },
  };
}

/** View de erro temporário (rede, limite de requisições etc.). */
export function studioErrorView(message) {
  return {
    title: 'Estúdio — Erro',
    description: 'Não foi possível abrir o Estúdio do Fênix Tube.',
    html: `<div class="studio-error">
      <span class="studio-error__icon" aria-hidden="true">${icon('alert', { size: 30 })}</span>
      <h1>Não foi possível abrir o Estúdio</h1>
      <p>${escapeHtml(message)}</p>
      <div class="studio-error__actions">
        <a class="btn btn-primary" href="${escapeHtml(currentUrl())}">${icon('refresh', { size: 18 })} Tentar novamente</a>
        <a class="btn btn-ghost" href="/">${icon('home', { size: 18 })} Voltar ao início</a>
      </div>
    </div>`,
  };
}

const INVALID_TOKEN_PATTERN = /Token do GitHub inválido|não tem permissão de escrita/i;

/**
 * Garante que o Estúdio só seja exibido para um token válido com escrita.
 * Também sincroniza o catálogo com a versão mais recente do repositório.
 *
 * Retorno: { gate: viewDeLoginOuErro | null, token, login }
 */
export async function ensureStudioAuth() {
  const token = auth.token;
  if (!token) return { gate: loginView(), token: null, login: null };

  let login = auth.login || '';
  const now = Date.now();
  if (verified.token === token && now - verified.at < 60000) {
    login = verified.login || login;
  } else {
    try {
      const info = await verifyToken(token);
      login = info.login;
      auth.save(token, login, auth.remember);
      rememberVerified(token, login);
    } catch (error) {
      if (error instanceof GitHubError && (error.status === 401 || (error.status === 403 && INVALID_TOKEN_PATTERN.test(error.message)))) {
        auth.clear();
        resetVerifiedSession();
        return { gate: loginView(error.message), token: null, login: null };
      }
      return { gate: studioErrorView(error?.message || 'Não foi possível validar sua conexão com o GitHub.'), token: null, login: null };
    }
  }

  try {
    const latestRaw = await fetchLatestContent(token);
    setContent(normalizeContent(latestRaw));
  } catch (error) {
    if (error instanceof GitHubError && error.status === 401) {
      auth.clear();
      resetVerifiedSession();
      return { gate: loginView(error.message), token: null, login: null };
    }
    return { gate: studioErrorView(error?.message || 'Não foi possível carregar o conteúdo mais recente do repositório.'), token: null, login: null };
  }

  return { gate: null, token, login };
}
