import jwt from 'jsonwebtoken';
import { env } from './env.js';

type SendPasswordResetCodeOptions = {
  apiKey?: string;
  fromEmail?: string;
  appName?: string;
};

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Link de descadastro (1 clique) assinado pelo e-mail do destinatário.
export function buildUnsubscribeUrl(email: string, siteUrl?: string) {
  const base = (siteUrl || env.FRONTEND_ORIGIN || 'https://nosigilo.net').replace(/\/$/, '');
  const token = jwt.sign({ email, purpose: 'unsubscribe' }, env.JWT_SECRET);
  return `${base}/api/email/unsubscribe?token=${encodeURIComponent(token)}`;
}

// Rodapé de descadastro — exigido por boas práticas anti-spam/Gmail. Anexado
// automaticamente nos e-mails de marketing a partir do e-mail do destinatário.
function withUnsubscribe(html: string, email: string, siteUrl?: string) {
  if (!email) return html;
  const url = buildUnsubscribeUrl(email, siteUrl);
  const footer = `
    <div style="max-width:560px;margin:14px auto 0;text-align:center;font-family:Arial,sans-serif;">
      <p style="font-size:12px;color:#9aa0a6;line-height:1.5;margin:0;">
        Não quer mais receber estes e-mails?
        <a href="${url}" style="color:#9aa0a6;text-decoration:underline;">Descadastrar com 1 clique</a>.
      </p>
    </div>`;
  return html + footer;
}

export async function sendPasswordResetCodeEmail(
  options: SendPasswordResetCodeOptions,
  payload: { to: string; code: string; userName?: string | null }
) {
  if (!options.apiKey || !options.fromEmail) {
    return { skipped: true as const };
  }

  const appName = options.appName || 'NoSigilo';
  const safeCode = escapeHtml(payload.code);
  const safeName = payload.userName ? escapeHtml(payload.userName) : 'voce';
  const html = `
    <div style="font-family: Arial, sans-serif; background:#fff7fa; padding:24px; color:#2b1720;">
      <div style="max-width:560px; margin:0 auto; background:white; border:1px solid #f4c7d7; border-radius:18px; padding:32px;">
        <h1 style="margin:0 0 12px; font-size:28px; color:#e83e68;">${appName}</h1>
        <p style="font-size:16px; line-height:1.6; margin:0 0 16px;">Oi, ${safeName}. Recebemos um pedido para trocar a sua senha.</p>
        <p style="font-size:16px; line-height:1.6; margin:0 0 20px;">Use este codigo para confirmar a recuperacao:</p>
        <div style="font-size:34px; letter-spacing:8px; font-weight:700; text-align:center; padding:18px; border-radius:14px; background:#fff1f5; color:#c81e58; margin:0 0 20px;">
          ${safeCode}
        </div>
        <p style="font-size:14px; line-height:1.6; margin:0 0 8px; color:#6b4b57;">Esse codigo expira em 15 minutos.</p>
        <p style="font-size:14px; line-height:1.6; margin:0; color:#6b4b57;">Se voce nao pediu essa troca, pode ignorar este e-mail com tranquilidade.</p>
      </div>
    </div>
  `.trim();

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${options.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: options.fromEmail,
      to: [payload.to],
      subject: `${appName}: codigo para trocar sua senha`,
      html,
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`resend_error:${response.status}:${body}`);
  }

  return { skipped: false as const };
}

// ─── E-mail de moderação (banimento, advertência, retorno de denúncia) ────────

type ModerationEmailOptions = { apiKey?: string; fromEmail?: string; appName?: string; siteUrl?: string };

export async function sendModerationEmail(
  options: ModerationEmailOptions,
  payload: { to: string; userName?: string | null; subject: string; heading: string; lines: string[] }
) {
  if (!options.apiKey || !options.fromEmail) {
    return { skipped: true as const };
  }
  const appName = options.appName || 'NoSigilo';
  const safeName = payload.userName ? escapeHtml(String(payload.userName).split(' ')[0]) : '';
  const greeting = safeName ? `Olá, ${safeName}.` : 'Olá.';
  const paragraphs = payload.lines
    .map((l) => `<p style="font-size:15px; line-height:1.7; margin:0 0 14px; color:#3a2630;">${escapeHtml(l)}</p>`)
    .join('');
  const html = `
    <div style="font-family: Arial, sans-serif; background:#fff7fa; padding:24px; color:#2b1720;">
      <div style="max-width:560px; margin:0 auto; background:white; border:1px solid #f4c7d7; border-radius:18px; padding:32px;">
        <h1 style="margin:0 0 16px; font-size:24px; color:#e83e68;">${appName}</h1>
        <h2 style="margin:0 0 14px; font-size:19px; color:#2b1720;">${escapeHtml(payload.heading)}</h2>
        <p style="font-size:15px; line-height:1.7; margin:0 0 14px; color:#3a2630;">${greeting}</p>
        ${paragraphs}
        <p style="font-size:12px; line-height:1.6; margin:22px 0 0; color:#9a7e88;">${appName} — aviso automático da moderação.</p>
      </div>
    </div>
  `.trim();

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${options.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from: options.fromEmail, to: [payload.to], subject: payload.subject, html }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`resend_moderation_error:${response.status}:${body}`);
  }
  return { skipped: false as const };
}

// ─── Re-engagement email ──────────────────────────────────────────────────────

type ReengagementOptions = {
  apiKey?: string;
  fromEmail?: string;
  appName?: string;
  siteUrl?: string;
};

type ReengagementPayload = {
  to: string;
  userName: string;
  stats: {
    visits: number;      // profile visits since last seen
    likes: number;       // likes received since last seen
    messages: number;    // unread messages
    matches: number;     // pending matches/likes
  };
};

export async function sendReengagementEmail(
  options: ReengagementOptions,
  payload: ReengagementPayload
) {
  if (!options.apiKey || !options.fromEmail) {
    return { skipped: true as const };
  }

  const appName = options.appName || 'NoSigilo';
  const siteUrl = (options.siteUrl || 'https://nosigilo.net').replace(/\/$/, '');
  const safeName = escapeHtml(payload.userName.split(' ')[0] || payload.userName);
  const { visits, likes, messages, matches } = payload.stats;

  // Assemble dynamic notification highlights
  const highlights: string[] = [];
  if (visits > 0) highlights.push(`<strong>${visits}</strong> ${visits === 1 ? 'pessoa visitou' : 'pessoas visitaram'} seu perfil`);
  if (likes > 0) highlights.push(`<strong>${likes}</strong> ${likes === 1 ? 'curtida no' : 'curtidas no'} seu perfil`);
  if (messages > 0) highlights.push(`<strong>${messages}</strong> ${messages === 1 ? 'mensagem não lida' : 'mensagens não lidas'} esperando por você`);
  if (matches > 0) highlights.push(`<strong>${matches}</strong> ${matches === 1 ? 'pessoa demonstrou interesse' : 'pessoas demonstraram interesse'} em você`);

  const hasStats = highlights.length > 0;
  const highlightsHtml = hasStats
    ? highlights.map(h => `
        <div style="display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:10px;background:#fff1f5;margin-bottom:8px;">
          <span style="font-size:18px;">💜</span>
          <span style="font-size:15px;color:#2b1720;line-height:1.4;">${h}</span>
        </div>`).join('')
    : `<div style="padding:12px 14px;border-radius:10px;background:#fff1f5;font-size:15px;color:#2b1720;">
         Novos perfis incríveis entraram na plataforma enquanto você esteve fora.
       </div>`;

  // Subject lines — psychologically provocative, high open-rate curiosity triggers
  const subjects = [
    `${safeName}, alguém te olhou e não disse nada... 👀`,
    `Isso aconteceu no seu perfil enquanto você sumiu, ${safeName} 😏`,
    `${safeName}... alguém está esperando. Mas por quanto tempo? ⏳`,
    `Seu perfil atraiu atenção — mas você ainda não viu quem 🔥`,
    `${safeName}, tem coisa guardada pra você no nosigilo.net 💌`,
    `Eles curtiram, mandaram mensagem... e você nem sabe 😮`,
    `Alguém quase desistiu de esperar por você, ${safeName} 💜`,
  ];
  const subject = subjects[Math.floor(Math.random() * subjects.length)];

  const html = `
<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#fff7fa;font-family:Arial,Helvetica,sans-serif;">
  <div style="max-width:580px;margin:0 auto;padding:24px 16px;">

    <!-- Header -->
    <div style="text-align:center;margin-bottom:24px;">
      <a href="${siteUrl}" style="text-decoration:none;">
        <div style="display:inline-block;background:#e83e68;border-radius:16px;padding:10px 22px;">
          <span style="color:white;font-size:20px;font-weight:800;letter-spacing:-0.5px;">nosigilo.net</span>
        </div>
      </a>
    </div>

    <!-- Card -->
    <div style="background:white;border-radius:20px;border:1px solid #f4c7d7;padding:36px 32px;box-shadow:0 4px 24px rgba(232,62,104,0.06);">

      <!-- Greeting -->
      <p style="font-size:22px;font-weight:700;color:#2b1720;margin:0 0 6px;">Oi, ${safeName}! 👀</p>
      <p style="font-size:15px;color:#6b4b57;line-height:1.6;margin:0 0 8px;">
        Enquanto você estava fora, <strong style="color:#e83e68;">alguém ficou de olho no seu perfil</strong> — e não é qualquer um.
      </p>
      <p style="font-size:15px;color:#6b4b57;line-height:1.6;margin:0 0 24px;">
        Essa pessoa ainda não abordou. Mas quanto tempo acha que ela vai esperar?
      </p>

      <!-- Notification highlights -->
      <p style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#c81e58;margin:0 0 12px;">
        🔐 Guardado pra você
      </p>
      <div style="margin-bottom:24px;">
        ${highlightsHtml}
      </div>

      <!-- Urgency block -->
      <div style="background:linear-gradient(135deg,#fff1f5 0%,#fde8ef 100%);border-left:4px solid #e83e68;border-radius:0 10px 10px 0;padding:14px 16px;margin-bottom:20px;">
        <p style="font-size:14px;color:#2b1720;line-height:1.6;margin:0;">
          😬 <strong>Atenção:</strong> perfis que demoram para responder perdem espaço para quem está ativo. Pessoas curiosas no nosigilo.net não ficam esperando muito — elas seguem em frente.
        </p>
      </div>

      <!-- Extra hook -->
      <div style="background:#2b1720;border-radius:12px;padding:16px 20px;margin-bottom:28px;text-align:center;">
        <p style="font-size:15px;color:#fff;line-height:1.7;margin:0;">
          Tem <strong style="color:#f472a0;">gente online agora mesmo</strong> procurando alguém com o seu perfil.<br>
          <span style="font-size:13px;color:#d4a0b5;">Quem chega primeiro, conecta primeiro.</span>
        </p>
      </div>

      <!-- CTA Button -->
      <div style="text-align:center;margin-bottom:20px;">
        <a href="${siteUrl}"
           style="display:inline-block;background:#e83e68;color:white;font-size:18px;font-weight:800;padding:18px 44px;border-radius:14px;text-decoration:none;letter-spacing:-0.2px;box-shadow:0 6px 20px rgba(232,62,104,0.45);">
          Quero ver quem me olhou →
        </a>
      </div>

      <!-- PS urgency -->
      <p style="font-size:13px;color:#9a6b7a;text-align:center;margin:0 0 20px;">
        ⚡ Acesse agora — essas notificações somem se ficarem sem resposta por muito tempo.
      </p>

      <!-- Social proof -->
      <div style="border-top:1px solid #f4c7d7;padding-top:20px;">
        <p style="font-size:13px;color:#9a6b7a;text-align:center;line-height:1.6;margin:0;">
          🔒 <strong>Discreto. Seguro. Real.</strong><br>
          Mais de 600 perfis verificados conectando agora mesmo em <strong>nosigilo.net</strong>
        </p>
      </div>
    </div>

    <!-- Footer -->
    <div style="text-align:center;margin-top:20px;">
      <p style="font-size:12px;color:#b08090;line-height:1.6;margin:0;">
        Você está recebendo este e-mail porque tem uma conta no nosigilo.net.<br>
        <a href="${siteUrl}" style="color:#e83e68;text-decoration:none;">nosigilo.net</a>
      </p>
    </div>

  </div>
</body>
</html>`.trim();

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${options.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: options.fromEmail,
      to: [payload.to],
      subject,
      html: withUnsubscribe(html, payload.to),
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`resend_error:${response.status}:${body}`);
  }

  return { skipped: false as const };
}

