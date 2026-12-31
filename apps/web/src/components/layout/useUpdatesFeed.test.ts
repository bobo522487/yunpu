import { describe, expect, it } from 'vitest'
import type { LatestUpdateItem } from '@/features/dashboard/api'
import {
  formatUpdateTime,
  mergeAndSortUpdatesFeed,
  parseUpdatesScopeFromPathname,
} from './useUpdatesFeed'

function makeItem(overrides: Partial<LatestUpdateItem>): LatestUpdateItem {
  return {
    id: 'u1',
    tag: 'updated',
    tagLabel: '更新',
    title: '测试动态',
    summary: '',
    occurredAt: '2026-12-30T10:00:00.000Z',
    isPinned: false,
    targetKind: 'article',
    targetId: 'a1',
    ...overrides,
  } as LatestUpdateItem
}

describe('useUpdatesFeed pure helpers', () => {
  it('parses family scope vs global scope from pathname', () => {
    expect(parseUpdatesScopeFromPathname('/projects/proj-123/books')).toEqual({
      scopedProjectId: 'proj-123',
      isFamilyScope: true,
    })
    expect(parseUpdatesScopeFromPathname('/projects')).toEqual({
      scopedProjectId: '',
      isFamilyScope: false,
    })
    expect(parseUpdatesScopeFromPathname('/account/profile')).toEqual({
      scopedProjectId: '',
      isFamilyScope: false,
    })
  })

  it('merges multiple projects, keeps pinned items first, then sorts newest first', () => {
    const result = mergeAndSortUpdatesFeed([
      {
        projectId: 'p1',
        projectName: '毛台陈氏',
        unreadCount: 2,
        latestUpdates: [
          makeItem({ id: 'old', occurredAt: '2026-12-28T08:00:00.000Z' }),
          makeItem({
            id: 'pinned',
            isPinned: true,
            occurredAt: '2026-12-20T08:00:00.000Z',
          }),
        ],
      },
      {
        projectId: 'p2',
        projectName: '颍川宗谱',
        unreadCount: 0,
        latestUpdates: [
          makeItem({ id: 'newest', occurredAt: '2026-12-30T12:00:00.000Z' }),
        ],
      },
    ])

    expect(result.unreadCount).toBe(2)
    expect(result.projectIdsWithUnread).toEqual(['p1'])
    expect(result.items.map((i) => i.id)).toEqual(['pinned', 'newest', 'old'])
    expect(result.items[1]?.sourceProjectName).toBe('颍川宗谱')
  })

  it('formats countdown days and relative timestamps', () => {
    const now = new Date('2026-12-30T12:00:00.000Z')
    expect(formatUpdateTime(makeItem({ daysUntil: 0 }), now)).toBe('今天')
    expect(formatUpdateTime(makeItem({ daysUntil: 1 }), now)).toBe('明天')
    expect(formatUpdateTime(makeItem({ daysUntil: 5 }), now)).toBe('5 天后')
    expect(
      formatUpdateTime(makeItem({ occurredAt: '2026-12-30T11:59:40.000Z' }), now)
    ).toBe('刚刚')
    expect(
      formatUpdateTime(makeItem({ occurredAt: '2026-12-30T11:45:00.000Z' }), now)
    ).toBe('15 分钟前')
    expect(
      formatUpdateTime(makeItem({ occurredAt: '2026-12-30T09:00:00.000Z' }), now)
    ).toBe('3 小时前')
  })
})
