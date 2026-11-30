export const BRAND_WORDMARK_PNG = '/assets/brand/prisme/nxt5-cristal-interface-640.png';
export const BRAND_FIVE_WEBP = '/assets/brand/prisme/cristal-cinq-256.webp';

export function discordBrandFooter(text, siteUrl = 'https://nxt5.org') {
  return { text, icon_url: new URL('/assets/brand/prisme/cristal-icon-128.png', siteUrl || 'https://nxt5.org').href };
}
