import { newTask } from '@dingen/core'
import { describe, expect, it } from 'vitest'
import {
  checklistProgress,
  fieldLayout,
  fieldValues,
  type KeyInput,
  listKeyAction,
  NEW_TASK_FIELDS,
  openFields,
  panelMode,
  rowClickAction,
  stillAdded,
  taskParamOf,
  withTaskParam,
} from './taskPanel.js'

const base: KeyInput = {
  key: 'ArrowDown',
  modified: false,
  typing: false,
  inPopup: false,
  inPanel: false,
  onPanel: false,
  inList: false,
  onButton: false,
  selected: null,
  open: null,
  ids: ['a', 'b', 'c'],
}
const key = (k: Partial<KeyInput>) => listKeyAction({ ...base, ...k })

describe('panelMode', () => {
  it('sits beside the list from 1200px, over it from 720px, full screen below', () => {
    expect(panelMode(1400)).toBe('side')
    expect(panelMode(1200)).toBe('side')
    expect(panelMode(1199)).toBe('overlay')
    expect(panelMode(1000)).toBe('overlay')
    expect(panelMode(720)).toBe('overlay')
    expect(panelMode(719)).toBe('full')
    expect(panelMode(390)).toBe('full')
  })
})

describe('listKeyAction', () => {
  it('moves the selection with the arrows, starting at the top', () => {
    expect(key({})).toEqual({ kind: 'move', id: 'a' })
    expect(key({ selected: 'a' })).toEqual({ kind: 'move', id: 'b' })
    expect(key({ key: 'ArrowUp', selected: 'b' })).toEqual({ kind: 'move', id: 'a' })
    expect(key({ key: 'ArrowUp' })).toEqual({ kind: 'move', id: 'a' })
  })

  it('stops at the ends and does nothing in an empty list', () => {
    expect(key({ selected: 'c' })).toBeNull()
    expect(key({ key: 'ArrowUp', selected: 'a' })).toBeNull()
    expect(key({ ids: [] })).toBeNull()
  })

  it('moves with the panel open, from the list or from the panel itself', () => {
    expect(key({ selected: 'a', open: 'a' })).toEqual({ kind: 'move', id: 'b' })
    expect(key({ selected: 'a', open: 'a', onPanel: true })).toEqual({ kind: 'move', id: 'b' })
  })

  it('leaves the arrows alone while typing or inside the panel', () => {
    expect(key({ selected: 'a', open: 'a', typing: true, inPanel: true })).toBeNull()
    expect(key({ selected: 'a', open: 'a', inPanel: true })).toBeNull()
    expect(key({ selected: 'a', typing: true })).toBeNull()
  })

  it('ignores keys with a modifier or inside a popup', () => {
    expect(key({ modified: true })).toBeNull()
    expect(key({ inPopup: true })).toBeNull()
    expect(key({ key: 'Escape', open: 'a', inPopup: true })).toBeNull()
  })

  it('opens the selection with Enter, unless a button takes the Enter itself', () => {
    expect(key({ key: 'Enter', selected: 'b' })).toEqual({ kind: 'open', id: 'b' })
    expect(key({ key: 'Enter', selected: 'b', onButton: true })).toBeNull()
    expect(key({ key: 'Enter', selected: 'b', open: 'b' })).toBeNull()
    expect(key({ key: 'Enter' })).toBeNull()
  })

  it('closes the panel with Escape, also from a field in it, and keeps the selection', () => {
    expect(key({ key: 'Escape', selected: 'a', open: 'a' })).toEqual({ kind: 'close' })
    expect(key({ key: 'Escape', open: 'a', inPanel: true, typing: true })).toEqual({
      kind: 'close',
    })
  })

  it('clears the selection with Escape when the panel is closed', () => {
    expect(key({ key: 'Escape', selected: 'a' })).toEqual({ kind: 'deselect' })
    expect(key({ key: 'Escape' })).toBeNull()
    // A field in the list (renaming a heading) keeps its own Escape.
    expect(key({ key: 'Escape', selected: 'a', typing: true })).toBeNull()
  })

  it('deletes the selection and selects the next row, or the one before the last', () => {
    expect(key({ key: 'Backspace', selected: 'b' })).toEqual({
      kind: 'delete',
      id: 'b',
      next: 'c',
    })
    expect(key({ key: 'Delete', selected: 'c' })).toEqual({ kind: 'delete', id: 'c', next: 'b' })
    expect(key({ key: 'Delete', selected: 'a', ids: ['a'] })).toEqual({
      kind: 'delete',
      id: 'a',
      next: null,
    })
  })

  it('does not delete from the panel or while typing', () => {
    expect(key({ key: 'Backspace', selected: 'a', open: 'a', onPanel: true })).toBeNull()
    expect(key({ key: 'Backspace', selected: 'a', open: 'a', inPanel: true })).toBeNull()
    expect(key({ key: 'Backspace', selected: 'a', typing: true })).toBeNull()
    expect(key({ key: 'Backspace', selected: 'x' })).toBeNull()
  })

  it('deletes the open task only with focus in the list', () => {
    expect(key({ key: 'Delete', selected: 'a', open: 'a' })).toBeNull()
    expect(key({ key: 'Delete', selected: 'a', open: 'a', inList: true })).toEqual({
      kind: 'delete',
      id: 'a',
      next: 'b',
    })
  })
})

