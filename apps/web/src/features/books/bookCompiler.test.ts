import type { ProjectionDto, RelationDto } from '@yunpu/shared'
import assert from 'node:assert/strict'
import { test } from 'vitest'
import type { TreeItem } from '../../components/common/Tree/types'
import {
  buildLineageGraphIndex,
  type IndexPerson,
} from '../lineage/domain/lineageGraphIndex'
import type { PersonRecord } from '../lineage/types'
import { compileBookEdition } from './bookCompiler'
import type { BookRecord, CatalogLineageNode } from './types'

function person(
  id: string,
  name: string,
  generation: number,
  gender: 'male' | 'female' = 'male',
  fatherId: string | null = null
): PersonRecord {
  return {
    id,
    branchId: 'chart-1',
    name,
    surname: '陈',
    gender,
    generation: generation + 1,
    status: 'living',
    fatherId,
  }
}

function relation(
  id: string,
  fromPersonId: string,
  toPersonId: string,
  kind: RelationDto['kind']
): RelationDto {
  return {
    id,
    projectId: 'project-1',
    fromPersonId,
    toPersonId,
    kind,
    fromRoleLabel: null,
    toRoleLabel: null,
    sortOrder: null,
    isPrimary: true,
    note: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
}

function projection(personId: string, generation: number): ProjectionDto {
  return { personId, primaryPath: `p:${personId}`, generation }
}

const lineageLeaf: CatalogLineageNode = {
  id: 'lineage-1',
  nodeType: 'lineage',
  totalTitle: '陈氏世系',
  eyebrowTitle: '世系',
  chartId: 'chart-1',
  chartName: '陈氏图谱',
  startMemberId: 'root',
  startMemberName: '陈父',
  descendantScope: 'all',
  indexConfig: { enabled: true, inToc: true, tocTitle: '族丁检索表' },
  diaoxianConfig: { enabled: true, inToc: true, tocTitle: '吊线图' },
  shixiConfig: { enabled: true, inToc: true, tocTitle: '谱系表' },
}

function makeBook(): BookRecord {
  const emptySection = {
    code: 'preface' as const,
    label: '卷首',
    hint: '',
    collapsed: false,
    items: [],
  }
  return {
    id: 'book-1',
    bookName: '陈氏族谱',
    headerName: '陈氏族谱',
    hallName: '追远堂',
    volumeNo: '卷一',
    editor: '编委会',
    compilationDate: '2026-01-01',
    updatedAt: '2026-01-01T00:00:00.000Z',
    sections: {
      preface: emptySection,
      body: { ...emptySection, code: 'body' as const, label: '正文' },
      lineage: {
        ...emptySection,
        code: 'lineage' as const,
        label: '谱系',
        items: [lineageLeaf],
      },
      appendix: { ...emptySection, code: 'appendix' as const, label: '附录' },
    },
    layoutConfig: {
      bindingStyle: 'thread',
      lineageStyle: 'euler',
      paperSize: 'a4_210x297',
      borderStyle: 'double',
      fontFamily: 'song',
      density: 'standard',
      fishtailStyle: 'black',
      showHallName: true,
      showHeaderName: true,
      pageNumberStyle: 'arabic',
    },
  }
}

test('compileBookEdition reads parent, spouse and child data from LineageGraphIndex', () => {
  const persons = [
    person('root', '陈父', 0, 'male'),
    person('child', '陈子', 1, 'male', 'root'),
    person('spouse', '王氏', 1, 'female'),
    person('grandchild', '陈孙', 2, 'male', 'child'),
  ]
  const index = buildLineageGraphIndex({
    persons: persons as unknown as IndexPerson[],
    relations: [
      relation('r-parent-child', 'root', 'child', 'biological_parent'),
      relation(
        'r-parent-grandchild',
        'child',
        'grandchild',
        'biological_parent'
      ),
      relation('r-marriage', 'child', 'spouse', 'spouse'),
    ],
    projections: persons.map(({ id }) => {
      const gen = id === 'root' ? 0 : id === 'child' || id === 'spouse' ? 1 : 2
      return projection(id, gen)
    }),
  })
  const lineageTree: TreeItem[] = [
    { id: 'chart-1', type: 'chart', children: [], data: { name: '陈氏图谱' } },
  ]
  const edition = compileBookEdition({
    projectId: 'project-1',
    book: makeBook(),
    articlesByKey: {},
    lineageTree,
    personsByChart: { 'project-1::chart-1': persons },
    index,
    projectSurname: '陈',
  })

  const indexPage = edition.pages.find((page) => page.type === 'lineage_index')
  assert.ok(indexPage?.indexRows?.length, 'lineage index page must be emitted')
  assert.equal(
    indexPage.indexRows?.find((row) => row.name === '陈子')?.fatherName,
    '陈父'
  )
  assert.equal(
    indexPage.indexRows?.find((row) => row.name === '陈父')?.fatherName,
    '—'
  )

  const treePage = edition.pages.find((page) => page.type === 'lineage_tree')
  assert.ok(treePage?.treePersons?.length, 'lineage tree page must be emitted')
  assert.equal(
    treePage.treePersons?.find((p) => p.id === 'child')?.fatherId,
    'root'
  )
  assert.equal(
    treePage.treePersons?.find((p) => p.id === 'root')?.fatherId,
    null
  )

  const tablePage = edition.pages.find((page) => page.type === 'lineage_table')
  const childEntry = tablePage?.lineageEntries?.find(
    (entry) => entry.id === 'child'
  )
  assert.ok(childEntry)
  assert.equal(childEntry.fatherName, '陈父')
  assert.equal(childEntry.spousesText, '王氏')
  assert.deepEqual(childEntry.childrenNames, ['陈孙'])
})