// ─── Weekend Engagement Email (sexta e sábado à noite) ────────────────────────
// E-mail automático de fim de semana. Rotaciona entre alguns temas para incentivar
// o usuário a se exibir, conferir reações, ver o que perdeu ou puxar conversa.
export async function sendWeekendEngagementEmail(
  options: { apiKey?: string; fromEmail?: string; appName?: string; siteUrl?: string },
  payload: { to: string; userName: string }
) {
  if (!options.apiKey || !options.fromEmail) {
    return { skipped: true as const };
  }

  const appName = options.appName || 'NoSigilo';
  const siteUrl = (options.siteUrl || 'https://nosigilo.net').replace(/\/$/, '');
  const safeName = escapeHtml((payload.userName || 'você').split(' ')[0] || payload.userName || 'você');

  type Variant = { subject: string; emoji: string; headline: string; body: string; ctaLabel: string; ctaPath: string; second?: { label: string; path: string } };
  // Sai sexta às 20h para quem sumiu: chama para A Casa, que abre às 22h
  // (evento com hora marcada puxa mais do que convite genérico — 18/10/2026).
  const variants: Variant[] = [
    {
      subject: `🔥 ${safeName}, hoje às 22h tem A Casa no ${appName}`,
      emoji: '🔥',
      headline: 'Hoje às 22h a Casa abre 😈',
      body: 'A Casa: a boate virtual dos casais liberais do NoSigilo, ao vivo e só para a comunidade. Salas com casais, mulheres e singles, a Lola puxando brincadeiras bem quentes, música e cabine a dois. Até 1h da manhã. Chama seu par!',
      ctaLabel: 'Reservar meu lugar →',
      ctaPath: '/acasa?reservar=1',
      second: { label: 'Ver quem está perto', path: '/search' },
    },
    {
      subject: `🍸 ${safeName}, a festa de sexta é na Casa (22h)`,
      emoji: '🍸',
      headline: 'Sexta Liberal começa às 22h',
      body: 'Na Casa, a boate virtual dos casais liberais do NoSigilo, tem eu nunca, verdade ou desafio e match às cegas com gente da comunidade, tudo ao vivo. Quem curtir a vibe vai pra cabine a dois. Discreto e só com quem você aceitar.',
      ctaLabel: 'Entrar na Casa às 22h →',
      ctaPath: '/acasa?reservar=1',
      second: { label: 'Abrir o Match', path: '/match' },
    },
    {
      subject: `💋 ${safeName}, sentimos sua falta: hoje tem Casa às 22h`,
      emoji: '💋',
      headline: 'Volta pra noite de hoje?',
      body: 'Enquanto você esteve fora, a comunidade ganhou A Casa: a boate virtual dos casais liberais do NoSigilo, que abre sexta (22h à 1h) e sábado (22h às 2h). Entra, dá uma espiada e sinta o clima 🔥',
      ctaLabel: 'Espiar A Casa →',
      ctaPath: '/acasa?reservar=1',
      second: { label: 'Ver as novidades do feed', path: '/feed' },
    },
    {
      subject: `😈 ${safeName}, o Quarto Cuckold abre às 22h`,
      emoji: '😈',
      headline: 'Tem sala muito quente hoje',
      body: 'Na Casa, a boate virtual dos casais liberais do NoSigilo, tem Salão Principal, Quarto Cuckold e Suruba: escolha a sua, entre nas brincadeiras e chame quem você quiser pra cabine. Hoje, a partir das 22h.',
      ctaLabel: 'Ver as salas da Casa →',
      ctaPath: '/acasa?reservar=1',
      second: { label: 'Abrir o Chat', path: '/chat' },
    },
  ];
  const v = variants[Math.floor(Math.random() * variants.length)];

  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"></head><body style="margin:0;padding:0;background:#1a0f14;font-family:Arial,sans-serif;">
<div style="max-width:580px;margin:0 auto;padding:24px 16px;">
  <div style="text-align:center;margin-bottom:24px;">
    <a href="${siteUrl}" style="text-decoration:none;">
      <div style="display:inline-block;background:#e83e68;border-radius:16px;padding:10px 22px;">
        <span style="color:white;font-size:20px;font-weight:800;">${appName}</span>
      </div>
    </a>
  </div>
  <div style="background:#25141b;border-radius:20px;border:1px solid #4a2230;padding:36px 32px;">
    <div style="text-align:center;margin-bottom:20px;">
      <div style="font-size:48px;margin-bottom:8px;">${v.emoji}</div>
      <h1 style="margin:0 0 6px;font-size:24px;font-weight:800;color:#ffffff;">${v.headline}</h1>
      <p style="font-size:14px;color:#c99aab;margin:0;">Oi, ${safeName}! Hoje é sexta no ${appName} 🌙</p>
    </div>

    <p style="font-size:16px;line-height:1.6;color:#e8d3db;margin:0 0 24px;text-align:center;">
      ${v.body}
    </p>

    <div style="text-align:center;margin-bottom:16px;">
      <a href="${siteUrl}${v.ctaPath}" style="display:inline-block;background:linear-gradient(135deg,#e83e68,#c0264a);color:white;font-size:17px;font-weight:800;padding:17px 40px;border-radius:14px;text-decoration:none;box-shadow:0 6px 20px rgba(232,62,104,0.4);">
        ${v.ctaLabel}
      </a>
    </div>
    ${v.second ? `
    <div style="text-align:center;margin-bottom:8px;">
      <a href="${siteUrl}${v.second.path}" style="display:inline-block;color:#e8a7bb;font-size:14px;font-weight:600;text-decoration:none;">
        ${v.second.label} →
      </a>
    </div>` : ''}

    <p style="font-size:12px;color:#9a6b7a;text-align:center;margin:20px 0 0;">
      🔒 Discreto, seguro e real. Sua diversão, do seu jeito.
    </p>
  </div>

  <div style="text-align:center;margin-top:20px;">
    <p style="font-size:12px;color:#7a5462;line-height:1.6;margin:0;">
      Você recebe este e-mail por ter conta no ${appName.toLowerCase()}.<br>
      <a href="${siteUrl}" style="color:#e83e68;text-decoration:none;">${appName.toLowerCase()}</a>
    </p>
  </div>
</div>
</body></html>`.trim();

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${options.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: options.fromEmail, to: [payload.to], subject: v.subject, html: withUnsubscribe(html, payload.to) }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`resend_weekend_error:${response.status}:${body}`);
  }
  return { skipped: false as const };
}

// ─── Weekly Summary Email ─────────────────────────────────────────────────────

export type WeeklySummaryOptions = {
  apiKey?: string;
  fromEmail?: string;
  appName?: string;
  siteUrl?: string;
};

export type WeeklySummaryPayload = {
  to: string;
  userName: string;
  stats: {
    profileVisits: number;
    likesReceived: number;
    newInCity: number;
    activeInCity: number;
    unreadMessages: number;
  };
};

export async function sendWeeklySummaryEmail(
  options: WeeklySummaryOptions,
  payload: WeeklySummaryPayload
) {
  if (!options.apiKey || !options.fromEmail) return { skipped: true as const };

  const appName = options.appName || 'NoSigilo';
  const siteUrl = (options.siteUrl || 'https://nosigilo.net').replace(/\/$/, '');
  const safeName = (payload.userName.split(' ')[0] || payload.userName).replace(/[<>&"']/g, (c) => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]||c));
  const { profileVisits, likesReceived, newInCity, activeInCity, unreadMessages } = payload.stats;

  const rows: {icon:string;text:string}[] = [];
  if (profileVisits > 0)  rows.push({ icon: '👁️', text: `<strong>${profileVisits}</strong> ${profileVisits === 1 ? 'pessoa visitou' : 'pessoas visitaram'} seu perfil` });
  if (likesReceived > 0)  rows.push({ icon: '❤️', text: `<strong>${likesReceived}</strong> curtida${likesReceived > 1 ? 's' : ''} no seu perfil` });
  if (unreadMessages > 0) rows.push({ icon: '💬', text: `<strong>${unreadMessages}</strong> mensagem${unreadMessages > 1 ? 'ns' : ''} sem resposta` });
  if (newInCity > 0)      rows.push({ icon: '🆕', text: `<strong>${newInCity}</strong> novo${newInCity > 1 ? 's' : ''} perfil${newInCity > 1 ? 's' : ''} na sua região` });
  if (activeInCity > 0)   rows.push({ icon: '🔥', text: `<strong>${activeInCity}</strong> usuário${activeInCity > 1 ? 's' : ''} ativo${activeInCity > 1 ? 's' : ''} perto de você` });

  const statsHtml = rows.length > 0
    ? rows.map(r => `<div style="display:flex;align-items:center;gap:12px;padding:12px 16px;border-radius:12px;background:#fff1f5;margin-bottom:8px;"><span style="font-size:20px;width:28px;text-align:center;">${r.icon}</span><span style="font-size:15px;color:#2b1720;line-height:1.5;">${r.text}</span></div>`).join('')
    : `<div style="padding:14px;border-radius:12px;background:#fff1f5;font-size:15px;color:#6b4b57;text-align:center;">Novos perfis incríveis entraram esta semana. Confira quem está online.</div>`;

  const subjects = [
    `${safeName}, o que rolou na sua ausência vai te surpreender 😏`,
    `Tem alguém de olho em você no nosigilo.net, ${safeName} 👀`,
    `${safeName}... eles agiram. E você ainda não sabe 🔥`,
    `Seu resumo chegou — e tem coisa boa te esperando, ${safeName} 💌`,
    `${safeName}, 7 dias de ausência. Veja o que ficou guardado pra você ⏳`,
  ];
  const subject = subjects[Math.floor(Math.random() * subjects.length)];

  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"></head><body style="margin:0;padding:0;background:#fff7fa;font-family:Arial,sans-serif;"><div style="max-width:580px;margin:0 auto;padding:24px 16px;"><div style="text-align:center;margin-bottom:24px;"><a href="${siteUrl}" style="text-decoration:none;"><div style="display:inline-block;background:#e83e68;border-radius:16px;padding:10px 22px;"><span style="color:white;font-size:20px;font-weight:800;">nosigilo.net</span></div></a></div><div style="background:white;border-radius:20px;border:1px solid #f4c7d7;padding:36px 32px;"><p style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#c81e58;margin:0 0 8px;">📅 Resumo Semanal</p><p style="font-size:22px;font-weight:700;color:#2b1720;margin:0 0 6px;">Oi, ${safeName}! 👋</p><p style="font-size:15px;color:#6b4b57;line-height:1.6;margin:0 0 24px;">O que aconteceu no seu perfil nos <strong>últimos 7 dias</strong>:</p><div style="margin-bottom:24px;">${statsHtml}</div><div style="text-align:center;margin-bottom:24px;"><a href="${siteUrl}" style="display:inline-block;background:#e83e68;color:white;font-size:17px;font-weight:700;padding:16px 40px;border-radius:14px;text-decoration:none;">Ver em nosigilo.net →</a></div><div style="border-top:1px solid #f4c7d7;padding-top:16px;text-align:center;"><p style="font-size:12px;color:#b08090;margin:0;">Você recebe este e-mail por ter conta no nosigilo.net.<br><a href="${siteUrl}" style="color:#e83e68;text-decoration:none;">nosigilo.net</a></p></div></div></div></body></html>`;

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${options.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: options.fromEmail, to: [payload.to], subject, html: withUnsubscribe(html, payload.to) }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`resend_weekly_error:${response.status}:${body}`);
  }
  return { skipped: false as const };
}

