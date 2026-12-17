export function download(data: Blob, filename: string) {
  const url = URL.createObjectURL(data)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30000)
}
export function plainName(input: string) {
  return (
    input
      .replace(/[<>:"/\\|?*]/g, '-')
      .trim()
      .slice(0, 100) || 'FrameWork'
  )
}
