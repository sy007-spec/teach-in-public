export function internalSystemLink(address, siteOrigin) {
 try {
  const url = new URL(address);
  if (url.protocol === 'https:' && url.origin === new URL(siteOrigin).origin && !url.username && !url.password) return url;
 } catch {
  // The form and the API use the same validation message for invalid addresses.
 }
 return null;
}