// ─── Promoter Campaign Email ─────────────────────────────────────────────────
export async function sendPromoterCampaignEmail(
  options: { apiKey?: string; fromEmail?: string; appName?: string; siteUrl?: string },
  payload: { to: string; userName?: string | null }
) {
  if (!options.apiKey || !options.fromEmail) {
    return { skipped: true as const };
  }

  const appName = options.appName || 'NoSigilo';
  const siteUrl = options.siteUrl || 'https://nosigilo.net';
  const safeName = payload.userName ? escapeHtml(payload.userName) : 'você';
  const promoterUrl = `${siteUrl}/ganhe`;

  const subjects = [
    `💰 Ganhe até R$1.980/mês indicando a plataforma — 100% grátis`,
    `💰 ${safeName}, ganhe até R$1.980 todo mês sem investir nada`,
    `💸 Renda extra recorrente: R$1,98 por assinatura confirmada`,
    `🚀 Ganhe até R$1.980/mês divulgando o ${appName} — grátis para participar`,
    `🔥 Até R$1.980 todo mês no Pix — veja como no ${appName}`,
  ];
  const subject = subjects[Math.floor(Math.random() * subjects.length)];

  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"></head><body style="margin:0;padding:0;background:#f0fdf4;font-family:Arial,sans-serif;">
<div style="max-width:580px;margin:0 auto;padding:24px 16px;">
  <div style="text-align:center;margin-bottom:24px;">
    <a href="${siteUrl}" style="text-decoration:none;">
      <div style="display:inline-block;background:#e83e68;border-radius:16px;padding:10px 22px;">
        <span style="color:white;font-size:20px;font-weight:800;">${appName}</span>
      </div>
    </a>
  </div>
  <div style="background:white;border-radius:20px;border:1px solid #bbf7d0;padding:36px 32px;">
    <div style="text-align:center;margin-bottom:24px;">
      <div style="font-size:48px;margin-bottom:8px;">💰</div>
      <h1 style="margin:0 0 8px;font-size:24px;font-weight:800;color:#15803d;">Ganhe dinheiro divulgando o ${appName}!</h1>
      <p style="font-size:15px;color:#4b5563;margin:0;">Oi, ${safeName}! Temos uma novidade incrível para você.</p>
    </div>

    <p style="font-size:16px;line-height:1.6;color:#1f2937;margin:0 0 20px;">
      Agora você pode <strong>ganhar renda extra todo mês</strong> simplesmente indicando pessoas para o ${appName}.
      Cada assinatura confirmada que vier pelo seu link gera <strong style="color:#15803d;">R$1,98 de comissão</strong> direto no seu Pix.
    </p>

    <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:14px;padding:20px;margin:0 0 24px;">
      <p style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#15803d;margin:0 0 12px;">✨ Como funciona</p>
      <div style="display:flex;flex-direction:column;gap:10px;">
        <div style="display:flex;align-items:center;gap:12px;font-size:14px;color:#1f2937;">
          <span style="background:#15803d;color:white;border-radius:50%;width:24px;height:24px;display:inline-flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;flex-shrink:0;">1</span>
          <span>Cadastre-se como promotor e pegue seu link exclusivo</span>
        </div>
        <div style="display:flex;align-items:center;gap:12px;font-size:14px;color:#1f2937;">
          <span style="background:#15803d;color:white;border-radius:50%;width:24px;height:24px;display:inline-flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;flex-shrink:0;">2</span>
          <span>Compartilhe nas redes sociais, grupos e com amigos</span>
        </div>
        <div style="display:flex;align-items:center;gap:12px;font-size:14px;color:#1f2937;">
          <span style="background:#15803d;color:white;border-radius:50%;width:24px;height:24px;display:inline-flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;flex-shrink:0;">3</span>
          <span>Receba <strong>R$1,98 por assinatura</strong> confirmada, direto no seu Pix</span>
        </div>
      </div>
    </div>

    <div style="display:flex;gap:12px;margin:0 0 16px;flex-wrap:wrap;">
      <div style="flex:1;min-width:140px;background:#fef9c3;border-radius:12px;padding:16px;text-align:center;border:1px solid #fde047;">
        <p style="font-size:22px;font-weight:800;color:#854d0e;margin:0;">20%</p>
        <p style="font-size:12px;color:#713f12;margin:4px 0 0;">de comissão</p>
      </div>
      <div style="flex:1;min-width:140px;background:#dcfce7;border-radius:12px;padding:16px;text-align:center;border:1px solid #86efac;">
        <p style="font-size:22px;font-weight:800;color:#15803d;margin:0;">R$0</p>
        <p style="font-size:12px;color:#166534;margin:4px 0 0;">para começar</p>
      </div>
      <div style="flex:1;min-width:140px;background:#e0f2fe;border-radius:12px;padding:16px;text-align:center;border:1px solid #7dd3fc;">
        <p style="font-size:22px;font-weight:800;color:#0369a1;margin:0;">Pix</p>
        <p style="font-size:12px;color:#075985;margin:4px 0 0;">ao acumular R$10</p>
      </div>
    </div>

    <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:12px;padding:12px 16px;margin:0 0 24px;">
      <p style="font-size:13px;color:#4b5563;margin:0;">💡 O pagamento via Pix é feito assim que suas comissões acumuladas somarem <strong>R$10,00</strong> — sem valor mínimo pra começar a indicar e ganhar.</p>
    </div>

    <div style="text-align:center;margin-bottom:24px;">
      <a href="${promoterUrl}" style="display:inline-block;background:linear-gradient(135deg,#16a34a,#15803d);color:white;font-size:17px;font-weight:700;padding:18px 44px;border-radius:14px;text-decoration:none;">
        💰 Quero ser promotor agora →
      </a>
      <p style="font-size:12px;color:#6b7280;margin-top:10px;">Gratuito. Sem investimento. Comece hoje.</p>
    </div>

    <div style="border-top:1px solid #e5e7eb;padding-top:16px;text-align:center;">
      <p style="font-size:12px;color:#9ca3af;margin:0;">Você recebe este e-mail por ter conta no ${appName}.<br>
      <a href="${siteUrl}" style="color:#e83e68;text-decoration:none;">${appName.toLowerCase()}</a></p>
    </div>
  </div>
</div>
</body></html>`.trim();

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${options.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: options.fromEmail, to: [payload.to], subject, html: withUnsubscribe(html, payload.to) }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`resend_promoter_campaign_error:${response.status}:${body}`);
  }
  return { skipped: false as const };
}

// ─── Promoter Incentive Email (para quem JÁ é promotor — reforça o engajamento) ──
export async function sendPromoterIncentiveEmail(
  options: { apiKey?: string; fromEmail?: string; appName?: string; siteUrl?: string },
  payload: {
    to: string;
    promoterName: string;
    totalReferred: number;
    totalEarnedCents: number;
    /** Link de convite ATIVO do promotor (status 'created'), se existir. Quando
     *  ausente (promotor ainda não gerou nenhum), o CTA cai no painel de sempre. */
    inviteUrl?: string | null;
  }
) {
  if (!options.apiKey || !options.fromEmail) {
    return { skipped: true as const };
  }

  const appName = options.appName || 'NoSigilo';
  const siteUrl = (options.siteUrl || 'https://nosigilo.net').replace(/\/$/, '');
  const dashboardUrl = `${siteUrl}/promoter`;
  const inviteUrl = payload.inviteUrl ? escapeHtml(payload.inviteUrl) : null;
  const ctaUrl = inviteUrl || dashboardUrl;
  const safeName = escapeHtml(payload.promoterName.split(' ')[0] || payload.promoterName);
  const earnedBRL = (payload.totalEarnedCents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const hasHistory = payload.totalReferred > 0;

  const subjects = hasHistory
    ? [
        `🚀 ${safeName}, você já ganhou ${earnedBRL} — continue indicando!`,
        `💰 Faltam poucos passos para o próximo Pix, ${safeName}`,
        `🔥 Seu link já rendeu ${payload.totalReferred} assinatura(s) — bora fazer mais?`,
      ]
    : [
        `💰 ${safeName}, seu link de promotor está esperando a primeira indicação`,
        `🚀 Ainda não ganhou sua primeira comissão? Vamos mudar isso, ${safeName}`,
        `👋 ${safeName}, compartilhe seu link e comece a ganhar hoje`,
      ];
  const subject = subjects[Math.floor(Math.random() * subjects.length)];

  const statsHtml = hasHistory
    ? `
    <div style="display:flex;gap:12px;margin:0 0 24px;flex-wrap:wrap;">
      <div style="flex:1;min-width:140px;background:#dcfce7;border-radius:12px;padding:16px;text-align:center;border:1px solid #86efac;">
        <p style="font-size:22px;font-weight:800;color:#15803d;margin:0;">${payload.totalReferred}</p>
        <p style="font-size:12px;color:#166534;margin:4px 0 0;">assinatura(s) indicada(s)</p>
      </div>
      <div style="flex:1;min-width:140px;background:#fef9c3;border-radius:12px;padding:16px;text-align:center;border:1px solid #fde047;">
        <p style="font-size:22px;font-weight:800;color:#854d0e;margin:0;">${earnedBRL}</p>
        <p style="font-size:12px;color:#713f12;margin:4px 0 0;">já ganho no total</p>
      </div>
    </div>`
    : `
    <div style="background:#fef9c3;border:1px solid #fde047;border-radius:14px;padding:16px 20px;margin:0 0 24px;text-align:center;">
      <p style="font-size:14px;color:#713f12;margin:0;">Você ainda não teve nenhuma indicação confirmada — mas seu link já está pronto e cada assinatura vale <strong>R$1,98 recorrente</strong>.</p>
    </div>`;

  const minPayoutNotice = `
    <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:12px;padding:12px 16px;margin:0 0 24px;">
      <p style="font-size:13px;color:#4b5563;margin:0;">💰 O pagamento via Pix é feito assim que suas comissões acumuladas somarem <strong>R$10,00</strong>.</p>
    </div>`;

  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"></head><body style="margin:0;padding:0;background:#f0fdf4;font-family:Arial,sans-serif;">
<div style="max-width:580px;margin:0 auto;padding:24px 16px;">
  <div style="text-align:center;margin-bottom:24px;">
    <a href="${siteUrl}" style="text-decoration:none;">
      <div style="display:inline-block;background:#e83e68;border-radius:16px;padding:10px 22px;">
        <span style="color:white;font-size:20px;font-weight:800;">${appName}</span>
      </div>
    </a>
  </div>
  <div style="background:white;border-radius:20px;border:1px solid #bbf7d0;padding:36px 32px;">
    <div style="text-align:center;margin-bottom:24px;">
      <div style="font-size:48px;margin-bottom:8px;">${hasHistory ? '🚀' : '👋'}</div>
      <h1 style="margin:0 0 8px;font-size:24px;font-weight:800;color:#15803d;">
        ${hasHistory ? `Continue ganhando, ${safeName}!` : `Vamos começar, ${safeName}?`}
      </h1>
      <p style="font-size:15px;color:#4b5563;margin:0;">
        ${hasHistory
          ? 'Seu link de promotor já está gerando resultado. Compartilhar mais é o caminho mais rápido para o próximo Pix.'
          : 'Seu link de promotor já está ativo — falta só compartilhar para começar a receber comissões todo mês.'}
      </p>
    </div>

    ${statsHtml}

    ${inviteUrl ? `
    <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:14px;padding:16px 20px;margin:0 0 24px;">
      <p style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#6b7280;margin:0 0 8px;">Seu link de convite</p>
      <p style="font-size:14px;color:#15803d;margin:0;word-break:break-all;"><a href="${inviteUrl}" style="color:#15803d;text-decoration:none;">${inviteUrl}</a></p>
    </div>` : ''}

    <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:14px;padding:20px;margin:0 0 24px;">
      <p style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#15803d;margin:0 0 12px;">💡 Ideias rápidas para indicar hoje</p>
      <div style="display:flex;flex-direction:column;gap:10px;">
        <div style="display:flex;align-items:center;gap:12px;font-size:14px;color:#1f2937;">
          <span style="background:#15803d;color:white;border-radius:50%;width:24px;height:24px;display:inline-flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;flex-shrink:0;">1</span>
          <span>Poste seu link nos stories e grupos de WhatsApp/Telegram</span>
        </div>
        <div style="display:flex;align-items:center;gap:12px;font-size:14px;color:#1f2937;">
          <span style="background:#15803d;color:white;border-radius:50%;width:24px;height:24px;display:inline-flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;flex-shrink:0;">2</span>
          <span>Comente em fóruns e comunidades do meio liberal</span>
        </div>
        <div style="display:flex;align-items:center;gap:12px;font-size:14px;color:#1f2937;">
          <span style="background:#15803d;color:white;border-radius:50%;width:24px;height:24px;display:inline-flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;flex-shrink:0;">3</span>
          <span>Receba <strong>R$1,98 por assinatura</strong> confirmada, direto no seu Pix</span>
        </div>
      </div>
    </div>

    ${minPayoutNotice}

    <div style="text-align:center;margin-bottom:24px;">
      <a href="${ctaUrl}" style="display:inline-block;background:linear-gradient(135deg,#16a34a,#15803d);color:white;font-size:17px;font-weight:700;padding:18px 44px;border-radius:14px;text-decoration:none;">
        🔗 Ver meu link e indicar agora →
      </a>
      <p style="font-size:12px;color:#6b7280;margin-top:10px;">
        ${inviteUrl ? 'Copie o link acima e compartilhe, ou toque no botão para abri-lo.' : 'Acesse seu painel de promotor para gerar seu link e compartilhar.'}
      </p>
    </div>

    <div style="border-top:1px solid #e5e7eb;padding-top:16px;text-align:center;">
      <p style="font-size:12px;color:#9ca3af;margin:0;">Você recebe este e-mail por ser promotor(a) ativo(a) no ${appName}.<br>
      <a href="${siteUrl}" style="color:#e83e68;text-decoration:none;">${appName.toLowerCase()}</a></p>
    </div>
  </div>
</div>
</body></html>`.trim();

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${options.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: options.fromEmail, to: [payload.to], subject, html: withUnsubscribe(html, payload.to) }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`resend_promoter_incentive_error:${response.status}:${body}`);
  }
  return { skipped: false as const };
}

