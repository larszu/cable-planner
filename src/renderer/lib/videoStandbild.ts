// #1376 — Aus einer Videodatei ein Standbild machen, damit ein Clip (etwa
// ein Greenscreen-Take) wie ein Bild auf einen Mischer-Eingang passt. Der
// Browser decodiert selbst; was er nicht abspielen kann (ProRes, DNxHR in
// manchen Containern), liefert `null`.

export const istVideo = (f: File): boolean =>
  /^video\//.test(f.type) || /\.(mp4|m4v|mov|webm|ogv|mkv)$/i.test(f.name)

/** Ein Bild aus dem Clip: bei einer Sekunde, kuerzere Clips in der Mitte. */
export async function standbildAusVideo(datei: File, zeitpunktS = 1): Promise<File | null> {
  const url = URL.createObjectURL(datei)
  const video = document.createElement('video')
  video.muted = true
  video.preload = 'auto'
  video.src = url
  try {
    await new Promise<void>((ok, fehler) => {
      video.onloadedmetadata = () => ok()
      video.onerror = () => fehler(new Error('video'))
    })
    const ziel = Number.isFinite(video.duration) && video.duration < zeitpunktS * 2 ? video.duration / 2 : zeitpunktS
    await new Promise<void>((ok, fehler) => {
      video.onseeked = () => ok()
      video.onerror = () => fehler(new Error('video'))
      video.currentTime = ziel
    })
    if (!video.videoWidth || !video.videoHeight) return null
    const c = document.createElement('canvas')
    c.width = video.videoWidth
    c.height = video.videoHeight
    c.getContext('2d')?.drawImage(video, 0, 0)
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.92))
    if (!blob) return null
    return new File([blob], `${datei.name.replace(/\.[^.]+$/, '')}.jpg`, { type: 'image/jpeg' })
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}
