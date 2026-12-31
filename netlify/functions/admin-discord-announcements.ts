import type { Config, Context } from '@netlify/functions';
import { requirePlatformAdmin } from './_lib/platform-admin';
import { assertDiscordMethod, discordError, discordResponseError } from './_lib/discord-access';
import { getDiscordDeployContext, withDiscordRuntime } from './_lib/discord-runtime';
import { json, readJson } from './_lib/http';
import { assertSubjectRateLimit } from './_lib/rate-limit';
import { MAX_IMAGE_BASE64 } from './_lib/discord-announcement-media';
import { ANNOUNCEMENT_API_VERSION, ANNOUNCEMENT_API_VERSION_HEADER } from '../../shared/discord-announcements-contract.js';
import { assertCommunityReady, cancelCommunityAnnouncement, communityOverview, configureCommunityChannel, previewCommunityAnnouncement, publishCommunityAnnouncement, recoverCommunityAnnouncement, restoreCommunityAnnouncement, setCommunitySignature } from './_lib/discord-community-announcements';

async function handler(request: Request, context: Context) {
  try {
    assertDiscordMethod(request, ['GET', 'POST']);
    const user = await requirePlatformAdmin(request, context);
    if (getDiscordDeployContext() !== 'production' || context?.deploy?.context !== 'production') {
      throw discordError('Les annonces communautaires sont disponibles uniquement sur le déploiement de production.', 409, 'DISCORD_COMMUNITY_PRODUCTION_REQUIRED');
    }
    if (request.headers.get(ANNOUNCEMENT_API_VERSION_HEADER) !== ANNOUNCEMENT_API_VERSION) {
      throw discordError('Cette page utilise une ancienne version de NXT5. Recharge la page pour accéder aux annonces. Si tu as un brouillon, copie-le avant de recharger.', 409, 'DISCORD_ANNOUNCEMENT_CLIENT_OUTDATED');
    }
    await assertCommunityReady();
    if (request.method === 'GET') return json(await communityOverview());
    await assertSubjectRateLimit('discord-community-announcements', user.id, { limit: 15, windowSeconds: 60 });
    // Up to 3 MiB of PNG data encoded as base64, plus the signed form.
    const body = await readJson(request, MAX_IMAGE_BASE64 + 32_000);
    if (body.action === 'signature') return json(await setCommunitySignature(body.reference, body.hideReference, user.id));
    if (body.action === 'cancel') return json(await cancelCommunityAnnouncement(body.reference, user.id));
    if (body.action === 'configure') return json(await configureCommunityChannel(body.destinations, user.id, body.reference));
    if (body.action === 'preview') return json(await previewCommunityAnnouncement(body, user.id));
    if (body.action === 'publish') return json(await publishCommunityAnnouncement(body, user.id));
    if (body.action === 'recover') return json(await recoverCommunityAnnouncement(body.reference, body.guildId));
    if (body.action === 'restore') return json(await restoreCommunityAnnouncement(body.reference));
    throw discordError('Choisis l’action configure, preview, publish, signature, cancel, recover ou restore.', 400, 'DISCORD_ANNOUNCEMENT_ACTION_INVALID');
  } catch (error) { return discordResponseError(error); }
}
export default withDiscordRuntime(handler);
export const config: Config = { method: ['GET', 'POST'] };