// ─── Promoter Rules Notice Email (comunicado unico sobre o pagamento) ────────
//
// Enviado uma vez para todos os promotores ativos. Existe por dois motivos:
//
//   1. O minimo de R$ 10,00 acumulado entrou em 16/08/2026 (c9be211). Quem ja
//      era promotor antes aceitou os termos quando o Pix nao tinha minimo, e
//      os unicos avisos da mudanca eram o painel (so quem abre) e e-mails que
//      dependem de clique manual no admin. Nao ha registro de que chegaram.
//   2. Em 12-13/09/2026 descobrimos que renovacao nao gerava comissao — nem a
//      da Stripe, que nem avisava o NoSigilo do pagamento. Foi corrigido e o
//      retroativo foi creditado. O promotor merece saber das duas coisas pela
//      gente, e nao descobrindo um saldo que mudou sozinho.
//
// O texto e personalizado com o saldo atual e, quando houver, o valor
// creditado de retroativo — um comunicado generico sobre "regras" seria lido
// como aviso de corte; com o numero dele fica claro que e sobre o dinheiro dele.
export async function sendPromoterRulesNoticeEmail(
  options: { apiKey?: string; fromEmail?: string; appName?: string; siteUrl?: string },
  payload: {
    to: string;
    promoterName: string;
    /** pending + approved: o que o promotor enxerga como "meu saldo". */
    saldoCents: number;
    /** Parte aprovada do saldo — e ela que conta para liberar o Pix. */
    aprovadoCents: number;
    minPayoutCents: number;
    /** Soma das comissoes criadas pelo retroativo (event_type backfill_renovacao). */
    creditadoCents: number;
  }
) {
  if (!options.apiKey || !options.fromEmail) {
    return { skipped: true as const };
  }

  const appName = options.appName || 'NoSigilo';
  const siteUrl = (options.siteUrl || 'https://nosigilo.net').replace(/\/$/, '');
  const dashboardUrl = `${siteUrl}/promoter`;
  const safeName = escapeHtml(payload.promoterName.split(' ')[0] || payload.promoterName);
  const brl = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const minimo = brl(payload.minPayoutCents);
  const faltam = Math.max(0, payload.minPayoutCents - payload.aprovadoCents);
  const liberado = faltam === 0 && payload.aprovadoCents > 0;

  const subject = payload.creditadoCents > 0
    ? `💰 ${safeName}, creditamos ${brl(payload.creditadoCents)} na sua conta de promotor`
    : `💰 ${safeName}, como funciona o pagamento da sua comissão`;

  const saldoHtml = `
    <div style="display:flex;gap:12px;margin:0 0 24px;flex-wrap:wrap;">
      <div style="flex:1;min-width:140px;background:#dcfce7;border-radius:12px;padding:16px;text-align:center;border:1px solid #86efac;">
        <p style="font-size:22px;font-weight:800;color:#15803d;margin:0;">${brl(payload.saldoCents)}</p>
        <p style="font-size:12px;color:#166534;margin:4px 0 0;">seu saldo hoje</p>
      </div>
      <div style="flex:1;min-width:140px;background:${liberado ? '#dcfce7' : '#fef9c3'};border-radius:12px;padding:16px;text-align:center;border:1px solid ${liberado ? '#86efac' : '#fde047'};">
        <p style="font-size:22px;font-weight:800;color:${liberado ? '#15803d' : '#854d0e'};margin:0;">${liberado ? 'Liberado' : brl(faltam)}</p>
        <p style="font-size:12px;color:${liberado ? '#166534' : '#713f12'};margin:4px 0 0;">${liberado ? 'já pode receber via Pix' : `faltam para o Pix de ${minimo}`}</p>
      </div>
    </div>`;

  const creditoHtml = payload.creditadoCents > 0 ? `
    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:14px;padding:16px 20px;margin:0 0 24px;">
      <p style="font-size:14px;font-weight:700;color:#1e40af;margin:0 0 6px;">✅ Creditamos ${brl(payload.creditadoCents)} para você</p>
      <p style="font-size:14px;color:#1e3a8a;margin:0;">Encontramos uma falha: quando um assinante seu <strong>renovava</strong> o plano, a comissão da renovação não estava sendo registrada. Já corrigimos e lançamos no seu saldo tudo o que tinha ficado para trás.</p>
    </div>` : '';

  const regra = (n: string, texto: string) => `
        <div style="display:flex;align-items:flex-start;gap:12px;font-size:14px;color:#1f2937;">
          <span style="background:#15803d;color:white;border-radius:50%;width:24px;height:24px;display:inline-flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;flex-shrink:0;">${n}</span>
          <span>${texto}</span>
        </div>`;

  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"></head><body style="margin:0;padding:0;background:#f0fdf4;font-family:Arial,sans-serif;">
<div style="max-width:580px;margin:0 auto;padding:24px 16px;">
  <div style="text-align:center;margin-bottom:24px;">
    <a href="${siteUrl}" style="text-decoration:none;">
      <div style="display:inline-block;background:#e83e68;border-radius:16px;padding:10px 22px;">
        <span style="color:white;font-size:20px;font-weight:800;">${appName}</span>
      </div>
    </a>
  </div>
  <div style="background:white;border-radius:20px;border:1px solid #bbf7d0;padding:36px 32px;">
    <div style="text-align:center;margin-bottom:24px;">
      <div style="font-size:48px;margin-bottom:8px;">💰</div>
      <h1 style="margin:0 0 8px;font-size:24px;font-weight:800;color:#15803d;">Oi, ${safeName}! Tudo sobre a sua comissão</h1>
      <p style="font-size:15px;color:#4b5563;margin:0;">Queremos que você saiba exatamente como e quando o seu dinheiro chega.</p>
    </div>

    ${saldoHtml}

    ${creditoHtml}

    <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:14px;padding:20px;margin:0 0 24px;">
      <p style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#15803d;margin:0 0 12px;">Como funciona</p>
      <div style="display:flex;flex-direction:column;gap:12px;">
        ${regra('1', 'Você ganha <strong>20% de cada pagamento</strong> de quem assinou pelo seu convite — <strong>todo mês</strong> em que a pessoa renova, não só na primeira vez.')}
        ${regra('2', `O Pix é enviado quando o seu saldo aprovado chega a <strong>${minimo}</strong>.`)}
        ${regra('3', `O saldo <strong>acumula entre os meses</strong>. Se você fizer R$ 6,00 num mês e R$ 5,00 no outro, os R$ 11,00 saem juntos. <strong>Nada se perde</strong> — fica guardado até chegar lá.`)}
        ${regra('4', 'Cada comissão passa por uma conferência antes de ser aprovada, para cobrir cancelamentos e estornos. Só a parte aprovada conta para o Pix.')}
      </div>
    </div>

    <div style="text-align:center;margin-bottom:24px;">
      <a href="${dashboardUrl}" style="display:inline-block;background:linear-gradient(135deg,#16a34a,#15803d);color:white;font-size:17px;font-weight:700;padding:18px 44px;border-radius:14px;text-decoration:none;">
        Ver meu saldo no painel →
      </a>
    </div>

    <div style="border-top:1px solid #e5e7eb;padding-top:16px;text-align:center;">
      <p style="font-size:12px;color:#9ca3af;margin:0;">Você recebe este e-mail por ser promotor(a) ativo(a) no ${appName}. Dúvidas? Fale com a gente pelo chat do painel.<br>
      <a href="${siteUrl}" style="color:#e83e68;text-decoration:none;">${appName.toLowerCase()}</a></p>
    </div>
  </div>
</div>
</body></html>`.trim();

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${options.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: options.fromEmail, to: [payload.to], subject, html: withUnsubscribe(html, payload.to) }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`resend_promoter_rules_notice_error:${response.status}:${body}`);
  }
  return { skipped: false as const };
}

// ─── Promoter Monthly Summary Email ──────────────────────────────────────────
export async function sendPromoterMonthlySummaryEmail(
  options: { apiKey?: string; fromEmail?: string; appName?: string; siteUrl?: string },
  payload: {
    to: string;
    promoterName: string;
    period: string; // 'YYYY-MM'
    totalSubscriptions: number;
    commissionCents: number;   // total em centavos
    pendingCents: number;      // ainda pendente de aprovação (no período)
    approvedCents: number;     // aprovado aguardando pagamento (no período)
    paidCents: number;         // já pago (no período)
    dueDate: string;           // '01/MM/YYYY' — data de pagamento prevista
    totalApprovedBalanceCents: number; // saldo aprovado acumulado em TODOS os períodos (usado no gate de R$10)
    minPayoutCents: number;    // valor mínimo acumulado para liberar o pagamento
  }
) {
  if (!options.apiKey || !options.fromEmail) {
    return { skipped: true as const };
  }

  const appName  = options.appName  || 'NoSigilo';
  const siteUrl  = options.siteUrl  || 'https://nosigilo.net';
  const safeName = escapeHtml(payload.promoterName);
  const [year, month] = payload.period.split('-');
  const monthNames = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
  const monthLabel = `${monthNames[parseInt(month, 10) - 1]} / ${year}`;

  const fmt = (cents: number) =>
    (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  const subject = `💰 Seu resumo de comissões de ${monthLabel} — ${appName}`;

  const statusRows = [
    payload.pendingCents  > 0 ? `<tr><td style="padding:8px 12px;font-size:14px;color:#374151;">⏳ Pendente de aprovação</td><td style="padding:8px 12px;font-size:14px;font-weight:700;color:#d97706;text-align:right;">${fmt(payload.pendingCents)}</td></tr>` : '',
    payload.approvedCents > 0 ? `<tr><td style="padding:8px 12px;font-size:14px;color:#374151;">✅ Aprovado (aguardando Pix)</td><td style="padding:8px 12px;font-size:14px;font-weight:700;color:#2563eb;text-align:right;">${fmt(payload.approvedCents)}</td></tr>` : '',
    payload.paidCents     > 0 ? `<tr><td style="padding:8px 12px;font-size:14px;color:#374151;">💸 Já pago via Pix</td><td style="padding:8px 12px;font-size:14px;font-weight:700;color:#16a34a;text-align:right;">${fmt(payload.paidCents)}</td></tr>` : '',
  ].filter(Boolean).join('');

  const minPayoutBRL = fmt(payload.minPayoutCents);
  const payoutNoticeHtml = payload.totalApprovedBalanceCents >= payload.minPayoutCents
    ? `<div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px;padding:14px 16px;margin:0 0 24px;display:flex;align-items:center;gap:10px;">
        <span style="font-size:20px;">✅</span>
        <div><p style="font-size:13px;font-weight:700;color:#15803d;margin:0 0 2px;">Pagamento liberado</p>
        <p style="font-size:13px;color:#166534;margin:0;">Seu saldo aprovado acumulado (${fmt(payload.totalApprovedBalanceCents)}) já atingiu o mínimo de ${minPayoutBRL} e está na fila para pagamento via Pix.</p></div>
      </div>`
    : `<div style="background:#fefce8;border:1px solid #fde047;border-radius:12px;padding:14px 16px;margin:0 0 24px;display:flex;align-items:center;gap:10px;">
        <span style="font-size:20px;">💰</span>
        <div><p style="font-size:13px;font-weight:700;color:#854d0e;margin:0 0 2px;">Pagamento mínimo: ${minPayoutBRL}</p>
        <p style="font-size:13px;color:#713f12;margin:0;">O Pix sai no dia 01 de cada mês para quem tiver ${minPayoutBRL} ou mais em comissões aprovadas. Faltam ${fmt(Math.max(0, payload.minPayoutCents - payload.totalApprovedBalanceCents))} para liberar seu próximo pagamento.</p></div>
      </div>`;

  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"></head><body style="margin:0;padding:0;background:#f0fdf4;font-family:Arial,sans-serif;">
<div style="max-width:580px;margin:0 auto;padding:24px 16px;">
  <div style="text-align:center;margin-bottom:24px;">
    <a href="${siteUrl}" style="text-decoration:none;">
      <div style="display:inline-block;background:#e83e68;border-radius:16px;padding:10px 22px;">
        <span style="color:white;font-size:20px;font-weight:800;">${appName}</span>
      </div>
    </a>
  </div>
  <div style="background:white;border-radius:20px;border:1px solid #bbf7d0;padding:36px 32px;">
    <p style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#15803d;margin:0 0 8px;">💰 Resumo Mensal — Programa de Promotores</p>
    <h1 style="font-size:22px;font-weight:800;color:#1f2937;margin:0 0 6px;">Oi, ${safeName}! 👋</h1>
    <p style="font-size:15px;color:#6b7280;margin:0 0 24px;">Aqui está o seu resumo de comissões referente a <strong style="color:#1f2937;">${monthLabel}</strong>.</p>

    <!-- Big number -->
    <div style="background:linear-gradient(135deg,#16a34a,#15803d);border-radius:16px;padding:24px;text-align:center;margin:0 0 24px;">
      <p style="color:rgba(255,255,255,0.8);font-size:13px;margin:0 0 4px;">Total de comissões geradas</p>
      <p style="color:white;font-size:38px;font-weight:900;margin:0 0 4px;">${fmt(payload.commissionCents)}</p>
      <p style="color:rgba(255,255,255,0.75);font-size:13px;margin:0;">${payload.totalSubscriptions} assinatura${payload.totalSubscriptions !== 1 ? 's' : ''} confirmada${payload.totalSubscriptions !== 1 ? 's' : ''} via seu convite</p>
    </div>

    <!-- Breakdown table -->
    ${statusRows ? `
    <table style="width:100%;border-collapse:collapse;margin:0 0 20px;">
      <thead>
        <tr style="background:#f9fafb;">
          <th style="padding:8px 12px;font-size:12px;text-align:left;color:#6b7280;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;">Status</th>
          <th style="padding:8px 12px;font-size:12px;text-align:right;color:#6b7280;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;">Valor</th>
        </tr>
      </thead>
      <tbody>${statusRows}</tbody>
    </table>` : ''}

    <!-- Payment minimum / status -->
    ${payoutNoticeHtml}

    <!-- CTA -->
    <div style="text-align:center;margin-bottom:24px;">
      <a href="${siteUrl}/promoter" style="display:inline-block;background:#e83e68;color:white;font-size:16px;font-weight:700;padding:15px 36px;border-radius:14px;text-decoration:none;">
        Ver meu painel completo →
      </a>
    </div>

    <!-- Footer -->
    <div style="border-top:1px solid #e5e7eb;padding-top:16px;text-align:center;">
      <p style="font-size:12px;color:#9ca3af;margin:0;">
        Você recebe este e-mail por ser promotor do ${appName}.<br>
        Dúvidas? Acesse <a href="${siteUrl}/promoter" style="color:#e83e68;text-decoration:none;">seu painel de promotor</a>.
      </p>
    </div>
  </div>
</div>
</body></html>`.trim();

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${options.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: options.fromEmail, to: [payload.to], subject, html: withUnsubscribe(html, payload.to) }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`resend_promoter_monthly_error:${response.status}:${body}`);
  }
  return { skipped: false as const };
}

