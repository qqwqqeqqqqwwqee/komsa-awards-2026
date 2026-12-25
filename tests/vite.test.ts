import { writeFile, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolveConfig } from 'vite'
import { expect, it } from 'vitest'

it('берёт префикс адресов из файла окружения выбранной сборки', async () => {
  const mode = `base-check-${process.pid}-${Date.now()}`
  const envFile = new URL(`../.env.${mode}.local`, import.meta.url)
  await writeFile(envFile, 'VITE_BASE_PATH=/komsa-awards-check/\n', { flag: 'wx' })
  try {
    const config = await resolveConfig({ configFile: fileURLToPath(new URL('../vite.config.ts', import.meta.url)), mode }, 'build')
    expect(config.base).toBe('/komsa-awards-check/')
  } finally {
    await rm(envFile)
  }
})
