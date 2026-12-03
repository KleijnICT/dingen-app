import { useEffect, useRef } from 'react'
import type { MoveQuestion as Question } from '../dnd.js'
import { useT } from '../i18n/index.js'

/**
 * Asks before a drop moves tasks into another project's or area's group
 * (spec/entities.md §11). Move has focus, so Enter confirms; Escape or a click
 * outside cancels and leaves the tasks where they were.
 */
export function MoveQuestion({
  question,
  onAnswer,
}: {
  question: Question
  onAnswer: (move: boolean) => void
}) {
  const t = useT()
  const move = useRef<HTMLButtonElement>(null)
  useEffect(() => move.current?.focus(), [])
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      onAnswer(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onAnswer])

  const { tasks, target } = question
  const name =
    target === null
      ? null
      : target.kind === 'project'
        ? target.project?.title || t('project.untitled')
        : target.area?.title || t('area.untitled')
  const one = tasks.length === 1
  const task = tasks[0]?.title || t('task.untitled')
  const text =
    name === null
      ? one
        ? t('move.questionOut', { task })
        : t('move.questionOutMany', { n: tasks.length })
      : one
        ? t('move.question', { task, target: name })
        : t('move.questionMany', { n: tasks.length, target: name })

  return (
    <div
      className="settings-backdrop move-question-backdrop"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onAnswer(false)
      }}
    >
      <div className="move-question" role="alertdialog" aria-modal="true" aria-label={text}>
        <p>{text}</p>
        <div className="delete-question-buttons">
          <button type="button" className="button-secondary" onClick={() => onAnswer(false)}>
            {t('confirm.cancel')}
          </button>
          <button
            type="button"
            className="button-primary"
            ref={move}
            onClick={() => onAnswer(true)}
          >
            {t('move.confirm')}
          </button>
        </div>
      </div>
    </div>
  )
}