// ─── Recibo de pagamento ao promotor — enviado ao marcar comissões como pagas ──
export async function sendPromoterPaymentReceiptEmail(
  options: { apiKey?: string; fromEmail?: string; appName?: string; siteUrl?: string },
  payload: {
    to: string;
    promoterName: string;
    promoterPix: string;
    /** Rótulo já formatado do(s) período(s) cobertos por este pagamento — um
     *  único mês ("Julho / 2026") ou um intervalo ("Julho / 2026 – Agosto / 2026")
     *  quando o pagamento acumula comissões aprovadas de mais de um período. */
    periodLabel: string;
    count: number;       // nº de comissões/parcelas pagas nesta operação
    totalCents: number;  // total pago em centavos
    paidAtStr: string;   // data do pagamento 'dd/mm/aaaa'
    receiptNo: string;   // nº do recibo
  }
) {
  if (!options.apiKey || !options.fromEmail) {
    return { skipped: true as const };
  }

  const appName = options.appName || 'NoSigilo';
  const siteUrl = (options.siteUrl || 'https://nosigilo.net').replace(/\/$/, '');
  const safeName = escapeHtml(payload.promoterName || 'Promotor');
  const safePix = escapeHtml(payload.promoterPix || '—');
  const monthLabel = escapeHtml(payload.periodLabel || '—');
  const fmt = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const total = fmt(payload.totalCents);

  const subject = `🧾 Recibo de pagamento — ${total} (${appName})`;

  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"></head><body style="margin:0;padding:0;background:#f0fdf4;font-family:Arial,sans-serif;">
<div style="max-width:580px;margin:0 auto;padding:24px 16px;">
  <div style="text-align:center;margin-bottom:24px;">
    <a href="${siteUrl}" style="text-decoration:none;">
      <div style="display:inline-block;background:#e83e68;border-radius:16px;padding:10px 22px;">
        <span style="color:white;font-size:20px;font-weight:800;">${appName}</span>
      </div>
    </a>
  </div>
  <div style="background:white;border-radius:20px;border:1px solid #bbf7d0;padding:36px 32px;">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px;margin:0 0 8px;">
      <p style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#15803d;margin:0;">🧾 Recibo de Pagamento</p>
      <p style="font-size:12px;color:#9ca3af;margin:0;">Nº ${escapeHtml(payload.receiptNo)}</p>
    </div>
    <h1 style="font-size:22px;font-weight:800;color:#1f2937;margin:0 0 6px;">Pagamento confirmado ✅</h1>
    <p style="font-size:15px;color:#6b7280;margin:0 0 24px;">Oi, ${safeName}! Confirmamos o pagamento das suas comissões de indicação.</p>

    <!-- Valor pago -->
    <div style="background:linear-gradient(135deg,#16a34a,#15803d);border-radius:16px;padding:24px;text-align:center;margin:0 0 24px;">
      <p style="color:rgba(255,255,255,0.8);font-size:13px;margin:0 0 4px;">Valor pago via Pix</p>
      <p style="color:white;font-size:38px;font-weight:900;margin:0 0 4px;">${total}</p>
      <p style="color:rgba(255,255,255,0.75);font-size:13px;margin:0;">${payload.count} comissão${payload.count !== 1 ? 'ões' : ''} de indicação</p>
    </div>

    <!-- Detalhes do recibo -->
    <table style="width:100%;border-collapse:collapse;margin:0 0 24px;">
      <tbody>
        <tr><td style="padding:8px 12px;font-size:14px;color:#6b7280;">Período de referência</td><td style="padding:8px 12px;font-size:14px;font-weight:700;color:#1f2937;text-align:right;">${monthLabel}</td></tr>
        <tr style="background:#f9fafb;"><td style="padding:8px 12px;font-size:14px;color:#6b7280;">Chave Pix creditada</td><td style="padding:8px 12px;font-size:14px;font-weight:700;color:#1f2937;text-align:right;">${safePix}</td></tr>
        <tr><td style="padding:8px 12px;font-size:14px;color:#6b7280;">Data do pagamento</td><td style="padding:8px 12px;font-size:14px;font-weight:700;color:#1f2937;text-align:right;">${escapeHtml(payload.paidAtStr)}</td></tr>
        <tr style="background:#f9fafb;"><td style="padding:8px 12px;font-size:14px;color:#6b7280;">Qtd. de comissões</td><td style="padding:8px 12px;font-size:14px;font-weight:700;color:#1f2937;text-align:right;">${payload.count}</td></tr>
        <tr style="border-top:2px solid #16a34a;"><td style="padding:10px 12px;font-size:15px;font-weight:700;color:#15803d;">Total recebido</td><td style="padding:10px 12px;font-size:15px;font-weight:900;color:#15803d;text-align:right;">${total}</td></tr>
      </tbody>
    </table>

    <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px;padding:14px 16px;margin:0 0 24px;">
      <p style="font-size:13px;color:#166534;margin:0;">Recebemos de <strong>${appName}</strong> a importância de <strong>${total}</strong>, referente a ${payload.count} comissão${payload.count !== 1 ? 'ões' : ''} de indicação do período <strong>${monthLabel}</strong>, paga via Pix na chave acima em ${escapeHtml(payload.paidAtStr)}. Este e-mail serve como recibo do pagamento.</p>
    </div>

    <div style="text-align:center;margin-bottom:24px;">
      <a href="${siteUrl}/promoter" style="display:inline-block;background:#e83e68;color:white;font-size:16px;font-weight:700;padding:15px 36px;border-radius:14px;text-decoration:none;">
        Ver meu painel de comissões →
      </a>
    </div>

    <div style="border-top:1px solid #e5e7eb;padding-top:16px;text-align:center;">
      <p style="font-size:12px;color:#9ca3af;margin:0;">
        Você recebe este recibo por ser promotor do ${appName}.<br>
        Dúvidas? Acesse <a href="${siteUrl}/promoter" style="color:#e83e68;text-decoration:none;">seu painel de promotor</a>.
      </p>
    </div>
  </div>
</div>
</body></html>`.trim();

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${options.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: options.fromEmail, to: [payload.to], subject, html: withUnsubscribe(html, payload.to) }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`resend_promoter_receipt_error:${response.status}:${body}`);
  }
  return { skipped: false as const };
}

// ─── Win-back Campaign Email (usuários que entraram 1x e não voltaram) ───────
type WinbackOptions = {
  apiKey?: string;
  fromEmail?: string;
  appName?: string;
  siteUrl?: string;
};

type WinbackPayload = {
  to: string;
  userName: string;
  claimUrl: string;            // link que concede 30 dias grátis
  priceLabel?: string;         // ex.: "9,90"
  stats?: {
    visits?: number;
    likes?: number;
    messages?: number;
  };
};

export async function sendWinbackEmail(options: WinbackOptions, payload: WinbackPayload) {
  if (!options.apiKey || !options.fromEmail) return { skipped: true as const };

  const appName = options.appName || 'NoSigilo';
  const siteUrl = (options.siteUrl || 'https://nosigilo.net').replace(/\/$/, '');
  const safeName = escapeHtml(payload.userName.split(' ')[0] || payload.userName);
  const claimUrl = payload.claimUrl;
  const price = payload.priceLabel || '9,90';
  const visits = payload.stats?.visits ?? 0;
  const likes = payload.stats?.likes ?? 0;
  const messages = payload.stats?.messages ?? 0;

  // O que ele perdeu — gatilho de prova social + FOMO. Se não houver dados
  // reais, usamos uma frase de escassez genérica (sempre verdadeira).
  const missed: string[] = [];
  if (visits > 0) missed.push(`<strong>${visits}</strong> ${visits === 1 ? 'pessoa visitou' : 'pessoas visitaram'} seu perfil`);
  if (likes > 0) missed.push(`<strong>${likes}</strong> ${likes === 1 ? 'curtida' : 'curtidas'} no seu perfil`);
  if (messages > 0) missed.push(`<strong>${messages}</strong> ${messages === 1 ? 'mensagem' : 'mensagens'} esperando resposta`);
  const missedHtml = (missed.length ? missed : [
    'Vários perfis novos e verificados entraram na sua região',
    'Gente compatível com você esteve online procurando conexões',
  ]).map((m) => `
      <div style="display:flex;align-items:center;gap:10px;padding:11px 14px;border-radius:10px;background:#fff1f5;margin-bottom:8px;">
        <span style="font-size:18px;">💜</span>
        <span style="font-size:15px;color:#2b1720;line-height:1.4;">${m}</span>
      </div>`).join('');

  const subjects = [
    `${safeName}, abrimos 30 dias grátis pra você voltar 🎁`,
    `Sentimos sua falta, ${safeName} — 30 dias grátis te esperando 💜`,
    `${safeName}, você entrou e sumiu... veja o que perdeu (e ganhe 30 dias) 👀`,
    `Um presente pra você voltar, ${safeName}: 30 dias grátis ⏳`,
  ];
  const subject = subjects[Math.floor(Math.random() * subjects.length)];

  const html = `
<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#fff7fa;font-family:Arial,Helvetica,sans-serif;">
  <div style="max-width:580px;margin:0 auto;padding:24px 16px;">

    <!-- Header -->
    <div style="text-align:center;margin-bottom:24px;">
      <a href="${siteUrl}" style="text-decoration:none;">
        <div style="display:inline-block;background:#e83e68;border-radius:16px;padding:10px 22px;">
          <span style="color:white;font-size:20px;font-weight:800;letter-spacing:-0.5px;">nosigilo.net</span>
        </div>
      </a>
    </div>

    <div style="background:white;border-radius:20px;border:1px solid #f4c7d7;padding:36px 32px;box-shadow:0 4px 24px rgba(232,62,104,0.06);">

      <!-- Greeting -->
      <p style="font-size:22px;font-weight:700;color:#2b1720;margin:0 0 6px;">Oi, ${safeName} 💜</p>
      <p style="font-size:15px;color:#6b4b57;line-height:1.6;margin:0 0 8px;">
        Você criou sua conta, deu uma espiada... e foi embora. A gente entende — mas <strong style="color:#e83e68;">muita coisa aconteceu desde então</strong>.
      </p>
      <p style="font-size:15px;color:#6b4b57;line-height:1.6;margin:0 0 24px;">
        E preparamos algo pra você voltar do jeito certo.
      </p>

      <!-- Gift / offer block -->
      <div style="background:linear-gradient(135deg,#e83e68 0%,#b5179e 100%);border-radius:16px;padding:24px;text-align:center;margin-bottom:24px;">
        <p style="color:rgba(255,255,255,0.85);font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:1px;margin:0 0 4px;">🎁 Presente de boas-vindas</p>
        <p style="color:#fff;font-size:34px;font-weight:900;margin:0 0 4px;">30 DIAS GRÁTIS</p>
        <p style="color:rgba(255,255,255,0.9);font-size:14px;margin:0;">Acesso premium completo, sem pagar nada agora.</p>
      </div>

      <!-- What you missed -->
      <p style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#c81e58;margin:0 0 12px;">
        🔐 O que rolou enquanto você esteve fora
      </p>
      <div style="margin-bottom:24px;">
        ${missedHtml}
      </div>

      <!-- Scarcity / urgency -->
      <div style="background:#2b1720;border-radius:12px;padding:16px 20px;margin-bottom:24px;text-align:center;">
        <p style="font-size:15px;color:#fff;line-height:1.7;margin:0;">
          Tem <strong style="color:#f472a0;">gente online agora mesmo</strong> procurando alguém com o seu perfil.<br>
          <span style="font-size:13px;color:#d4a0b5;">Quem volta primeiro, conecta primeiro.</span>
        </p>
      </div>

      <!-- CTA Button -->
      <div style="text-align:center;margin-bottom:14px;">
        <a href="${claimUrl}"
           style="display:inline-block;background:#e83e68;color:white;font-size:18px;font-weight:800;padding:18px 40px;border-radius:14px;text-decoration:none;letter-spacing:-0.2px;box-shadow:0 6px 20px rgba(232,62,104,0.45);">
          Ativar meus 30 dias grátis →
        </a>
      </div>
      <p style="font-size:12px;color:#9a6b7a;text-align:center;margin:0 0 24px;">
        Basta entrar pelo botão acima — os 30 dias são liberados automaticamente.
      </p>

      <!-- Price reassurance -->
      <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px;padding:16px;text-align:center;margin-bottom:20px;">
        <p style="font-size:14px;color:#15803d;line-height:1.6;margin:0;">
          E depois dos 30 dias? Só <strong style="font-size:18px;">R$ ${price}/mês</strong> — menos que um lanche. 🍔<br>
          <span style="font-size:13px;color:#16a34a;">Sem fidelidade. Cancele quando quiser.</span>
        </p>
      </div>

      <!-- Social proof -->
      <div style="border-top:1px solid #f4c7d7;padding-top:20px;">
        <p style="font-size:13px;color:#9a6b7a;text-align:center;line-height:1.6;margin:0;">
          🔒 <strong>Discreto. Seguro. Real.</strong><br>
          Mais de 600 perfis verificados conectando agora em <strong>nosigilo.net</strong>
        </p>
      </div>
    </div>

    <!-- Footer -->
    <div style="text-align:center;margin-top:20px;">
      <p style="font-size:12px;color:#b08090;line-height:1.6;margin:0;">
        Você está recebendo este e-mail porque criou uma conta no nosigilo.net.<br>
        <a href="${siteUrl}" style="color:#e83e68;text-decoration:none;">nosigilo.net</a>
      </p>
    </div>

  </div>
</body>
</html>`.trim();

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${options.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: options.fromEmail, to: [payload.to], subject, html: withUnsubscribe(html, payload.to) }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`resend_winback_error:${response.status}:${body}`);
  }
  return { skipped: false as const };
}

// ─── E-mail de resposta do suporte ─────────────────────────────────────────
// Transacional: é resposta direta a algo que o próprio usuário escreveu, não
// marketing — por isso não leva rodapé de descadastro (mesmo critério de
// sendModerationEmail).

type SupportReplyEmailOptions = { apiKey?: string; fromEmail?: string; appName?: string; siteUrl?: string };

export async function sendSupportReplyEmail(
  options: SupportReplyEmailOptions,
  payload: { to: string; userName?: string | null; message: string }
) {
  if (!options.apiKey || !options.fromEmail) {
    return { skipped: true as const };
  }
  const appName = options.appName || 'NoSigilo';
  const siteUrl = (options.siteUrl || 'https://nosigilo.net').replace(/\/$/, '');
  const safeName = payload.userName ? escapeHtml(String(payload.userName).split(' ')[0]) : '';
  const greeting = safeName ? `Olá, ${safeName}.` : 'Olá.';
  const safeMessage = escapeHtml(payload.message).replace(/\n/g, '<br/>');
  const html = `
    <div style="font-family: Arial, sans-serif; background:#fff7fa; padding:24px; color:#2b1720;">
      <div style="max-width:560px; margin:0 auto; background:white; border:1px solid #f4c7d7; border-radius:18px; padding:32px;">
        <h1 style="margin:0 0 16px; font-size:24px; color:#e83e68;">${appName}</h1>
        <h2 style="margin:0 0 14px; font-size:19px; color:#2b1720;">Nosso suporte respondeu você</h2>
        <p style="font-size:15px; line-height:1.7; margin:0 0 14px; color:#3a2630;">${greeting}</p>
        <div style="font-size:15px; line-height:1.7; margin:0 0 20px; padding:16px; border-radius:12px; background:#fff1f5; color:#2b1720;">
          ${safeMessage}
        </div>
        <a href="${siteUrl}/subscriptions" style="display:inline-block; padding:12px 22px; border-radius:999px; background:#e83e68; color:white; text-decoration:none; font-weight:700; font-size:14px;">Abrir o ${appName}</a>
        <p style="font-size:12px; line-height:1.6; margin:22px 0 0; color:#9a7e88;">${appName} — resposta do nosso suporte.</p>
      </div>
    </div>
  `.trim();

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${options.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from: options.fromEmail, to: [payload.to], subject: `${appName}: nosso suporte respondeu você`, html }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`resend_support_reply_error:${response.status}:${body}`);
  }
  return { skipped: false as const };
}

// ─── Admin Alert Email ────────────────────────────────────────────────────────
export async function sendAdminAlertEmail(
  options: { apiKey?: string; fromEmail?: string; appName?: string },
  payload: { to: string; subject: string; title: string; body: string }
) {
  if (!options.apiKey || !options.fromEmail) return { skipped: true as const };

  const appName = options.appName || 'NoSigilo';
  const safeTitle = escapeHtml(payload.title);
  const safeBody = escapeHtml(payload.body).replace(/\n/g, '<br>');
  const now = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });

  const html = `
    <div style="font-family:Arial,sans-serif;background:#fff1f2;padding:24px;color:#1f2937;">
      <div style="max-width:600px;margin:0 auto;background:white;border:1px solid #fca5a5;border-radius:16px;padding:32px;">
        <h1 style="margin:0 0 4px;font-size:20px;color:#dc2626;">[${appName}] Alerta do Sistema</h1>
        <p style="margin:0 0 20px;font-size:13px;color:#9ca3af;">${now}</p>
        <h2 style="margin:0 0 12px;font-size:17px;color:#1f2937;">${safeTitle}</h2>
        <pre style="background:#fef2f2;border:1px solid #fca5a5;border-radius:10px;padding:16px;font-size:13px;white-space:pre-wrap;word-break:break-all;color:#7f1d1d;">${safeBody}</pre>
        <p style="margin:20px 0 0;font-size:12px;color:#9ca3af;">Este e-mail foi gerado automaticamente pelo servidor ${appName}.</p>
      </div>
    </div>
  `.trim();

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${options.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: options.fromEmail, to: [payload.to], subject: payload.subject, html }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`resend_admin_alert_error:${response.status}:${body}`);
  }
  return { skipped: false as const };
}

// ─── Verificação em duas etapas ─────────────────────────────────────────────

async function enviarPorResend(options: SendPasswordResetCodeOptions, to: string, subject: string, html: string) {
  if (!options.apiKey || !options.fromEmail) return { skipped: true as const };
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${options.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: options.fromEmail, to: [to], subject, html }),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`resend_error:${response.status}:${body}`);
  }
  return { skipped: false as const };
}

/** Código de 6 dígitos: entrar num aparelho novo ou ligar a verificação. */
export async function sendTwoFactorCodeEmail(
  options: SendPasswordResetCodeOptions,
  payload: { to: string; code: string; userName?: string | null; motivo: 'login' | 'ativar' | 'trocar_email' }
) {
  const appName = options.appName || 'NoSigilo';
  const safeCode = escapeHtml(payload.code);
  const safeName = payload.userName ? escapeHtml(payload.userName) : 'você';
  const frase = payload.motivo === 'trocar_email'
    ? 'Você pediu para usar este endereço na sua conta. Use este código para confirmar a troca de e-mail:'
    : payload.motivo === 'ativar'
    ? 'Use este código para confirmar seu e-mail e ligar a verificação em duas etapas:'
    : 'Alguém entrou com a sua senha num aparelho novo. Se foi você, use este código para concluir:';
  const aviso = payload.motivo === 'ativar' || payload.motivo === 'trocar_email'
    ? 'Se você não pediu isso, pode ignorar este e-mail.'
    : '<strong>Se não foi você, troque sua senha agora</strong> — a verificação impediu o acesso, mas a sua senha é conhecida por outra pessoa.';
  const html = `
    <div style="font-family: Arial, sans-serif; background:#fff7fa; padding:24px; color:#2b1720;">
      <div style="max-width:560px; margin:0 auto; background:white; border:1px solid #f4c7d7; border-radius:18px; padding:32px;">
        <h1 style="margin:0 0 12px; font-size:28px; color:#e83e68;">${appName}</h1>
        <p style="font-size:16px; line-height:1.6; margin:0 0 16px;">Oi, ${safeName}.</p>
        <p style="font-size:16px; line-height:1.6; margin:0 0 20px;">${frase}</p>
        <div style="font-size:34px; letter-spacing:8px; font-weight:700; text-align:center; padding:18px; border-radius:14px; background:#fff1f5; color:#c81e58; margin:0 0 20px;">
          ${safeCode}
        </div>
        <p style="font-size:14px; line-height:1.6; margin:0 0 8px; color:#6b4b57;">O código vale por 10 minutos.</p>
        <p style="font-size:14px; line-height:1.6; margin:0; color:#6b4b57;">${aviso}</p>
      </div>
    </div>`.trim();
  const assunto = payload.motivo === 'trocar_email'
    ? `${appName}: código para confirmar seu novo e-mail`
    : payload.motivo === 'ativar'
    ? `${appName}: código para ligar a verificação em duas etapas`
    : `${appName}: código para entrar num aparelho novo`;
  return enviarPorResend(options, payload.to, assunto, html);
}

/** Aviso depois que um aparelho novo passou pela verificação. */
export async function sendNewDeviceLoginEmail(
  options: SendPasswordResetCodeOptions & { siteUrl?: string },
  payload: { to: string; userName?: string | null; aparelho: string; quando: string }
) {
  const appName = options.appName || 'NoSigilo';
  const site = (options.siteUrl || 'https://nosigilo.net').replace(/\/$/, '');
  const safeName = payload.userName ? escapeHtml(payload.userName) : 'você';
  const html = `
    <div style="font-family: Arial, sans-serif; background:#fff7fa; padding:24px; color:#2b1720;">
      <div style="max-width:560px; margin:0 auto; background:white; border:1px solid #f4c7d7; border-radius:18px; padding:32px;">
        <h1 style="margin:0 0 12px; font-size:28px; color:#e83e68;">${appName}</h1>
        <p style="font-size:16px; line-height:1.6; margin:0 0 16px;">Oi, ${safeName}. Sua conta acabou de ser acessada num aparelho novo:</p>
        <p style="font-size:16px; line-height:1.6; margin:0 0 16px; padding:14px; background:#fff1f5; border-radius:12px;">
          <strong>${escapeHtml(payload.aparelho)}</strong><br/>${escapeHtml(payload.quando)}
        </p>
        <p style="font-size:14px; line-height:1.6; margin:0 0 8px; color:#6b4b57;">Se foi você, não precisa fazer nada.</p>
        <p style="font-size:14px; line-height:1.6; margin:0; color:#6b4b57;">
          Se não foi, troque sua senha e tire a confiança desse aparelho em
          <a href="${site}/settings" style="color:#c81e58;">Configurações › Segurança</a>.
        </p>
      </div>
    </div>`.trim();
  return enviarPorResend(options, payload.to, `${appName}: acesso num aparelho novo`, html);
}

// ─── Embaixador Oficial ─────────────────────────────────────────────────────

/** Parabéns pela condecoração, com o que o título dá — sem nada de dinheiro. */
export async function sendEmbaixadorOficialEmail(
  options: SendPasswordResetCodeOptions & { siteUrl?: string },
  payload: { to: string; userName?: string | null }
) {
  const appName = options.appName || 'NoSigilo';
  const site = (options.siteUrl || 'https://nosigilo.net').replace(/\/$/, '');
  const nome = payload.userName ? escapeHtml(payload.userName.split(' ')[0]) : 'promotor';
  const beneficio = (emoji: string, titulo: string, texto: string) => `
        <tr>
          <td style="width:40px; vertical-align:top; font-size:22px; padding:8px 0;">${emoji}</td>
          <td style="padding:8px 0;">
            <p style="margin:0; font-size:15px; font-weight:700; color:#2b1720;">${titulo}</p>
            <p style="margin:2px 0 0; font-size:14px; line-height:1.5; color:#6b4b57;">${texto}</p>
          </td>
        </tr>`;
  const html = `
    <div style="font-family: Arial, sans-serif; background:#fff7fa; padding:24px; color:#2b1720;">
      <div style="max-width:560px; margin:0 auto; background:white; border:1px solid #f4c7d7; border-radius:18px; overflow:hidden;">
        <div style="background:linear-gradient(135deg,#f59e0b,#e83e68); padding:32px 28px; text-align:center; color:white;">
          <div style="font-size:48px; line-height:1;">👑</div>
          <h1 style="margin:12px 0 4px; font-size:24px;">Parabéns, ${nome}!</h1>
          <p style="margin:0; font-size:16px; opacity:.95;">Você agora é <strong>Embaixador Oficial do ${appName}</strong></p>
        </div>
        <div style="padding:28px;">
          <p style="font-size:15px; line-height:1.6; margin:0 0 18px;">
            Esse título é dado a quem se destaca trazendo gente para a comunidade. Você foi escolhido pelo seu resultado como promotor — e ele vem com vantagens:
          </p>
          <table role="presentation" style="width:100%; border-collapse:collapse;">
            ${beneficio('👑', 'Selo de Embaixador Oficial', 'Aparece no seu perfil para todo mundo ver. Se preferir discrição, você pode esconder o selo em Configurações e mantém todos os benefícios.')}
            ${beneficio('✨', 'Destaque na busca', 'Seu perfil aparece entre os primeiros quando as pessoas buscam perfis.')}
            ${beneficio('💎', 'Premium grátis', 'Todos os recursos Premium liberados enquanto você for Embaixador Oficial, sem pagar nada.')}
            ${beneficio('💬', 'Suporte prioritário', 'Suas mensagens no suporte passam na frente da fila e vão direto para a equipe.')}
            ${beneficio('🏆', 'Sua posição no ranking', 'Na sua área de promotor, você acompanha sua posição entre os promotores do mês.')}
          </table>
          <div style="text-align:center; margin:26px 0 8px;">
            <a href="${site}/promoter" style="display:inline-block; background:#e83e68; color:white; text-decoration:none; font-weight:700; padding:14px 28px; border-radius:999px;">Ver minha área de promotor</a>
          </div>
          <p style="font-size:13px; line-height:1.6; margin:16px 0 0; color:#9a7a86; text-align:center;">
            Continue divulgando seu link — o título é mantido enquanto você seguir ativo como promotor.
          </p>
        </div>
      </div>
    </div>`.trim();
  return enviarPorResend(options, payload.to, `👑 Você agora é Embaixador Oficial do ${appName}`, html);
}

// ─── A Casa abriu (para quem reservou lugar) ────────────────────────────────
export async function sendCasaAbriuEmail(
  options: { apiKey?: string; fromEmail?: string; appName?: string; siteUrl?: string },
  payload: { to: string; userName: string; tema: string }
) {
  if (!options.apiKey || !options.fromEmail) return { skipped: true as const };
  const appName = options.appName || 'NoSigilo';
  const siteUrl = (options.siteUrl || 'https://nosigilo.net').replace(/\/$/, '');
  const nome = escapeHtml((payload.userName || 'você').split(' ')[0] || 'você');
  const tema = escapeHtml(payload.tema);
  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"></head><body style="margin:0;padding:0;background:#1a0f14;font-family:Arial,sans-serif;">
<div style="max-width:580px;margin:0 auto;padding:24px 16px;">
  <div style="background:#25141b;border-radius:20px;border:1px solid #4a2230;padding:36px 32px;text-align:center;">
    <div style="font-size:48px;margin-bottom:8px;">🔥</div>
    <h1 style="margin:0 0 8px;font-size:24px;font-weight:800;color:#ffffff;">${nome}, A Casa abriu!</h1>
    <p style="font-size:15px;color:#c99aab;margin:0 0 18px;">${tema} · agora até 1h da manhã</p>
    <p style="font-size:16px;line-height:1.6;color:#e8d3db;margin:0 0 24px;">
      Seu lugar está reservado n'A Casa: a boate virtual dos casais liberais do ${appName}. Salas ao vivo, pulseiras, bar, desafios quentes com a Lola e cabine a dois. Chega cedo, antes da sala lotar 😈
    </p>
    <a href="${siteUrl}/casa?sala=salao" style="display:inline-block;background:linear-gradient(135deg,#e83e68,#c0264a);color:white;font-size:17px;font-weight:800;padding:17px 40px;border-radius:14px;text-decoration:none;">Entrar na Casa →</a>
    <p style="font-size:12px;color:#9a6b7a;margin:22px 0 0;">Você recebeu porque reservou lugar n'A Casa. 🔒 Discreto e só entre maiores de 18.</p>
  </div>
</div>
</body></html>`.trim();
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${options.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: options.fromEmail, to: [payload.to], subject: `🔥 ${nome}, A Casa abriu: seu lugar está esperando`, html: withUnsubscribe(html, payload.to) }),
  });
  if (!response.ok) throw new Error(`resend_casa_error:${response.status}:${await response.text()}`);
  return { skipped: false as const };
}

