import { useEffect, useState } from 'react'

import product from '../starter.config.json'
import { Switch } from '@/components/Switch'
import { Button } from '@/components/ui/button'
import type { Mode, Settings } from '@/lib/decide'
import { askForSummary, type Summary } from '@/lib/summary'
import { useStored } from '@/lib/useStored'
import { changeSettings, explained, pausedUntil, settings } from '@/platform/storage'

/** Ask the current tab once a second. Null means it is not a YouTube page we can reach. */
function usePageSummary() {
  const [summary, setSummary] = useState<Summary | null | undefined>()
  useEffect(() => {
    let open = true
    const ask = async () => {
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
        const reply: Summary = await chrome.tabs.sendMessage(tab!.id!, askForSummary)
        if (open) setSummary(reply ?? null)
      } catch {
        if (open) setSummary(null)
      }
    }
    void ask()
    const timer = setInterval(() => void ask(), 1000)
    return () => {
      open = false
      clearInterval(timer)
    }
  }, [])
  return summary
}

function useNow() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  return now
}

function Explanation({ onAnswer }: { onAnswer: (yes: boolean) => void }) {
  return (
    <section
      aria-labelledby="explain"
      className="space-y-3 rounded-xl bg-secondary p-4 text-secondary-foreground"
    >
      <h2 id="explain" className="font-semibold">
        Before you turn this on
      </h2>
      <p>
        YouTube shows its AI label only after you open a video. To find it sooner, this extension
        asks YouTube about the videos on your screen, without your account or cookies.
      </p>
      <p>
        YouTube’s terms restrict automated requests, so it asks slowly and remembers the answers on
        this device. Nothing is sent anywhere else.
      </p>
      <div className="flex gap-2">
        <Button size="sm" onClick={() => onAnswer(true)}>
          Turn on
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onAnswer(false)}>
          Not now
        </Button>
      </div>
    </section>
  )
}

function ModeChoice({ mode, onChange }: { mode: Mode; onChange: (mode: Mode) => void }) {
  return (
    <fieldset className="flex items-center gap-4">
      <legend className="float-left flex-1 text-muted-foreground">When one is found</legend>
      {(['blur', 'hide'] as const).map((value) => (
        <label key={value} className="flex cursor-pointer items-center gap-1.5">
          <input
            type="radio"
            name="mode"
            className="accent-primary"
            checked={mode === value}
            onChange={() => onChange(value)}
          />
          {value === 'blur' ? 'Blur' : 'Hide'}
        </label>
      ))}
    </fieldset>
  )
}

function Counts({ summary, now }: { summary: Summary | null | undefined; now: Settings }) {
  if (summary === undefined) return <p className="text-muted-foreground">Counting…</p>
  if (summary === null) {
    return <p className="text-muted-foreground">Open or reload a YouTube tab to see the count.</p>
  }
  const rows: [string, number | null][] = [
    ['Shorts', now.hideShorts ? summary.shorts : null],
    ['Labelled AI', now.filterAi ? summary.ai : null],
    ['Your rules', summary.rules],
  ]
  return (
    <>
      <dl className="grid grid-cols-3 gap-2">
        {rows.map(([name, count]) => (
          <div key={name} className="flex flex-col-reverse rounded-xl bg-muted px-3 py-2">
            <dt className="text-xs text-muted-foreground">{name}</dt>
            <dd className="text-xl font-semibold tabular-nums">{count ?? 'Off'}</dd>
          </div>
        ))}
      </dl>
      {summary.checking > 0 && (
        <p className="text-xs text-muted-foreground">Checking {summary.checking} more…</p>
      )}
    </>
  )
}

export function App() {
  const [current, unreadable] = useStored(settings)
  const [read] = useStored(explained)
  const [paused] = useStored(pausedUntil)
  const [explaining, setExplaining] = useState(false)
  const [failed, setFailed] = useState(false)
  const summary = usePageSummary()
  const now = useNow()

  const save = (work: Promise<unknown>) => {
    setFailed(false)
    work.catch(() => setFailed(true))
  }
  const setAi = (on: boolean) => {
    if (on && !read) setExplaining(true)
    else save(changeSettings({ filterAi: on }))
  }
  const minutes = Math.ceil(((paused ?? 0) - now) / 60_000)

  return (
    <main className="w-84 space-y-5 p-5">
      <header className="flex items-center gap-3">
        <img src="/icon/48.png" width="28" height="28" alt="" />
        <h1 className="min-w-0 flex-1 text-base font-bold">{product.name}</h1>
      </header>

      {current && (
        <>
          <section className="space-y-4">
            <Switch
              label="Hide Shorts"
              note="Shorts links open in the normal player"
              checked={current.hideShorts}
              onChange={(hideShorts) => save(changeSettings({ hideShorts }))}
            />
            <Switch label="Filter videos labelled AI" checked={current.filterAi} onChange={setAi} />
            {explaining && (
              <Explanation
                onAnswer={(yes) => {
                  setExplaining(false)
                  if (!yes) return
                  save(explained.setValue(true).then(() => changeSettings({ filterAi: true })))
                }}
              />
            )}
            {current.filterAi && (
              <>
                <ModeChoice
                  mode={current.mode}
                  onChange={(mode) => save(changeSettings({ mode }))}
                />
                {minutes > 0 && (
                  <div role="status" className="space-y-2 rounded-xl bg-muted p-3">
                    <p>
                      YouTube did not answer, so label checks are paused for {minutes} min. Videos
                      not checked yet stay visible.
                    </p>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => save(pausedUntil.setValue(0))}
                    >
                      Try again now
                    </Button>
                  </div>
                )}
              </>
            )}
          </section>

          <section className="space-y-2">
            <h2 className="font-medium">On this page</h2>
            <Counts summary={summary} now={current} />
          </section>

          <p className="text-xs text-muted-foreground">
            YouTube does not label every AI video. To block a channel, point at one of its videos
            and use the filter button.
          </p>
        </>
      )}
      {(failed || unreadable) && (
        <p role="alert" className="text-destructive">
          Your settings could not be {unreadable ? 'read' : 'saved'}. Close this and try again.
        </p>
      )}
      <Button
        className="w-full"
        size="sm"
        variant="secondary"
        onClick={() => chrome.runtime.openOptionsPage()}
      >
        Settings and rules
      </Button>
    </main>
  )
}
