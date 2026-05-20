import { useState, useEffect } from 'react'
import { checkForAndroidUpdate, type UpdateInfo } from '../services/updateChecker'

export default function AndroidUpdateNotification() {
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null)
  const [downloading, setDownloading] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (dismissed || updateInfo) return
    const isMobile = /Android/i.test(navigator.userAgent)
    if (!isMobile) return

    const timer = setTimeout(async () => {
      const info = await checkForAndroidUpdate()
      if (info?.isNewer) {
        setUpdateInfo(info)
      }
    }, 6000)

    return () => clearTimeout(timer)
  }, [dismissed, updateInfo])

  const handleDownload = async () => {
    if (!updateInfo?.apkUrl) return
    setDownloading(true)
    setError('')

    try {
      const { Capacitor } = await import('@capacitor/core')
      const { Browser } = await import('@capacitor/browser')

      if (Capacitor.isNativePlatform()) {
        await Browser.open({ url: updateInfo.apkUrl })
      } else {
        window.open(updateInfo.apkUrl, '_blank')
      }
    } catch (err: any) {
      setError(err.message || 'Download failed')
    } finally {
      setDownloading(false)
    }
  }

  const handleDismiss = () => {
    setDismissed(true)
  }

  if (!updateInfo || dismissed) return null

  return (
    <div className="fixed inset-0 z-[9999] flex items-end justify-center p-4 bg-black/40" onClick={handleDismiss}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden" onClick={e => e.stopPropagation()}>
        <div className="p-5">
          <div className="w-14 h-14 mx-auto rounded-full bg-indigo-100 flex items-center justify-center">
            <svg className="w-7 h-7 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
          </div>
          <h3 className="mt-3 text-lg font-bold text-center text-slate-900">Update Available</h3>
          <p className="mt-1 text-sm text-center text-slate-500">
            Version {updateInfo.version} is now available
          </p>
          {updateInfo.releaseNotes && (
            <div className="mt-3 p-3 bg-slate-50 rounded-lg max-h-24 overflow-y-auto">
              <p className="text-xs text-slate-600 whitespace-pre-wrap line-clamp-4">{updateInfo.releaseNotes}</p>
            </div>
          )}
          {error && (
            <p className="mt-2 text-xs text-red-500 text-center">{error}</p>
          )}
          <div className="mt-4 flex gap-2">
            <button onClick={handleDismiss} className="flex-1 px-4 py-2.5 text-sm font-medium text-slate-600 bg-slate-100 rounded-xl hover:bg-slate-200 transition-colors">
              Later
            </button>
            <button onClick={handleDownload} disabled={downloading} className="flex-1 px-4 py-2.5 text-sm font-medium text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 disabled:opacity-50 transition-colors">
              {downloading ? 'Opening...' : 'Update Now'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