// ─── Convite d'A Casa para quem sumiu há mais de 7 dias (sexta e sábado, 20h) ──
// Pedido do dono em 10/12/2026: no lugar do e-mail genérico de fim de semana,
// o convite para a noite d'A Casa (o e-mail que mais traz gente de volta).
export async function sendCasaConviteEmail(
  options: { apiKey?: string; fromEmail?: string; appName?: string; siteUrl?: string },
  payload: { to: string; userName: string; tema: { nome: string; descricao?: string | null; dress?: string | null } | null }
) {
  if (!options.apiKey || !options.fromEmail) return { skipped: true as const };
  const appName = options.appName || 'NoSigilo';
  const siteUrl = (options.siteUrl || 'https://nosigilo.net').replace(/\/$/, '');
  const nome = escapeHtml((payload.userName || 'você').split(' ')[0] || 'você');
  const temaNome = payload.tema?.nome ? escapeHtml(payload.tema.nome) : '';
  const temaDescricao = payload.tema?.descricao ? escapeHtml(payload.tema.descricao) : '';
  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"></head><body style="margin:0;padding:0;background:#1a0f14;font-family:Arial,sans-serif;">
<div style="max-width:580px;margin:0 auto;padding:24px 16px;">
  <div style="background:#25141b;border-radius:20px;border:1px solid #4a2230;padding:36px 32px;text-align:center;">
    <div style="font-size:48px;margin-bottom:8px;">🔥</div>
    <h1 style="margin:0 0 8px;font-size:24px;font-weight:800;color:#ffffff;">${nome}, hoje tem festa n'A Casa</h1>
    <p style="font-size:15px;color:#c99aab;margin:0 0 18px;">${temaNome ? `${temaNome} · ` : ''}hoje às 22h (Brasília), ao vivo</p>
    ${temaDescricao ? `<p style="font-size:15px;line-height:1.5;color:#ffd6e3;margin:0 0 18px;padding:12px 14px;border-radius:12px;background:#341a24;">${temaDescricao}</p>` : ''}
    <p style="font-size:16px;line-height:1.6;color:#e8d3db;margin:0 0 24px;">
      A Casa é a boate virtual dos casais liberais do ${appName}: salas ao vivo, pulseiras, bar, desafios quentes com a Lola e cabine a dois. Você entra com apelido, de qualquer cidade, e ninguém sabe que é você.
    </p>
    <a href="${siteUrl}/casa" style="display:inline-block;background:linear-gradient(135deg,#e83e68,#c0264a);color:white;font-size:17px;font-weight:800;padding:17px 40px;border-radius:14px;text-decoration:none;">Reservar meu lugar →</a>
    <p style="font-size:12px;color:#9a6b7a;margin:22px 0 0;">🔒 Discreto e só entre maiores de 18.</p>
  </div>
</div>
</body></html>`.trim();
  const assunto = temaNome
    ? `🔥 ${nome}, hoje tem ${temaNome} n'A Casa · 22h`
    : `🔥 ${nome}, hoje tem festa n'A Casa · 22h`;
  return enviarPorResend(options, payload.to, assunto, withUnsubscribe(html, payload.to, siteUrl));
}

