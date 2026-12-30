import { beforeEach, describe, expect, it } from 'vitest'
import { BAR_MOVES_ON, barRowsOnEdge, moveBarTo, readBarBeside, readBarEdges } from './shellLayout'

// Checkpoint 109: bars on one edge share a row side by side, or stack.
// Checkpoint 114: whole-bar moves are off (BAR_MOVES_ON); these run again when it is on.
describe.skipIf(!BAR_MOVES_ON)('bar rows on an edge', () => {
  beforeEach(() => localStorage.clear())

  it('joins a row next to a bar, at its end or its start', () => {
    moveBarTo('sidebar', 'top', 'end', 'top')
    expect(barRowsOnEdge('top')).toEqual([['top', 'sidebar']])
    moveBarTo('sidebar', 'top', 'start', 'top')
    expect(barRowsOnEdge('top')).toEqual([['sidebar', 'top']])
  })

  it('a new row stacks, and leaving a row gives the mate the whole row', () => {
    moveBarTo('sidebar', 'top', 'start', 'top')
    moveBarTo('sidebar', 'top', 'inner')
    expect(barRowsOnEdge('top')).toEqual([['top'], ['sidebar']])
    moveBarTo('sidebar', 'top', 'start', 'top')
    moveBarTo('sidebar', 'left')
    expect(barRowsOnEdge('top')).toEqual([['top']])
    expect(readBarEdges().sidebar).toBe('left')
    expect(readBarBeside()).toEqual([])
  })

  it('a hidden row-mate takes no room', () => {
    moveBarTo('sidebar', 'top', 'end', 'top')
    expect(barRowsOnEdge('top', undefined, undefined, undefined, k => k === 'top')).toEqual([['sidebar']])
  })
})