describe('task parameter', () => {
  it('sets and clears ?task= and keeps other parameters', () => {
    expect(withTaskParam('', 'abc')).toBe('?task=abc')
    expect(withTaskParam('?task=abc', 'def')).toBe('?task=def')
    expect(withTaskParam('?task=abc', null)).toBe('')
    expect(withTaskParam('?x=1&task=abc', null)).toBe('?x=1')
    expect(withTaskParam('?x=1', 'abc')).toBe('?x=1&task=abc')
  })

  it('reads the open task', () => {
    expect(taskParamOf('?task=abc')).toBe('abc')
    expect(taskParamOf('?task=')).toBeNull()
    expect(taskParamOf('')).toBeNull()
  })
})

describe('rowClickAction', () => {
  it('selects with a mouse while the panel is closed', () => {
    expect(rowClickAction(false, false)).toBe('select')
  })
  it('opens on a touch screen', () => {
    expect(rowClickAction(true, false)).toBe('open')
  })
  it('shows the clicked task when the panel is already open', () => {
    expect(rowClickAction(false, true)).toBe('open')
  })
  it('selects a range with Shift and adds or removes with Cmd or Ctrl, panel open or not', () => {
    expect(rowClickAction(false, false, { range: true })).toBe('range')
    expect(rowClickAction(false, true, { range: true })).toBe('range')
    expect(rowClickAction(false, false, { toggle: true })).toBe('toggle')
    expect(rowClickAction(false, true, { toggle: true })).toBe('toggle')
  })
  it('adds or removes with a tap in selection mode on a touch screen', () => {
    expect(rowClickAction(true, false, { selecting: true })).toBe('toggle')
  })
})

describe('listKeyAction with several tasks', () => {
  it('extends the selection with Shift+Arrow', () => {
    expect(key({ shift: true, selected: 'a' })).toEqual({ kind: 'extend', direction: 'down' })
    expect(key({ key: 'ArrowUp', shift: true, selected: 'b' })).toEqual({
      kind: 'extend',
      direction: 'up',
    })
    expect(key({ shift: true, ids: [] })).toBeNull()
  })

  it('does not open the panel with Enter', () => {
    expect(key({ key: 'Enter', selected: 'b', count: 2 })).toBeNull()
    expect(key({ key: 'Enter', selected: 'b', count: 1 })).toEqual({ kind: 'open', id: 'b' })
  })

  it('clears the selection with Escape', () => {
    expect(key({ key: 'Escape', selected: 'b', count: 3 })).toEqual({ kind: 'deselect' })
    expect(key({ key: 'Escape', selected: null, count: 2 })).toEqual({ kind: 'deselect' })
  })

  it('deletes all of them with Backspace or Delete', () => {
    expect(key({ key: 'Backspace', selected: 'b', count: 2 })).toEqual({
      kind: 'deleteSelection',
    })
    expect(key({ key: 'Delete', selected: 'b', count: 2, inList: true })).toEqual({
      kind: 'deleteSelection',
    })
    expect(key({ key: 'Backspace', selected: 'b', count: 2, typing: true })).toBeNull()
  })
})

describe('fieldValues', () => {
  const inbox = newTask({ title: 'New' })

  it('gives a new inbox task no values at all', () => {
    expect(Object.values(fieldValues(inbox)).some(Boolean)).toBe(false)
  })

  it('reads notes, checklist, When, list and tags', () => {
    const full = {
      ...inbox,
      notes: 'Call first',
      when: { kind: 'anytime' as const },
      projectId: 'p',
      tagIds: ['t'],
    }
    expect(fieldValues(full, { checklist: 2 })).toMatchObject({
      notes: true,
      checklist: true,
      when: true,
      list: true,
      tags: true,
    })
    expect(fieldValues({ ...inbox, areaId: 'a' }).list).toBe(true)
  })

  it('counts the notes as typed, ahead of the saved task', () => {
    expect(fieldValues(inbox, { notes: 'typing' }).notes).toBe(true)
    expect(fieldValues({ ...inbox, notes: 'saved' }, { notes: '  ' }).notes).toBe(false)
  })
})

