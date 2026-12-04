export const BRAND_WORDMARK_PNG = '/assets/brand/prisme/nxt5-lueur-douce-interface-640.png';
export const BRAND_FIVE_WEBP = '/assets/brand/prisme/lueur-douce-cinq-lisere-fin-256.webp';

export function discordBrandFooter(text, siteUrl = 'https://nxt5.org') {
  return { text, icon_url: new URL('/assets/brand/prisme/lueur-douce-icon-128.png', siteUrl || 'https://nxt5.org').href };
}