const AVISO_ENTRAR = `<p style="font-size:13px;line-height:1.5;color:#c99aab;margin:16px 0 0;">Este botão entra direto na sua conta, sem senha. Ele vale uma vez, por 3 dias. Não encaminhe este e-mail.</p>`;

/** Movimento real no perfil desde a última visita. */
function linhasDeMovimento({ visitas, curtidas, mensagens }: { visitas: number; curtidas: number; mensagens: number }): string[] {
  const linhas: string[] = [];
  if (visitas > 0) linhas.push(`👀 <strong>${visitas}</strong> ${visitas === 1 ? 'pessoa visitou' : 'pessoas visitaram'} seu perfil`);
  if (curtidas > 0) linhas.push(`🔥 <strong>${curtidas}</strong> ${curtidas === 1 ? 'curtida' : 'curtidas'} no seu perfil`);
  if (mensagens > 0) linhas.push(`💬 <strong>${mensagens}</strong> ${mensagens === 1 ? 'mensagem esperando' : 'mensagens esperando'} resposta`);
  return linhas;
}

// ─── "Seu perfil está bombando" (domingo 20h, para quem sumiu há mais de 7 dias) ──
// Só sai com números reais desde a última visita da pessoa (visitas, curtidas,
// mensagens não lidas) — nunca promete o que não aconteceu.
export async function sendPerfilBombandoEmail(
  options: { apiKey?: string; fromEmail?: string; appName?: string; siteUrl?: string },
  // entrar: link "Entrar com um toque" (sem ele, o botão leva para a tela comum).
  payload: { to: string; userName: string; visitas: number; curtidas: number; mensagens: number; entrar?: string | null }
) {
  if (!options.apiKey || !options.fromEmail) return { skipped: true as const };
  const { visitas, curtidas, mensagens } = payload;
  if (visitas + curtidas + mensagens <= 0) return { skipped: true as const };
  const appName = options.appName || 'NoSigilo';
  const siteUrl = (options.siteUrl || 'https://nosigilo.net').replace(/\/$/, '');
  const nome = escapeHtml((payload.userName || 'você').split(' ')[0] || 'você');
  const linhas = linhasDeMovimento(payload);
  const destino = payload.entrar || (mensagens > 0 ? `${siteUrl}/chat` : `${siteUrl}/notifications`);
  const botao = payload.entrar ? 'Entrar com um toque' : mensagens > 0 ? 'Ver minhas mensagens →' : 'Ver quem foi →';
  const assunto = mensagens > 0
    ? `💬 ${nome}, ${mensagens === 1 ? 'tem 1 mensagem' : `tem ${mensagens} mensagens`} esperando por você`
    : visitas >= curtidas
      ? `👀 ${nome}, ${visitas === 1 ? '1 pessoa visitou' : `${visitas} pessoas visitaram`} seu perfil`
      : `🔥 ${nome}, seu perfil recebeu ${curtidas === 1 ? '1 curtida' : `${curtidas} curtidas`}`;
  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"></head><body style="margin:0;padding:0;background:#1a0f14;font-family:Arial,sans-serif;">
<div style="max-width:580px;margin:0 auto;padding:24px 16px;">
  <div style="background:#25141b;border-radius:20px;border:1px solid #4a2230;padding:36px 32px;text-align:center;">
    <div style="font-size:44px;margin-bottom:8px;">🔥</div>
    <h1 style="margin:0 0 8px;font-size:24px;font-weight:800;color:#ffffff;">${nome}, seu perfil está bombando</h1>
    <p style="font-size:15px;color:#c99aab;margin:0 0 20px;">Enquanto você esteve fora no ${appName}:</p>
    ${linhas.map((l) => `<div style="padding:12px 14px;border-radius:12px;background:#341a24;margin:0 0 8px;font-size:16px;color:#ffe3ec;text-align:left;">${l}</div>`).join('')}
    <div style="margin:24px 0 0;">
      <a href="${destino}" style="display:inline-block;background:linear-gradient(135deg,#e83e68,#c0264a);color:white;font-size:17px;font-weight:800;padding:17px 40px;border-radius:14px;text-decoration:none;">${botao}</a>
    </div>
    ${payload.entrar ? AVISO_ENTRAR : ''}
    <p style="font-size:12px;color:#9a6b7a;margin:22px 0 0;">🔒 Discreto e só entre maiores de 18.</p>
  </div>
</div>
</body></html>`.trim();
  return enviarPorResend(options, payload.to, assunto, withUnsubscribe(html, payload.to, siteUrl));
}

// ─── Convite dos "Planos do fim de semana" para quem sumiu (24/12/2026) ──────
export function montarConvitePlanosEmail(payload: { userName: string; casal: boolean; perto: number; entrar: string }) {
  const primeiro = (payload.userName || 'você').split(' ')[0] || 'você';
  const nome = escapeHtml(primeiro);
  const { casal, perto } = payload;
  const pergunta = casal ? 'querem sair neste fim de semana?' : 'quer sair neste fim de semana?';
  const passos = casal
    ? ['📅 Marquem o dia, onde vão estar e com quem querem sair', '👀 Vejam só quem quer o mesmo, na sua cidade ou na sua viagem', '🤫 Toquem em "Topamos". A pessoa só fica sabendo se topar também']
    : ['📅 Marque o dia, onde vai estar e com quem quer sair', '👀 Veja só quem quer o mesmo, na sua cidade ou na sua viagem', '🤫 Toque em "Topo". A pessoa só fica sabendo se topar também'];
  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"></head><body style="margin:0;padding:0;background:#1a0f14;font-family:Arial,sans-serif;">
<div style="max-width:580px;margin:0 auto;padding:24px 16px;">
  <div style="background:#25141b;border-radius:20px;border:1px solid #4a2230;padding:36px 24px;text-align:center;">
    <div style="font-size:44px;margin-bottom:8px;">📅</div>
    <h1 style="margin:0 0 12px;font-size:24px;font-weight:800;color:#ffffff;">${nome}, ${pergunta}</h1>
    <p style="font-size:16px;line-height:1.6;color:#e8d3db;margin:0 0 18px;">Agora dá para marcar encontro pelo NoSigilo, sem precisar procurar no chat.</p>
    ${passos.map((l) => `<div style="padding:12px 14px;border-radius:12px;background:#341a24;margin:0 0 8px;font-size:15px;line-height:1.45;color:#ffe3ec;text-align:left;">${l}</div>`).join('')}
    ${perto >= 5 ? `<p style="font-size:15px;line-height:1.5;color:#e8d3db;margin:18px 0 0;"><b style="color:#ffffff;">${perto} perfis</b> do tipo que ${casal ? 'vocês curtem' : 'você curte'} entraram no site nesta semana, a até 50 km de ${casal ? 'vocês' : 'você'}.</p>` : ''}
    <div style="margin:24px 0 0;">
      <a href="${payload.entrar}" style="display:inline-block;background:linear-gradient(135deg,#e83e68,#c0264a);color:white;font-size:17px;font-weight:800;padding:17px 32px;border-radius:14px;text-decoration:none;">Entrar com um toque</a>
    </div>
    ${AVISO_ENTRAR}
    <p style="font-size:12px;color:#9a6b7a;margin:22px 0 0;">🔒 Discreto e só entre maiores de 18.</p>
  </div>
</div>
</body></html>`.trim();
  return { assunto: `📅 ${primeiro}, ${pergunta}`, html };
}
export async function sendConvitePlanosEmail(
  options: { apiKey?: string; fromEmail?: string; appName?: string; siteUrl?: string },
  payload: Parameters<typeof montarConvitePlanosEmail>[0] & { to: string }
) {
  const { assunto, html } = montarConvitePlanosEmail(payload);
  return enviarPorResend(options, payload.to, assunto, withUnsubscribe(html, payload.to, (options.siteUrl || 'https://nosigilo.net').replace(/\/$/, '')));
}

