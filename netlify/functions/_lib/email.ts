import { BRAND_WORDMARK_PNG } from '../../../shared/brand-assets.js';
import { escapeHtml } from './text';
import { NXT5_CONTACT_EMAIL } from '../../../shared/legal.js';

function env(name) {
  return (globalThis as any).Netlify?.env?.get?.(name) || process.env[name] || '';
}

function emailSiteUrl() {
  return String(env('PUBLIC_SITE_URL') || 'https://nxt5.org').replace(/\/+$/, '');
}

function emailWordmark(siteUrl = emailSiteUrl()) {
  return `<img src="${escapeHtml(siteUrl + BRAND_WORDMARK_PNG)}" alt="NXT5" width="176" height="66" style="display:block;margin:0 0 24px;border:0;color:#e5eefb" />`;
}

export function isPasswordEmailConfigured() {
  return Boolean(env('RESEND_API_KEY') && env('RESET_EMAIL_FROM'));
}

/** Posts one message to Resend. Each caller keeps its own timeout and failure policy. */
function postResendEmail({ to, subject, text, html }, signal?: AbortSignal) {
  return fetch('https://api.resend.com/emails', {
    method: 'POST',
    ...(signal ? { signal } : {}),
    headers: {
      Authorization: `Bearer ${env('RESEND_API_KEY')}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from: env('RESET_EMAIL_FROM'),
      reply_to: NXT5_CONTACT_EMAIL,
      to,
      subject,
      text,
      html
    })
  });
}

async function sendResendEmail({ to, subject, text, html }) {
  if (!isPasswordEmailConfigured()) {
    throw Object.assign(new Error('Envoi e-mail non configuré. Ajoute RESEND_API_KEY et RESET_EMAIL_FROM dans Netlify.'), {
      status: 500,
      code: 'EMAIL_NOT_CONFIGURED',
      publicMessage: 'Envoi e-mail non configuré côté serveur.'
    });
  }

  const response = await postResendEmail({ to, subject, text, html }, AbortSignal.timeout(8_000));

  if (!response.ok) {
    // A provider response can echo recipients, links or credentials. Keep only
    // its status and never attach the raw body to logs or a propagated error.
    await response.body?.cancel().catch(() => {});
    console.error('Resend email delivery failed', { status: response.status });
    throw Object.assign(new Error('Envoi e-mail impossible.'), {
      status: 502,
      code: 'EMAIL_DELIVERY_FAILED',
      publicMessage: `Resend refuse l'envoi de l'e-mail (HTTP ${response.status}). Vérifie RESEND_API_KEY, RESET_EMAIL_FROM et le domaine d'envoi.`
    });
  }
}

