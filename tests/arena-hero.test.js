import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import ArenaHero from '../src/views/games/ArenaHero.vue'
import { fighters } from '../src/lib/arcade'

it('选角与升级复用同一组件时，所有部件同步切换到对应角色的素材', async () => {
  const hero = mount(ArenaHero)
  const sheets = new Set()
  for (const [index, fighter] of fighters.entries()) {
    await hero.setProps({ hero: index, rank: index + 1 })
    const parts = hero.findAll('image').map(part => part.attributes('href'))
    expect(parts.length, fighter.name).toBeGreaterThan(0)
    expect(new Set(parts).size, fighter.name).toBe(1)
    expect(existsSync('public' + parts[0]), fighter.name).toBe(true)
    sheets.add(parts[0])
  }
  expect(sheets.size).toBe(fighters.length)
  hero.unmount()
})