// ─── Convite de volta no mesmo dia, para quem se cadastrou e saiu logo (26/12/2026) ──
// Só com número real; nunca fala de preço nem de quem tem acesso liberado.
export function montarVoltaNoMesmoDiaEmail(p: {
  nome: string; casais: number; mulheres: number; outros: number; onde: 'perto' | 'estado' | null; cidade: string; visitas: number; curtidas: number; semFoto: boolean; entrar: string;
}) {
  const primeiro = (p.nome || 'você').split(' ')[0] || 'você';
  const partes = [
    p.casais > 0 ? `${p.casais} ${p.casais === 1 ? 'casal' : 'casais'}` : '',
    p.mulheres > 0 ? `${p.mulheres} ${p.mulheres === 1 ? 'mulher' : 'mulheres'}` : '',
  ].filter(Boolean);
  if (!partes.length && p.outros > 0) partes.push(`${p.outros} ${p.outros === 1 ? 'perfil novo' : 'perfis novos'}`);
  const soUm = p.casais + p.mulheres === 1 || (p.casais + p.mulheres === 0 && p.outros === 1);
  const quem = partes.join(' e ');
  const lugar = p.onde === 'perto' ? 'perto de você' : 'no seu estado';
  const linhas = [
    ...(quem ? [`📍 <strong>${quem}</strong> ${soUm ? 'chegou' : 'chegaram'} ${p.onde === 'perto' && p.cidade ? `em ${escapeHtml(p.cidade)} e região` : lugar} nesta semana`] : []),
    ...linhasDeMovimento({ visitas: p.visitas, curtidas: p.curtidas, mensagens: 0 }),
    ...(p.semFoto ? ['📷 Você ainda está sem foto e não aparece na Busca. Não precisa mostrar o rosto'] : []),
  ];
  const assunto = quem
    ? `${primeiro}, ${quem} ${soUm ? 'chegou' : 'chegaram'} ${lugar}`
    : p.visitas > 0 ? `${primeiro}, ${p.visitas === 1 ? '1 pessoa visitou' : `${p.visitas} pessoas visitaram`} seu perfil` : `${primeiro}, seu perfil recebeu ${p.curtidas === 1 ? '1 curtida' : `${p.curtidas} curtidas`}`;
  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"></head><body style="margin:0;padding:0;background:#1a0f14;font-family:Arial,sans-serif;">
<div style="max-width:580px;margin:0 auto;padding:24px 16px;">
  <div style="background:#25141b;border-radius:20px;border:1px solid #4a2230;padding:32px 24px;text-align:center;">
    <h1 style="margin:0 0 20px;font-size:24px;line-height:1.3;font-weight:800;color:#ffffff;">${escapeHtml(primeiro)}, veja o que tem de novo</h1>
    ${linhas.map((l) => `<div style="padding:13px 14px;border-radius:12px;background:#341a24;margin:0 0 8px;font-size:16px;line-height:1.45;color:#ffe3ec;text-align:left;">${l}</div>`).join('')}
    <div style="margin:22px 0 0;">
      <a href="${p.entrar}" style="display:inline-block;background:linear-gradient(135deg,#e83e68,#c0264a);color:white;font-size:17px;font-weight:800;padding:17px 32px;border-radius:14px;text-decoration:none;">${quem ? 'Ver quem chegou' : 'Entrar com um toque'}</a>
    </div>
    ${AVISO_ENTRAR}
    <p style="font-size:12px;color:#9a6b7a;margin:22px 0 0;">🔒 Discreto e só entre maiores de 18.</p>
  </div>
</div>
</body></html>`.trim();
  return { assunto, html };
}
export async function sendVoltaNoMesmoDiaEmail(
  options: { apiKey?: string; fromEmail?: string; appName?: string; siteUrl?: string },
  payload: Parameters<typeof montarVoltaNoMesmoDiaEmail>[0] & { to: string }
) {
  const { assunto, html } = montarVoltaNoMesmoDiaEmail(payload);
  return enviarPorResend(options, payload.to, assunto, withUnsubscribe(html, payload.to, (options.siteUrl || 'https://nosigilo.net').replace(/\/$/, '')));
}

// ─── Novidades d'A Casa para quem já se inscreveu ou já entrou (26/12/2026) ──
export function montarNovidadesDaCasaEmail(payload: { userName: string; portugal: boolean; entrar: string }) {
  const primeiro = (payload.userName || 'você').split(' ')[0] || 'você';
  const nome = escapeHtml(primeiro);
  const horario = payload.portugal ? 'da 1h às 5h da manhã, hora de Lisboa' : 'das 22h às 2h, hora de Brasília';
  const novidades = [
    '🎥 <b>Gente ao vivo nas salas.</b> Quem quiser se exibe em vídeo, e você escolhe quem assistir.',
    '💬 <b>Comente e reaja durante o ao vivo.</b> Quem está se exibindo pode responder você na hora.',
    '🚪 <b>Cabine com câmera.</b> Com a porta aberta, a sala espia. Fechou a porta, fica só entre vocês.',
    '👀 <b>Espie as cabines de porta aberta</b> e pule de uma para outra.',
    '🏠 <b>Mapa novo.</b> Mostra quantas pessoas e quantos ao vivo tem em cada sala.',
  ];
  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"></head><body style="margin:0;padding:0;background:#1a0f14;font-family:Arial,sans-serif;">
<div style="max-width:580px;margin:0 auto;padding:24px 16px;">
  <div style="background:#25141b;border-radius:20px;border:1px solid #4a2230;padding:36px 24px;text-align:center;">
    <div style="font-size:44px;margin-bottom:8px;">🔥</div>
    <h1 style="margin:0 0 12px;font-size:24px;font-weight:800;color:#ffffff;">${nome}, hoje tem A Casa, e ela mudou</h1>
    <p style="font-size:16px;line-height:1.6;color:#e8d3db;margin:0 0 18px;">Sábado é a melhor noite da semana. A Casa abre hoje, <b style="color:#ffffff;">${horario}</b>. Olha o que tem de novo:</p>
    ${novidades.map((l) => `<div style="padding:12px 14px;border-radius:12px;background:#341a24;margin:0 0 8px;font-size:15px;line-height:1.45;color:#ffe3ec;text-align:left;">${l}</div>`).join('')}
    <p style="font-size:15px;line-height:1.5;color:#e8d3db;margin:18px 0 0;">Ainda não assina? Pode entrar e dar uma olhada mesmo assim.</p>
    <div style="margin:24px 0 0;">
      <a href="${payload.entrar}" style="display:inline-block;background:linear-gradient(135deg,#e83e68,#c0264a);color:white;font-size:17px;font-weight:800;padding:17px 32px;border-radius:14px;text-decoration:none;">Conhecer A Casa</a>
    </div>
    ${AVISO_ENTRAR}
    <p style="font-size:12px;color:#9a6b7a;margin:22px 0 0;">🔒 Só aparece em vídeo quem quer. O NoSigilo não grava. Só para maiores de 18.</p>
  </div>
</div>
</body></html>`.trim();
  return { assunto: `🎥 ${primeiro}, hoje A Casa tem vídeo ao vivo`, html };
}
export async function sendNovidadesDaCasaEmail(
  options: { apiKey?: string; fromEmail?: string; appName?: string; siteUrl?: string },
  payload: Parameters<typeof montarNovidadesDaCasaEmail>[0] & { to: string }
) {
  const { assunto, html } = montarNovidadesDaCasaEmail(payload);
  return enviarPorResend(options, payload.to, assunto, withUnsubscribe(html, payload.to, (options.siteUrl || 'https://nosigilo.net').replace(/\/$/, '')));
}

// ─── Premium ativo e sumido há 7 a 30 dias (envio único, 23/12/2026) ─────────
export function montarVoltaPremiumEmail(payload: { userName: string; fimMs: number; visitas: number; curtidas: number; mensagens: number; entrar: string }) {
  const nome = escapeHtml((payload.userName || 'você').split(' ')[0] || 'você');
  const ate = new Date(payload.fimMs - 3 * 3_600_000).toISOString().slice(0, 10).split('-').reverse().join('/');
  const linhas = linhasDeMovimento(payload);
  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"></head><body style="margin:0;padding:0;background:#1a0f14;font-family:Arial,sans-serif;">
<div style="max-width:580px;margin:0 auto;padding:24px 16px;">
  <div style="background:#25141b;border-radius:20px;border:1px solid #4a2230;padding:36px 32px;text-align:center;">
    <div style="font-size:44px;margin-bottom:8px;">💎</div>
    <h1 style="margin:0 0 12px;font-size:24px;font-weight:800;color:#ffffff;">${nome}, seu premium está ativo até ${ate.slice(0, 5)}</h1>
    <p style="font-size:16px;line-height:1.6;color:#e8d3db;margin:0 0 18px;">
      Faz alguns dias que você não entra. Se o site pediu sua senha de novo, isso mudou: com a atualização desta semana, você entra uma vez e continua conectado no seu aparelho.
    </p>
    ${linhas.length ? `<p style="font-size:15px;color:#c99aab;margin:0 0 10px;">Enquanto você esteve fora:</p>${linhas.map((l) => `<div style="padding:12px 14px;border-radius:12px;background:#341a24;margin:0 0 8px;font-size:16px;color:#ffe3ec;text-align:left;">${l}</div>`).join('')}` : ''}
    <div style="margin:24px 0 0;">
      <a href="${payload.entrar}" style="display:inline-block;background:linear-gradient(135deg,#e83e68,#c0264a);color:white;font-size:17px;font-weight:800;padding:17px 32px;border-radius:14px;text-decoration:none;">Entrar com um toque</a>
    </div>
    ${AVISO_ENTRAR}
    <p style="font-size:12px;color:#9a6b7a;margin:22px 0 0;">🔒 Discreto e só entre maiores de 18.</p>
  </div>
</div>
</body></html>`.trim();
  return { assunto: `💎 ${(payload.userName || 'você').split(' ')[0] || 'você'}, seu premium está ativo até ${ate.slice(0, 5)}`, html };
}

export async function sendVoltaPremiumEmail(
  options: { apiKey?: string; fromEmail?: string; appName?: string; siteUrl?: string },
  payload: { to: string } & Parameters<typeof montarVoltaPremiumEmail>[0]
) {
  if (!options.apiKey || !options.fromEmail) return { skipped: true as const };
  const { assunto, html } = montarVoltaPremiumEmail(payload);
  return enviarPorResend(options, payload.to, assunto, withUnsubscribe(html, payload.to, options.siteUrl));
}

// ─── E-mails automáticos dos promotores (textos em promotores.ts) ──────────
export async function sendPromotorEmail(
  options: { apiKey?: string; fromEmail?: string; appName?: string; siteUrl?: string },
  payload: { to: string; assunto: string; titulo: string; paragrafos: string[]; copiar?: string; botao: { texto: string; caminho: string } }
) {
  if (!options.apiKey || !options.fromEmail) return { skipped: true as const };
  const siteUrl = (options.siteUrl || 'https://nosigilo.net').replace(/\/$/, '');
  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"></head><body style="margin:0;padding:0;background:#f7f0f3;font-family:Arial,sans-serif;">
<div style="max-width:580px;margin:0 auto;padding:24px 16px;">
  <div style="background:#ffffff;border-radius:20px;border:1px solid #f0d5de;padding:32px 28px;">
    <h1 style="margin:0 0 16px;font-size:22px;font-weight:800;color:#2b1720;">${escapeHtml(payload.titulo)}</h1>
    ${payload.paragrafos.map((p) => `<p style="font-size:15px;line-height:1.6;color:#4a3640;margin:0 0 10px;">${escapeHtml(p)}</p>`).join('')}
    ${payload.copiar ? `<div style="margin:16px 0;padding:14px 16px;border-radius:12px;background:#fff1f5;border:1px dashed #e83e68;font-size:15px;line-height:1.5;color:#2b1720;">${escapeHtml(payload.copiar)}</div>
    <p style="font-size:12px;color:#9a7a86;margin:0 0 8px;">Segure o texto acima para copiar.</p>` : ''}
    <div style="text-align:center;margin:22px 0 4px;">
      <a href="${siteUrl}${payload.botao.caminho}" style="display:inline-block;background:#e83e68;color:white;text-decoration:none;font-weight:700;font-size:16px;padding:14px 30px;border-radius:999px;">${escapeHtml(payload.botao.texto)}</a>
    </div>
  </div>
</div>
</body></html>`.trim();
  return enviarPorResend(options, payload.to, payload.assunto, withUnsubscribe(html, payload.to, siteUrl));
}