describe('fieldLayout', () => {
  const inbox = newTask({ title: 'New' })
  const plain = newTask({ title: 'Plain', when: { kind: 'anytime' } })
  const dated = newTask({ title: 'Dated', when: { kind: 'date', date: '2026-11-13' } })

  it('shows nothing for a new task and offers every field in order', () => {
    expect(fieldLayout(inbox, [], true)).toEqual({
      shown: [],
      addable: [
        'notes',
        'checklist',
        'when',
        'deadline',
        'repeat',
        'duration',
        'list',
        'tags',
        'assignee',
      ],
      sections: [],
    })
  })

  it('offers a time only for a task with a date', () => {
    expect(fieldLayout(dated, [], true).addable).toContain('time')
    expect(fieldLayout(plain, [], true).addable).not.toContain('time')
    expect(fieldLayout(plain, ['time'], true).shown).toEqual(['when'])
  })

  it('offers assigning only when there is someone to assign to', () => {
    expect(fieldLayout(plain, [], false).addable).not.toContain('assignee')
    expect(fieldLayout({ ...plain, assigneeId: 'agent:a' }, [], false).shown).toContain('assignee')
  })

  it('shows fields with a value, in their sections, and keeps them out of the Add row', () => {
    const full = {
      ...dated,
      notes: 'Bring the keys',
      reminder: { daysBefore: 0, time: '09:00' },
      deadline: '2026-11-20',
      templateId: 'tpl',
      assigneeId: 'me',
      duration: 30,
      areaId: 'a',
      tagIds: ['t'],
    }
    expect(fieldLayout(full, [], true, { checklist: 1 })).toEqual({
      shown: [
        'notes',
        'checklist',
        'when',
        'time',
        'deadline',
        'repeat',
        'duration',
        'list',
        'tags',
        'assignee',
      ],
      addable: [],
      sections: ['notes', 'checklist', 'planning', 'organization'],
    })
  })

  it('shows a section only when one of its fields shows', () => {
    expect(fieldLayout(plain, [], true).sections).toEqual(['planning'])
    expect(fieldLayout({ ...inbox, tagIds: ['t'] }, [], true).sections).toEqual(['organization'])
    expect(fieldLayout(inbox, [], true, { checklist: 3 }).sections).toEqual(['checklist'])
  })

  it('shows a just added field before it has a value', () => {
    for (const f of ['notes', 'checklist', 'when', 'list', 'tags', 'deadline'] as const) {
      const layout = fieldLayout(inbox, [f], true)
      expect(layout.shown).toEqual([f])
      expect(layout.addable).not.toContain(f)
    }
  })

  it('does not start repeating a completed task', () => {
    const done = { ...plain, status: 'completed' as const }
    expect(fieldLayout(done, [], false).addable).not.toContain('repeat')
    expect(fieldLayout({ ...done, templateId: 'tpl' }, [], false).shown).toContain('repeat')
  })

  it('offers a duration for any task and shows it once it has one', () => {
    expect(fieldLayout({ ...inbox, duration: 15 }, [], false).shown).toEqual(['duration'])
    expect(fieldLayout(inbox, ['duration'], false).shown).toEqual(['duration'])
    expect(stillAdded({ ...inbox, duration: 15 }, ['duration'])).toEqual([])
  })

  it('forgets an added field once it has a value, so clearing it hides it again', () => {
    const withDeadline = { ...inbox, deadline: '2026-11-20' }
    expect(stillAdded(withDeadline, ['deadline', 'repeat'])).toEqual(['repeat'])
    expect(fieldLayout(inbox, stillAdded(withDeadline, ['deadline']), true).shown).toEqual([])
    expect(stillAdded(inbox, ['notes', 'checklist'], { notes: 'x', checklist: 1 })).toEqual([])
    expect(stillAdded({ ...inbox, tagIds: ['t'] }, ['tags', 'list'])).toEqual(['list'])
  })
})

describe('checklistProgress', () => {
  it('counts the done items out of all of them', () => {
    expect(checklistProgress([])).toEqual({ done: 0, total: 0 })
    expect(
      checklistProgress([{ done: true }, { done: false }, { done: false }, { done: false }]),
    ).toEqual({ done: 1, total: 4 })
    expect(checklistProgress([{ done: true }, { done: true }])).toEqual({ done: 2, total: 2 })
  })
})

describe('a task just created with New task', () => {
  const inbox = newTask({ title: '' })

  it('opens Notes, When and List, empty and ready to fill in; the rest stays in Add', () => {
    expect(NEW_TASK_FIELDS).toEqual(['notes', 'when', 'list'])
    const layout = fieldLayout(inbox, openFields([], true), true)
    expect(layout.shown).toEqual(['notes', 'when', 'list'])
    expect(layout.addable).toEqual([
      'checklist',
      'deadline',
      'repeat',
      'duration',
      'tags',
      'assignee',
    ])
    expect(layout.sections).toEqual(['notes', 'planning', 'organization'])
  })

  it('keeps a field the user added on top of them, once', () => {
    expect(openFields(['tags', 'when'], true)).toEqual(['tags', 'when', 'notes', 'list'])
  })

  it('opens nothing extra for a task that was not just created', () => {
    expect(openFields(['tags'], false)).toEqual(['tags'])
    expect(fieldLayout(inbox, openFields([], false), true).shown).toEqual([])
  })
})