export async function sendEmailVerificationEmail({ to, token, purpose = 'signup' }: { to: string; token: string; purpose?: 'signup' | 'email-change' }) {
  const siteUrl = emailSiteUrl();
  const verifyUrl = `${siteUrl}/verify-email?token=${encodeURIComponent(token)}`;
  const htmlVerifyUrl = escapeHtml(verifyUrl);
  const htmlSiteUrl = escapeHtml(siteUrl);

  if (purpose === 'email-change') {
    await sendAccountSecurityEmail({
      to,
      subject: 'Confirme ta nouvelle adresse e-mail NXT5',
      title: 'Confirme ta nouvelle adresse',
      paragraphs: [
        'Une modification de l’adresse e-mail d’un compte NXT5 vers cette adresse a été demandée.',
        'Ouvre ce lien dans le navigateur où tu es connecté à ton compte NXT5. L’adresse ne change qu’après cette confirmation, et le lien est valable 24h.',
        'Si tu n’es pas à l’origine de cette demande, ignore cet e-mail : rien ne sera modifié.'
      ],
      action: { label: 'Confirmer ma nouvelle adresse', url: verifyUrl }
    });
    return;
  }

  await sendResendEmail({
    to,
    subject: 'Confirme ton adresse e-mail NXT5',
    text: `Bienvenue sur NXT5 !\n\nConfirme ton adresse e-mail pour activer les notifications de ton espace d'équipe :\n${verifyUrl}\n\nCe lien est valable 24h.\n\nSi tu n'as pas créé de compte sur NXT5, ignore cet e-mail.`,
    html: `
      <div style="margin:0;padding:0;background:#070a14;font-family:Inter,Arial,sans-serif;color:#e5eefb">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;background:#070a14">
          <tr>
            <td align="center" style="padding:34px 14px">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:660px;border-collapse:collapse;overflow:hidden;border-radius:16px;background:#050814;box-shadow:0 28px 80px rgba(5,8,20,.24)">
                <tr>
                  <td style="padding:0;background:#11172a">
                    <div style="height:6px;background:#7c3aed"></div>
                    <div style="padding:36px 34px 32px">
                      <div style="display:inline-block;margin:0 0 22px;padding:7px 12px;border:1px solid rgba(103,232,249,.32);border-radius:999px;background:rgba(8,145,178,.16);color:#a5f3fc;font-size:12px;font-weight:900;letter-spacing:.09em;text-transform:uppercase">Vérification e-mail</div>
                      ${emailWordmark(siteUrl)}
                      <h1 style="margin:0;color:#ffffff;font-size:32px;line-height:1.08;font-weight:900">Active ton accès NXT5</h1>
                      <p style="margin:18px 0 0;color:#dbeafe;font-size:16px;line-height:1.7">Bienvenue sur NXT5. Confirme cette adresse e-mail pour sécuriser ton compte et recevoir les notifications importantes de ton équipe.</p>

                      <div style="margin:30px 0 28px">
                        <a href="${htmlVerifyUrl}" style="display:inline-block;border-radius:2px;background-color:#67e8f9;background-image:linear-gradient(90deg,#67e8f9 0%,#a5b4fc 52%,#c4b5fd 100%);color:#020611;text-decoration:none;padding:16px 24px;font-size:15px;font-weight:900;box-shadow:none">Confirmer mon adresse</a>
                      </div>

                      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:separate;border-spacing:0">
                        <tr>
                          <td style="border:1px solid rgba(250,204,21,.24);border-radius:18px;background:rgba(113,63,18,.22);padding:17px 18px">
                            <p style="margin:0;color:#fef3c7;font-size:14px;line-height:1.6;font-weight:900">Lien valable pendant 24h</p>
                            <p style="margin:7px 0 0;color:#fde68a;font-size:13px;line-height:1.6">Une fois confirmé, les notifications de match, review et équipe pourront être envoyées normalement.</p>
                          </td>
                        </tr>
                      </table>

                      <div style="margin-top:18px;border:1px solid rgba(148,163,184,.18);border-radius:18px;background:rgba(15,23,42,.58);padding:18px 18px 16px">
                        <p style="margin:0;color:#f8fafc;font-size:14px;line-height:1.6;font-weight:800">Le bouton ne s'ouvre pas ?</p>
                        <p style="margin:8px 0 0;color:#b8c3dc;font-size:13px;line-height:1.6">Copie ce lien dans ton navigateur :</p>
                        <p style="margin:8px 0 0;color:#67e8f9;font-size:12px;line-height:1.55;word-break:break-all">${htmlVerifyUrl}</p>
                      </div>

                      <div style="margin-top:18px;border:1px solid rgba(248,113,113,.24);border-radius:18px;background:rgba(127,29,29,.18);padding:16px 18px">
                        <p style="margin:0;color:#ffe4e6;font-size:14px;line-height:1.6;font-weight:800">Tu n'es pas à l'origine de cette demande ?</p>
                        <p style="margin:7px 0 0;color:#fecdd3;font-size:13px;line-height:1.6">Ignore cet e-mail. Aucun accès ne sera accordé sans validation du lien.</p>
                      </div>

                      <p style="margin:24px 0 0;color:#92a0be;font-size:13px;line-height:1.6">Cet e-mail a été envoyé automatiquement par NXT5 depuis ${htmlSiteUrl}. Ne transfère pas ce lien de vérification.</p>
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </div>
    `
  });
}

/** Masks a mailbox for security notices sent to another address: j***@example.com. */
export function maskEmail(email: string): string {
  const [local = '', domain = ''] = String(email || '').split('@');
  return `${local.slice(0, 1) || '*'}***@${domain || '***'}`;
}

/**
 * Short account-security message (password changed, e-mail change requested
 * or completed). Same frame as the other NXT5 e-mails; throws like
 * sendResendEmail, so best-effort callers catch and log without details.
 */
