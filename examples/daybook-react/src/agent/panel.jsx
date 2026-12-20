// Agent status, disconnect control and approval dialog. Rendered into the
// header only while an agent is connected or asking for approval.
import { useEffect, useRef } from 'react'

const copy = {
  page: {
    title: 'Allow an agent in this tab?',
    body: 'An assistant running in this browser asked to use Daybook. It can read your tasks, change them and guide you through the screen.',
    duration: 'Approval lasts 30 minutes in this browser, including other Daybook tabs. Disconnect at any time to revoke it.'
  },
  bridge: {
    title: 'Connect a local agent?',
    body: 'A program on this computer asked to use Daybook in this tab. It can read your tasks, change them and guide you through the screen.',
    duration: 'The link lasts until you disconnect or close this tab. It survives a reload of this tab.'
  }
}

export function Panel({ request, status, onAllow, onDecline, onDisconnect }) {
  const dialog = useRef()
  useEffect(() => {
    const node = dialog.current
    if (request && !node.open) node.showModal()
    if (!request && node.open) node.close()
  }, [request])
  const text = request && copy[request.kind]
  return (
    <div className="agent-link">
      {status && <span id="agent-status" role="status" data-state={status.state}>{status.text}</span>}
      {status && <button type="button" id="channel" onClick={onDisconnect}>Disconnect</button>}
      <dialog id="invite" ref={dialog} aria-labelledby="invite-title"
        onKeyDown={(event) => event.stopPropagation()}
        onCancel={(event) => { event.preventDefault(); onDecline() }}>
        {text && <>
          <h2 id="invite-title">{text.title}</h2>
          <p>{text.body}</p>
          <p id="duration">{text.duration}</p>
          <div>
            <button type="button" onClick={onDecline}>Not now</button>
            <button type="button" className="primary" onClick={onAllow}>Allow</button>
          </div>
        </>}
      </dialog>
    </div>
  )
}
