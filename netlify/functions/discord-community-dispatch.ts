import type { Config } from '@netlify/functions';
import { dispatchDueCommunityAnnouncements } from './_lib/discord-community-announcements';
import { withDiscordRuntime } from './_lib/discord-runtime';
import { handleError, json } from './_lib/http';

async function handler() {
  try { return json(await dispatchDueCommunityAnnouncements()); }
  catch (error) { return handleError(error); }
}
export default withDiscordRuntime(handler);
export const config: Config = { schedule: '* * * * *' };