export async function sendAccountSecurityEmail({ to, subject, title, paragraphs, action }: {
  to: string; subject: string; title: string; paragraphs: string[]; action?: { label: string; url: string };
}) {
  const siteUrl = emailSiteUrl();
  const supportUrl = `${siteUrl}/contact`;
  const footer = `Tu n’es pas à l’origine de cette action ? Réinitialise ton mot de passe et contacte le support NXT5 : ${supportUrl}`;
  const text = [...paragraphs, ...(action ? [`${action.label} : ${action.url}`] : []), footer].join('\n\n');
  const paragraphHtml = paragraphs
    .map(paragraph => `<p style="margin:12px 0 0;color:#e2e8f0;font-size:16px;line-height:1.65">${escapeHtml(paragraph)}</p>`)
    .join('');
  const actionHtml = action
    ? `<div style="margin:26px 0 8px"><a href="${escapeHtml(action.url)}" style="display:inline-block;border-radius:2px;background-color:#67e8f9;background-image:linear-gradient(90deg,#67e8f9 0%,#a5b4fc 52%,#c4b5fd 100%);color:#020611;text-decoration:none;padding:15px 22px;font-size:15px;font-weight:900">${escapeHtml(action.label)}</a></div><p style="margin:10px 0 0;color:#67e8f9;font-size:12px;line-height:1.55;word-break:break-all">${escapeHtml(action.url)}</p>`
    : '';
  await sendResendEmail({
    to,
    subject,
    text,
    html: `
      <div style="margin:0;padding:0;background:#070a14;font-family:Inter,Arial,sans-serif;color:#e5eefb">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;background:#070a14">
          <tr>
            <td align="center" style="padding:32px 14px">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;border-collapse:collapse;overflow:hidden;border-radius:16px;background:#070b16">
                <tr>
                  <td style="padding:0;background:#11172a">
                    <div style="height:6px;background:#7c3aed"></div>
                    <div style="padding:34px 34px 30px">
                      <div style="display:inline-block;margin:0 0 22px;padding:7px 11px;border:1px solid rgba(103,232,249,.30);border-radius:999px;background:rgba(8,145,178,.14);color:#9beafe;font-size:12px;font-weight:800;letter-spacing:.08em;text-transform:uppercase">Sécurité du compte</div>
                      ${emailWordmark(siteUrl)}
                      <h1 style="margin:0;color:#ffffff;font-size:28px;line-height:1.15;font-weight:900">${escapeHtml(title)}</h1>
                      ${paragraphHtml}
                      ${actionHtml}
                      <div style="margin-top:22px;border:1px solid rgba(248,113,113,.24);border-radius:18px;background:rgba(127,29,29,.18);padding:16px 18px">
                        <p style="margin:0;color:#fecdd3;font-size:13px;line-height:1.6">Tu n’es pas à l’origine de cette action ? Réinitialise ton mot de passe et <a href="${escapeHtml(supportUrl)}" style="color:#67e8f9;text-decoration:none;font-weight:800">contacte le support NXT5</a>.</p>
                      </div>
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </div>
    `
  });
}

