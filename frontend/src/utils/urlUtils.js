const R2_BUCKET = 'https://pub-4b27a467832246649c29ec5594ab497a.r2.dev'
const R2_PROXY = '/r2-video'

export const toProxyUrl = (url) => {
  if (!url) return null
  if (url.startsWith(R2_BUCKET)) {
    return url.replace(R2_BUCKET, R2_PROXY)
  }
  return url
}

export const isR2Url = (url) => {
  if (!url) return false
  return url.includes('.r2.dev') || url.includes('r2.cloudflarestorage.com')
}
