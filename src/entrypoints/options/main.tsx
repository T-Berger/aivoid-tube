import { useEffect, useState, type ReactNode } from 'react'

import product from '../../../starter.config.json'
import { Button } from '@/components/ui/button'
import { renderPage } from '@/lib/render'
import { useStored } from '@/lib/useStored'
import { clearAnswers, countAnswers, removeRule, rules } from '@/platform/storage'

function RuleList(props: {
  title: string
  empty: string
  items: { id: string; name: string; detail: string; href: string }[]
  onUndo: (id: string) => void
}) {
  return (
    <section className="space-y-3 rounded-2xl bg-background p-6">
      <h2 className="font-semibold">
        {props.title}{' '}
        <span className="font-normal text-muted-foreground">{props.items.length}</span>
      </h2>
      {props.items.length === 0 ? (
        <p className="text-muted-foreground">{props.empty}</p>
      ) : (
        <ul aria-label={props.title} className="divide-y divide-border">
          {props.items.map((item) => (
            <li key={item.id} className="flex items-center gap-4 py-2">
              <a
                className="min-w-0 flex-1 wrap-anywhere hover:underline"
                href={item.href}
                target="_blank"
                rel="noreferrer"
              >
                {item.name}{' '}
                {item.detail && <span className="text-muted-foreground">{item.detail}</span>}
              </a>
              <Button
                size="sm"
                variant="secondary"
                aria-label={'Undo: ' + item.name}
                onClick={() => props.onUndo(item.id)}
              >
                Undo
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function SavedAnswers({ report }: { report: (work: Promise<unknown>) => void }) {
  const [count, setCount] = useState<number | null>(null)
  useEffect(() => {
    void countAnswers().then(setCount, () => {})
  }, [])
  return (
    <section className="space-y-3 rounded-2xl bg-background p-6">
      <h2 className="font-semibold">Remembered videos</h2>
      <p className="text-muted-foreground">
        Label checks are remembered for up to 30 days so YouTube is not asked twice. The list
        includes videos that only appeared on your screen, and it never leaves this device.
      </p>
      <div className="flex items-center gap-4">
        <Button
          size="sm"
          variant="secondary"
          disabled={!count}
          onClick={() => report(clearAnswers().then(() => setCount(0)))}
        >
          Clear remembered videos
        </Button>
        <span role="status" className="text-muted-foreground">
          {count === null ? '' : count + ' remembered'}
        </span>
      </div>
    </section>
  )
}

function Page({ title }: { title: ReactNode }) {
  const [list, unreadable] = useStored(rules)
  const [failed, setFailed] = useState(false)
  const report = (work: Promise<unknown>) => {
    setFailed(false)
    work.catch(() => setFailed(true))
  }
  const channel = (item: { id: string; name: string; handle: string }) => ({
    id: item.id,
    name: item.name,
    detail: item.handle,
    href: 'https://www.youtube.com/channel/' + item.id,
  })
  return (
    <main className="min-h-screen bg-muted p-6">
      <div className="mx-auto max-w-2xl space-y-6 py-10">
        <h1 className="text-2xl font-semibold">{title}</h1>
        {(failed || unreadable) && (
          <p role="alert" className="text-destructive">
            Your rules could not be {unreadable ? 'read' : 'changed'}. Reload this page.
          </p>
        )}
        {list && (
          <>
            <RuleList
              title="Blocked channels"
              empty="Point at a video on YouTube and use the filter button to block its channel."
              items={list.blocked.map(channel)}
              onUndo={(id) => report(removeRule('blocked', id))}
            />
            <RuleList
              title="Always allowed channels"
              empty="These channels stay visible even when YouTube labels a video AI."
              items={list.allowed.map(channel)}
              onUndo={(id) => report(removeRule('allowed', id))}
            />
            <RuleList
              title="Hidden videos"
              empty="Single videos you hide appear here."
              items={list.videos.map((video) => ({
                id: video.id,
                name: video.title,
                detail: '',
                href: 'https://www.youtube.com/watch?v=' + video.id,
              }))}
              onUndo={(id) => report(removeRule('videos', id))}
            />
            <p className="text-muted-foreground">
              With the AI filter off, blocked channels are hidden only where YouTube names the
              channel on the video. Shorts and the list beside a playing video do not name it.
            </p>
          </>
        )}
        <SavedAnswers report={report} />
      </div>
    </main>
  )
}

const title = product.name + ' · Settings and rules'
renderPage(title, <Page title={title} />)