export async function sendPasswordResetEmail({ to, name, resetUrl }) {
  const subject = 'Réinitialisation de ton mot de passe NXT5';
  const safeName = name || 'joueur';
  const siteUrl = emailSiteUrl();
  const supportUrl = `${siteUrl}/contact`;
  const htmlName = escapeHtml(safeName);
  const htmlResetUrl = escapeHtml(resetUrl);
  const htmlSupportUrl = escapeHtml(supportUrl);

  await sendResendEmail({
    to,
    subject,
    text: `Salut ${safeName},\n\nTu as demandé à réinitialiser ton mot de passe NXT5.\n\nOuvre ce lien dans les 30 prochaines minutes :\n${resetUrl}\n\nSi tu n'es pas à l'origine de cette demande, contacte le support NXT5 dès que possible :\n${supportUrl}`,
    html: `
        <div style="margin:0;padding:0;background:#070a14;font-family:Inter,Arial,sans-serif;color:#e5eefb">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;background:#070a14">
            <tr>
              <td align="center" style="padding:32px 14px">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;border-collapse:collapse;overflow:hidden;border-radius:16px;background:#070b16;box-shadow:0 24px 70px rgba(7,11,22,.22)">
                  <tr>
                    <td style="padding:0;background:#11172a">
                      <div style="height:6px;background:#7c3aed"></div>
                      <div style="padding:34px 34px 30px">
                        <div style="display:inline-block;margin:0 0 22px;padding:7px 11px;border:1px solid rgba(103,232,249,.30);border-radius:999px;background:rgba(8,145,178,.14);color:#9beafe;font-size:12px;font-weight:800;letter-spacing:.08em;text-transform:uppercase">Sécurité du compte</div>
                        ${emailWordmark(siteUrl)}
                        <h1 style="margin:0;color:#ffffff;font-size:30px;line-height:1.12;font-weight:900">Réinitialisation de ton mot de passe</h1>
                        <p style="margin:18px 0 0;color:#cbd5e1;font-size:16px;line-height:1.65">Salut ${htmlName},</p>
                        <p style="margin:10px 0 0;color:#e2e8f0;font-size:16px;line-height:1.65">On a reçu une demande pour modifier le mot de passe de ton compte NXT5. Utilise le bouton ci-dessous pour choisir un nouveau mot de passe.</p>
                        <div style="margin:28px 0 26px">
                          <a href="${htmlResetUrl}" style="display:inline-block;border-radius:2px;background-color:#67e8f9;background-image:linear-gradient(90deg,#67e8f9 0%,#a5b4fc 52%,#c4b5fd 100%);color:#020611;text-decoration:none;padding:15px 22px;font-size:15px;font-weight:900;box-shadow:none">Changer mon mot de passe</a>
                        </div>
                        <div style="border:1px solid rgba(148,163,184,.18);border-radius:18px;background:rgba(15,23,42,.56);padding:18px 18px 16px">
                          <p style="margin:0;color:#f8fafc;font-size:14px;line-height:1.6;font-weight:800">Ce lien expire dans 30 minutes.</p>
                          <p style="margin:8px 0 0;color:#b8c3dc;font-size:13px;line-height:1.6">Si le bouton ne fonctionne pas, copie ce lien dans ton navigateur :</p>
                          <p style="margin:8px 0 0;color:#67e8f9;font-size:12px;line-height:1.55;word-break:break-all">${htmlResetUrl}</p>
                        </div>
                        <div style="margin-top:18px;border:1px solid rgba(251,113,133,.24);border-radius:18px;background:rgba(127,29,29,.20);padding:16px 18px">
                          <p style="margin:0;color:#ffe4e6;font-size:14px;line-height:1.6;font-weight:800">Tu n'es pas à l'origine de cette demande ?</p>
                          <p style="margin:7px 0 0;color:#fecdd3;font-size:13px;line-height:1.6">Contacte le support NXT5 dès que possible afin que l'on puisse t'aider à sécuriser ton compte.</p>
                          <p style="margin:10px 0 0"><a href="${htmlSupportUrl}" style="color:#67e8f9;font-size:13px;font-weight:800;text-decoration:none">Contacter le support</a></p>
                        </div>
                        <p style="margin:24px 0 0;color:#92a0be;font-size:13px;line-height:1.6">Cet e-mail a été envoyé automatiquement par NXT5. Ne partage jamais ton lien de réinitialisation.</p>
                      </div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
        </div>
      `
  });
}

export async function sendInactivityReminderEmail({ to, name }) {
  const siteUrl = emailSiteUrl();
  const workspaceUrl = `${siteUrl}/mon-equipe`;
  const settingsUrl = `${siteUrl}/parametres`;
  const safeName = String(name || 'joueur').trim().slice(0, 80) || 'joueur';
  const htmlName = escapeHtml(safeName);
  const htmlWorkspaceUrl = escapeHtml(workspaceUrl);
  const htmlSettingsUrl = escapeHtml(settingsUrl);

  await sendResendEmail({
    to,
    subject: 'Ton espace NXT5 est toujours prêt',
    text: `Salut ${safeName},\n\nCela fait environ trois mois que ton compte NXT5 n'a pas été actif. Ton espace et tes données sont toujours disponibles.\n\nReprendre sur NXT5 : ${workspaceUrl}\n\nTu peux désactiver ce rappel dans tes paramètres : ${settingsUrl}`,
    html: `
      <div style="margin:0;padding:0;background:#070a14;font-family:Inter,Arial,sans-serif;color:#e5eefb">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;background:#070a14">
          <tr>
            <td align="center" style="padding:32px 14px">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;border-collapse:collapse;overflow:hidden;border-radius:16px;background:#070b16;box-shadow:0 24px 70px rgba(7,11,22,.22)">
                <tr>
                  <td style="padding:0;background:#11172a">
                    <div style="height:6px;background:#7c3aed"></div>
                    <div style="padding:34px 34px 30px">
                      <div style="display:inline-block;margin:0 0 22px;padding:7px 11px;border:1px solid rgba(103,232,249,.30);border-radius:999px;background:rgba(8,145,178,.14);color:#9beafe;font-size:12px;font-weight:800;letter-spacing:.08em;text-transform:uppercase">Ton espace NXT5</div>
                      ${emailWordmark(siteUrl)}
                      <h1 style="margin:0;color:#ffffff;font-size:30px;line-height:1.12;font-weight:900">Content de te revoir, ${htmlName}</h1>
                      <p style="margin:18px 0 0;color:#e2e8f0;font-size:16px;line-height:1.65">Cela fait environ trois mois que ton compte n'a pas été actif. Tes équipes et tes données sont toujours disponibles, exactement là où tu les as laissées.</p>
                      <div style="margin:28px 0 26px">
                        <a href="${htmlWorkspaceUrl}" style="display:inline-block;border-radius:2px;background-color:#67e8f9;background-image:linear-gradient(90deg,#67e8f9 0%,#a5b4fc 52%,#c4b5fd 100%);color:#020611;text-decoration:none;padding:15px 22px;font-size:15px;font-weight:900;box-shadow:none">Retrouver mon espace</a>
                      </div>
                      <div style="border:1px solid rgba(148,163,184,.18);border-radius:18px;background:rgba(15,23,42,.56);padding:17px 18px">
                        <p style="margin:0;color:#cbd5e1;font-size:13px;line-height:1.65">Ce rappel n'inclut aucune donnée d'équipe ou de jeu. Il est envoyé une seule fois par période d'inactivité.</p>
                      </div>
                      <p style="margin:22px 0 0;color:#92a0be;font-size:13px;line-height:1.7">Tu ne souhaites plus recevoir ce rappel ? <a href="${htmlSettingsUrl}" style="color:#67e8f9;text-decoration:none;font-weight:800">Modifie tes préférences d'e-mail</a>.</p>
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </div>
    `
  });
}

