const GITHUB_OWNER = 'AbdallahSelim'
const GITHUB_REPO = 'SelimManagement-'
const CURRENT_VERSION = __APP_VERSION__ || '1.0.0'

export interface UpdateInfo {
  version: string
  apkUrl: string
  releaseDate: string
  releaseNotes: string
  isNewer: boolean
}

export async function checkForAndroidUpdate(): Promise<UpdateInfo | null> {
  try {
    const response = await fetch(
      `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`,
      {
        headers: {
          Accept: 'application/vnd.github.v3+json',
        },
      }
    )

    if (!response.ok) return null

    const release = await response.json()
    const tagVersion = release.tag_name.replace(/^v/, '')
    const apkAsset = release.assets.find(
      (a: any) => a.name.endsWith('.apk') || a.content_type === 'application/vnd.android.package-archive'
    )

    if (!apkAsset) return null

    const isNewer = compareVersions(tagVersion, CURRENT_VERSION) > 0

    return {
      version: tagVersion,
      apkUrl: apkAsset.browser_download_url,
      releaseDate: release.published_at,
      releaseNotes: release.body || '',
      isNewer,
    }
  } catch {
    return null
  }
}

function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const na = pa[i] || 0
    const nb = pb[i] || 0
    if (na > nb) return 1
    if (na < nb) return -1
  }
  return 0
}
