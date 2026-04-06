export const toProxyUrl = (url) => {
  if (!url) return null
  return url
}

export const isR2Url = (url) => {
  if (!url) return false
  return url.includes('.r2.dev') || url.includes('r2.cloudflarestorage.com')
}