export async function sendSocialSignupEmail({ to, signupUrl }: { to: string; signupUrl: string | null }) {
  const text = signupUrl
    ? `Pour créer ton compte NXT5 et associer le service choisi, ouvre ce lien dans le navigateur où tu as commencé l’inscription :\n${signupUrl}\n\nCe lien est à usage unique et expire dans 15 minutes. Si tu n’as pas demandé cette inscription, ignore ce message.`
    : 'Une inscription sociale a été demandée avec ton adresse. Tu possèdes déjà un compte NXT5 : connecte-toi puis associe ce service dans Paramètres. Aucun compte n’a été créé ni associé. Si tu n’es pas à l’origine de cette demande, ignore ce message.';
  const subject = 'Ta demande d’inscription NXT5';
  const confirmation = signupUrl ? `<p><a href="${escapeHtml(signupUrl)}">Confirmer mon inscription</a></p>` : '';
  const html = `<p>${escapeHtml(text).replace(/\n/g, '<br>')}</p>${confirmation}`;
  await sendResendEmail({ to, subject, text, html: notificationShell({ subject, html }) });
}

function notificationShell({ subject, html }) {
  const safeSubject = escapeHtml(subject);
  return `
    <div style="margin:0;padding:0;background:#070a14;font-family:Inter,Arial,sans-serif;color:#e5eefb">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;background:#070a14">
        <tr>
          <td align="center" style="padding:32px 14px">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;border-collapse:collapse;overflow:hidden;border-radius:16px;background:#070b16;box-shadow:0 24px 70px rgba(7,11,22,.22)">
              <tr>
                <td style="padding:0;background:#11172a">
                  <div style="height:6px;background:#7c3aed"></div>
                  <div style="padding:34px 34px 30px">
                    <div style="display:inline-block;margin:0 0 22px;padding:7px 11px;border:1px solid rgba(103,232,249,.30);border-radius:999px;background:rgba(8,145,178,.14);color:#9beafe;font-size:12px;font-weight:800;letter-spacing:.08em;text-transform:uppercase">Notification NXT5</div>
                    ${emailWordmark()}
                    <h1 style="margin:0;color:#ffffff;font-size:30px;line-height:1.12;font-weight:900">${safeSubject}</h1>
                    <div style="margin-top:18px;color:#e2e8f0;font-size:16px;line-height:1.65">${html}</div>
                  </div>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </div>
  `;
}

function textFromHtml(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Team notifications are best effort: failures are logged without details and never thrown. */
export async function sendNotification({ to, subject, html }) {
  try {
    if (!isPasswordEmailConfigured()) {
      console.error('[mailer] Notification email not configured.');
      return;
    }
    if (!to || !subject || !html) return;

    const response = await postResendEmail({
      to,
      subject,
      text: textFromHtml(html),
      html: notificationShell({ subject, html })
    });

    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      console.error('[mailer] Notification email failed.', { status: response.status });
    }
  } catch {
    console.error('[mailer] Notification email failed.', { code: 'EMAIL_DELIVERY_FAILED' });
  }
}
