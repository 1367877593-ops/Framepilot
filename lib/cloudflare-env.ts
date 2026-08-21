export async function getCloudflareEnv() {
  const cloudflare = await import('cloudflare:workers');
  return cloudflare.env;
}
