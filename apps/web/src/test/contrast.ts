export function rgb(value: string): [number, number, number] {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = value
  ctx.fillRect(0, 0, 1, 1)
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
  return [r, g, b]
}

export function contrast(a: string, b: string): number {
  const luminance = ([r, g, b]: [number, number, number]) => {
    const channels = [r, g, b].map((channel) => {
      const value = channel / 255
      return value <= 0.03928
        ? value / 12.92
        : Math.pow((value + 0.055) / 1.055, 2.4)
    })
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
  }
  const [l1, l2] = [luminance(rgb(a)), luminance(rgb(b))].sort(
    (x, y) => y - x
  )
  return (l1 + 0.05) / (l2 + 0.05)
}

export const THEME_MATRIX = [
  { name: 'default light', preset: 'default', dark: false },
  { name: 'default dark', preset: 'default', dark: true },
  { name: 'solar-dusk light', preset: 'solar-dusk', dark: false },
  { name: 'solar-dusk dark', preset: 'solar-dusk', dark: true },
] as const

export function setTheme(preset: string, dark: boolean) {
  document.documentElement.dataset.preset = preset
  document.documentElement.classList.toggle('dark', dark)
}
