import { useState, useEffect, useCallback } from 'react'

interface UpdateInfo {
  version: string
  releaseDate?: string
  releaseName?: string
}

interface DownloadProgress {
  percent: number
  bytesPerSecond: number
  total: number
  transferred: number
}

export default function UpdateNotification() {
  const [state, setState] = useState<'idle' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'error'>('idle')
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null)
  const [progress, setProgress] = useState(0)
  const [errorMessage, setErrorMessage] = useState('')
  const [dismissed, setDismissed] = useState(false)

  const api = (window as any).electronAPI

  const handleInstall = useCallback(() => {
    if (api?.installUpdate) {
      api.installUpdate()
    }
  }, [api])

  const handleSkip = useCallback(() => {
    if (updateInfo && api?.skipVersion) {
      api.skipVersion(updateInfo.version)
    }
    setDismissed(true)
  }, [api, updateInfo])

  const handleDismiss = useCallback(() => {
    setDismissed(true)
  }, [])

  useEffect(() => {
    if (!api) return

    api.onUpdateChecking(() => {
      setState('checking')
    })

    api.onUpdateAvailable((info: UpdateInfo) => {
      setUpdateInfo(info)
      setState('available')
      setDismissed(false)
    })

    api.onUpdateNotAvailable(() => {
      setState('idle')
    })

    api.onUpdateDownloadProgress((p: DownloadProgress) => {
      setState('downloading')
      setProgress(p.percent)
    })

    api.onUpdateDownloaded((info: UpdateInfo) => {
      setUpdateInfo(info)
      setState('downloaded')
    })

    api.onUpdateError((err: { message: string }) => {
      setErrorMessage(err.message)
      setState('error')
    })
  }, [api])

  useEffect(() => {
    if (api?.checkForUpdates) {
      const timer = setTimeout(() => {
        api.checkForUpdates()
      }, 5000)
      return () => clearTimeout(timer)
    }
  }, [api])

  if (!api || dismissed || state === 'idle' || state === 'checking') return null

  return (
    <div className="fixed bottom-4 right-4 z-[9999] max-w-sm w-full animate-slide-up">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden">
        {state === 'available' && (
          <div className="p-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-indigo-100 flex items-center justify-center flex-shrink-0">
                <svg className="w-5 h-5 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-slate-900">Update Available</p>
                <p className="text-xs text-slate-500 mt-0.5">Version {updateInfo?.version} is downloading...</p>
              </div>
              <button onClick={handleDismiss} className="text-slate-400 hover:text-slate-600">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="mt-3 h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-indigo-500 rounded-full animate-pulse" style={{ width: '30%' }}></div>
            </div>
          </div>
        )}

        {state === 'downloading' && (
          <div className="p-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
                <svg className="w-5 h-5 text-blue-600 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-slate-900">Downloading Update</p>
                <p className="text-xs text-slate-500 mt-0.5">{progress}% complete</p>
              </div>
              <span className="text-xs font-medium text-blue-600">{progress}%</span>
            </div>
            <div className="mt-3 h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-blue-500 rounded-full transition-all duration-300" style={{ width: `${progress}%` }}></div>
            </div>
          </div>
        )}

        {state === 'downloaded' && (
          <div className="p-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-green-100 flex items-center justify-center flex-shrink-0">
                <svg className="w-5 h-5 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-slate-900">Update Ready</p>
                <p className="text-xs text-slate-500 mt-0.5">Version {updateInfo?.version} downloaded</p>
              </div>
            </div>
            <div className="mt-3 flex gap-2">
              <button onClick={handleInstall} className="flex-1 px-3 py-1.5 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 transition-colors">
                Restart & Install
              </button>
              <button onClick={handleSkip} className="px-3 py-1.5 text-sm text-slate-500 hover:text-slate-700 transition-colors">
                Skip
              </button>
            </div>
          </div>
        )}

        {state === 'error' && (
          <div className="p-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
                <svg className="w-5 h-5 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-slate-900">Update Error</p>
                <p className="text-xs text-slate-500 mt-0.5">{errorMessage}</p>
              </div>
              <button onClick={handleDismiss} className="text-slate-400 hover:text-slate-600">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
