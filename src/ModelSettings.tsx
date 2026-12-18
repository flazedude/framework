import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowDownToLine,
  ArrowUpRight,
  Check,
  ChevronRight,
  Clapperboard,
  Copy,
  Film,
  Globe2,
  Image,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  MessageCircle,
  Network,
  PanelTopOpen,
  Settings2,
  ShieldCheck,
  Video,
  X,
} from 'lucide-react'
import {
  connection,
  currentAccount,
  providers,
  type Cloud as StudioCloud,
  type Page,
  type Provider,
  type SettingsReply,
} from './connections'
import links from './provider-links.json'
import { findMedia, isImage, type Project, type Recipe } from './model'
import { thumb, urlFor, loadImage, surface, toBlob } from './media/assets'
import { download } from './media/files'
import { Modal, MotionMark } from './ui'
import './connections.css'

const details = {
  gemini: {
    icon: Video,
    models: 'Omni Flash · Nano Banana 3',
    field: 'GEMINI_API_KEY',
    description:
      'Generate video with sound or create reference images. Eligible Google AI plans can claim monthly developer credits in AI Studio.',
  },
  runway: {
    icon: Film,
    models: 'Gen-4.5 · Video',
    field: 'RUNWAYML_API_SECRET',
    description:
      'Generate 720p clips from text or a start frame. Runway API credits are billed separately from the web subscription.',
  },
  huggingface: {
    icon: Clapperboard,
    models: 'Wan 2.2 · Video via fal',
    field: 'HF_TOKEN',
    description:
      'Use a token with Inference Providers permission. Eligible PRO and team credits apply first, then paid usage may apply. Routing goes through Hugging Face to fal.',
  },
  openai: {
    icon: Image,
    models: 'GPT Image 2.6 · Flare and Sunburst',
    field: 'OPENAI_API_KEY',
    description:
      'Generate and edit reference frames. The Images API uses API billing. Eligible ChatGPT plans may offer credits you can claim for a linked API organization.',
  },
}
const labels = { models: 'Models', plans: 'Subscriptions', network: 'Proxy' }
const icons = { models: Settings2, plans: MessageCircle, network: Network }
function Link({ to, children }: { to: keyof typeof links; children: ReactNode }) {
  return (
    <a className="external" href={links[to]} target="_blank" rel="noopener noreferrer">
      {children}
      <ArrowUpRight size={13} />
    </a>
  )
}
export function Usage() {
  return <Link to="usage">Manage usage</Link>
}

export function Connections({
  cloud,
  update,
  close,
  page = 'models',
  provider,
  openWeb,
  openPlanner,
}: {
  cloud: StudioCloud
  update: (state: StudioCloud) => void
  close: () => void
  page?: Page
  provider?: Provider
  openWeb: () => void
  openPlanner: () => void
}) {
  const [tab, setTab] = useState<Page>(page)
  const [expanded, setExpanded] = useState<Provider | undefined>(provider)
  const [value, setValue] = useState('')
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [welcome, setWelcome] = useState(false)
  const [results, setResults] = useState<SettingsReply['results']>()
  const stop = useRef<AbortController | null>(null)
  const desktop = cloud.mode === 'desktop'
  const editable = desktop && !cloud.locked
  const account = currentAccount(cloud)
  const saved = !!cloud.proxy.address
  const enabled = cloud.proxy.enabled
  useEffect(() => () => stop.current?.abort(), [])
  function reset(next: Page, key?: Provider) {
    setTab(next)
    setExpanded(key)
    setValue('')
    setStatus('')
    setError('')
    setResults(undefined)
  }
  function change(next: string) {
    setValue(next)
    setError('')
    setStatus('')
    setResults(undefined)
  }
  async function act(action: string, fields: Record<string, unknown> = {}) {
    if (busy) return
    setBusy(action)
    setStatus('')
    setError('')
    setResults(undefined)
    const controller = new AbortController()
    stop.current = controller
    try {
      const reply = await connection({ action, ...fields }, controller.signal)
      if (reply.settings) {
        update(reply.settings)
        setValue('')
        if (action === 'login' && currentAccount(reply.settings)?.sharing) {
          try {
            if (!localStorage.getItem('framework-plan-intro')) {
              localStorage.setItem('framework-plan-intro', '1')
              setWelcome(true)
            }
          } catch {
            setWelcome(true)
          }
        }
      }
      setStatus(reply.message || '')
      setResults(reply.results)
    } catch (err) {
      if (!controller.signal.aborted) setError((err as Error).message)
    } finally {
      setBusy('')
      stop.current = null
    }
  }
  if (welcome)
    return (
      <Modal title="You’re using your ChatGPT plan" close={() => setWelcome(false)}>
        <p>
          Drafting a shot list uses your ChatGPT allowance or available credits. You can review usage and change
          limits in ChatGPT settings.
        </p>
        <div className="modal-actions">
          <Usage />
          <button className="primary" onClick={() => setWelcome(false)}>
            Got it
          </button>
        </div>
      </Modal>
    )
  return (
    <Modal title="Model settings" className="model-settings connections" close={close} locked={!!busy}>
      <div className="connection-tabs" role="group" aria-label="Connection settings">
        {(Object.keys(labels) as Page[]).map(name => {
          const Icon = icons[name]
          return (
            <button key={name} disabled={!!busy} aria-pressed={name === tab} onClick={() => reset(name)}>
              <Icon size={15} />
              {labels[name]}
            </button>
          )
        })}
      </div>
      {cloud.locked && (
        <p className="connection-error" role="alert">
          Unlock your Mac keychain and reopen FrameWork to restore cloud access. Local models are available.
        </p>
      )}
      <fieldset disabled={!!busy} className="connection-body">
        {tab === 'models' && (
          <>
            <div className="provider-row local-row">
              <span className="provider-icon">
                <MotionMark />
              </span>
              <span>
                <strong>On this device</strong>
                <small>Depth Motion · Color Studio</small>
              </span>
              <span className="status-badge">Ready</span>
            </div>
            <div className="provider-caption">
              Cloud providers{' '}
              <span>{Object.keys(providers).filter(key => cloud[key as Provider]).length} of 4 configured</span>
            </div>
            {(Object.keys(providers) as Provider[]).map(key => {
              const { icon: Icon, models, field, description } = details[key]
              const selected = expanded === key
              const connected = cloud[key]
              return (
                <div key={key} className={'connection-row ' + key + (selected ? ' expanded' : '')}>
                  <button
                    className="provider-row"
                    aria-label={providers[key]}
                    aria-expanded={selected}
                    onClick={() => reset('models', selected ? undefined : key)}
                  >
                    <span className="provider-icon">
                      <Icon size={18} />
                    </span>
                    <span>
                      <strong>{providers[key]}</strong>
                      <small>{models}</small>
                    </span>
                    <span className={'status-badge' + (connected ? '' : ' inactive')}>
                      {connected ? 'Configured' : 'Setup required'}
                    </span>
                    <ChevronRight size={15} />
                  </button>
                  {selected && (
                    <div className="provider-detail">
                      <p>{description}</p>
                      <div className="link-row">
                        <Link to={key}>{key === 'huggingface' ? 'Create token' : 'Manage API keys'}</Link>
                        {key === 'openai' && <Link to="openaiCredits">Plan credits</Link>}
                        {key === 'gemini' && <Link to="googleCredits">Claim credits</Link>}
                        {key === 'huggingface' && <Link to="hfBilling">Check credits</Link>}
                      </div>
                      {editable ? (
                        <form
                          onSubmit={e => {
                            e.preventDefault()
                            if (value.trim()) void act('saveKey', { provider: key, value })
                          }}
                        >
                          <label className="connection-field">
                            <KeyRound size={15} />
                            <input
                              className="input"
                              type="password"
                              aria-label={providers[key] + ' API key'}
                              autoComplete="off"
                              spellCheck={false}
                              placeholder={
                                connected
                                  ? 'Saved securely · Paste a replacement'
                                  : key === 'huggingface'
                                    ? 'Paste your access token'
                                    : 'Paste your API key'
                              }
                              value={value}
                              onChange={e => change(e.target.value)}
                            />
                          </label>
                          <div className="connection-actions">
                            {connected && (
                              <button
                                type="button"
                                className="remove-link"
                                onClick={() => act('clearKey', { provider: key })}
                              >
                                Remove key
                              </button>
                            )}
                            <button
                              type="button"
                              className="secondary"
                              disabled={!connected && !value.trim()}
                              onClick={() => act('testKey', { provider: key, value })}
                            >
                              Test key
                            </button>
                            <button className="primary" type="submit" disabled={!value.trim()}>
                              Save key
                            </button>
                          </div>
                        </form>
                      ) : (
                        !desktop && (
                          <p>
                            Set <code>{field}</code> in the studio server’s private <code>.env</code> file and
                            restart it. The Mac app has a built-in key manager.
                          </p>
                        )
                      )}
                      {cloud.mode === 'server' && connected && (
                        <button className="secondary" onClick={() => act('testKey', { provider: key })}>
                          Test key
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
            {cloud.mode === 'offline' && (
              <p className="connection-hint">
                This file runs offline. <Link to="release">Get the Mac app or server</Link> to connect cloud
                models.
              </p>
            )}
            {editable && (
              <div className="secure-note">
                <LockKeyhole size={14} />
                Keys stay on this Mac, encrypted using Keychain.
              </div>
            )}
          </>
        )}
        {tab === 'plans' && (
          <>
            <div className="plan-card">
              <div className="plan-heading">
                <MessageCircle size={19} />
                <strong>ChatGPT</strong>
                <span className={'status-badge' + (account?.sharing ? '' : ' inactive')}>
                  {account?.sharing ? 'Connected' : 'Shot planning'}
                </span>
              </div>
              <p>
                Turn a brief into editable shot directions using an eligible ChatGPT plan. Image generation uses
                separate API billing.
              </p>
              {editable ? (
                <>
                  {cloud.profiles.length > 0 && (
                    <div className="profile-choice">
                      <select
                        aria-label="ChatGPT account"
                        value={account?.id || ''}
                        onChange={e => act('select', { profile: e.target.value })}
                      >
                        {!account && (
                          <option disabled value="">
                            Select an account
                          </option>
                        )}
                        {cloud.profiles.map(profile => (
                          <option key={profile.id} value={profile.id}>
                            {profile.label}
                            {profile.signedIn ? '' : ' (signed out)'}
                          </option>
                        ))}
                      </select>
                      {account?.signedIn && (
                        <button className="plain" onClick={() => act('logout', { profile: account.id })}>
                          Sign out
                        </button>
                      )}
                    </div>
                  )}
                  {account?.signedIn && !account.sharing && (
                    <p className="connection-error">Allow plan usage in ChatGPT settings, then reconnect.</p>
                  )}
                  <div className="link-row">
                    {account?.sharing ? (
                      <button className="primary" onClick={openPlanner}>
                        <Clapperboard />
                        Build a shot list
                      </button>
                    ) : (
                      <button
                        className="chat-signin"
                        data-oai-siwc-button=""
                        onClick={() => act('login', { profile: account?.id })}
                      >
                        Continue with ChatGPT
                      </button>
                    )}
                    {account && (
                      <button className="text-link" data-oai-siwc-button="" onClick={() => act('login')}>
                        Add account
                      </button>
                    )}
                    {account?.sharing && (
                      <button className="text-link" onClick={() => act('login', { profile: account.id })}>
                        Reconnect
                      </button>
                    )}
                    <Usage />
                  </div>
                </>
              ) : (
                <p>
                  <Link to="release">Get the Mac app</Link> to sign in with ChatGPT.
                </p>
              )}
            </div>
            <div className="provider-caption">Use plan credits</div>
            {(['huggingface', 'gemini', 'openai'] as const).map(key => {
              const Icon = details[key].icon
              return (
                <button
                  key={key}
                  className={'provider-row plan-row ' + key}
                  onClick={() => reset('models', key)}
                >
                  <span className="provider-icon">
                    <Icon size={17} />
                  </span>
                  <span>
                    <strong>
                      {key === 'huggingface'
                        ? 'Hugging Face PRO'
                        : key === 'gemini'
                          ? 'Google AI Pro or Ultra'
                          : 'OpenAI API credits'}
                    </strong>
                    <small>
                      {key === 'huggingface'
                        ? 'Use Inference Providers credits for Wan'
                        : key === 'gemini'
                          ? 'Claim developer credits for Gemini'
                          : 'Use eligible ChatGPT grants for GPT Image'}
                    </small>
                  </span>
                  <ChevronRight size={15} />
                </button>
              )
            })}
            <button className="provider-row plan-row" onClick={openWeb}>
              <span className="provider-icon">
                <PanelTopOpen size={17} />
              </span>
              <span>
                <strong>Use a web subscription</strong>
                <small>Copy a prompt, open the provider and import your result</small>
              </span>
              <ChevronRight size={15} />
            </button>
          </>
        )}
        {tab === 'network' && (
          <>
            <div className="proxy-summary">
              <span className="provider-icon">
                <Network size={20} />
              </span>
              <span>
                <strong>{enabled ? 'Proxy enabled' : 'Direct connection'}</strong>
                <small>{saved ? cloud.proxy.address : 'All cloud models'}</small>
              </span>
              {saved && editable && (
                <button
                  role="switch"
                  aria-checked={enabled}
                  aria-label="Enable proxy"
                  className="proxy-switch"
                  onClick={() => act('saveProxy', { enabled: !enabled })}
                >
                  <span />
                </button>
              )}
            </div>
            <p>
              One route for model requests, sign-in token exchanges, task checks and downloads. If the proxy
              fails, requests stop. Browser windows use your browser’s network settings.
            </p>
            {editable ? (
              <form
                onSubmit={event => {
                  event.preventDefault()
                  if (value.trim()) void act('saveProxy', { value, enabled: true })
                }}
              >
                <label className="proxy-label" htmlFor="proxy-address">
                  Proxy URL
                </label>
                <div className="connection-field">
                  <Globe2 size={15} />
                  <input
                    className="input"
                    id="proxy-address"
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    value={value}
                    placeholder={saved ? 'Paste a replacement URL' : 'socks5://127.0.0.1:1080'}
                    onChange={e => change(e.target.value)}
                  />
                </div>
                <p className="connection-hint">
                  SOCKS5, SOCKS5H, HTTP and HTTPS are supported. For a login, use{' '}
                  <code>socks5://user:pass@host:1080</code>. URL-encode special characters.
                </p>
                <div className="connection-actions">
                  {saved && (
                    <button type="button" className="remove-link" onClick={() => act('clearProxy')}>
                      Remove proxy
                    </button>
                  )}
                  <button
                    type="button"
                    className="secondary"
                    disabled={!saved && !value.trim()}
                    onClick={() => act('probe', { value })}
                  >
                    Test proxy
                  </button>
                  <button className="primary" disabled={!value.trim()} type="submit">
                    Save and enable
                  </button>
                </div>
                <div className="secure-note">
                  <ShieldCheck size={15} />
                  Testing sends no API keys or prompts. No generation is started.
                </div>
              </form>
            ) : (
              !desktop && (
                <>
                  <p>
                    Set <code>FRAMEWORK_PROXY=socks5://127.0.0.1:1080</code> in your private server{' '}
                    <code>.env</code> and restart. You can also enter a proxy URL in the{' '}
                    <Link to="release">Mac app</Link>.
                  </p>
                  {saved && (
                    <button className="secondary" onClick={() => act('probe')}>
                      Test proxy
                    </button>
                  )}
                </>
              )
            )}
            {results && (
              <div className="probe-results" role="status">
                {Object.entries(results).map(([key, ok]) => (
                  <div key={key} className={ok ? 'reached' : 'failed'}>
                    {ok ? <Check size={14} /> : <X size={14} />}
                    {key === 'chatgpt' ? 'ChatGPT' : providers[key as Provider]}
                    <span>{ok ? 'Reached' : 'Failed'}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </fieldset>
      {status && (
        <p className="connection-message" role="status">
          {status}
        </p>
      )}
      {error && (
        <p className="connection-error" role="alert">
          {error}
        </p>
      )}
      <div className="modal-actions connection-footer">
        {busy ? (
          <>
            <span role="status">
              <LoaderCircle size={14} className="spin" />
              {busy === 'login' ? 'Complete sign-in in your browser…' : 'Working…'}
            </span>
            <button className="secondary" onClick={() => stop.current?.abort()}>
              Cancel
            </button>
          </>
        ) : (
          <>
            <button className="route-label" onClick={() => reset('network')}>
              <Network size={14} />
              {enabled ? 'Proxy enabled' : 'Direct connection'}
            </button>
            <button className="secondary" onClick={close}>
              Done
            </button>
          </>
        )}
      </div>
    </Modal>
  )
}

export function WebPlan({
  p,
  recipe,
  close,
  upload,
}: {
  p: Project
  recipe: Recipe
  close: () => void
  upload: () => void
}) {
  const [copied, setCopied] = useState('')
  const [issue, setIssue] = useState('')
  const [target, setTarget] = useState<'flow' | 'runwayWeb' | 'chatgptWeb'>(
    isImage(recipe.engine) ? 'chatgptWeb' : 'flow',
  )
  const sites = { flow: 'Google Flow', runwayWeb: 'Runway', chatgptWeb: 'ChatGPT Images' }
  return (
    <Modal title="Use a web subscription" className="web-plan" close={close}>
      <p>
        Use your provider’s own website and plan. Copy the prompt and download any references you want to
        upload. Browser traffic uses your browser’s network settings.
      </p>
      <select
        aria-label="Provider website"
        value={target}
        onChange={e => setTarget(e.target.value as typeof target)}
      >
        {Object.entries(sites).map(([key, name]) => (
          <option value={key} key={key}>
            {name}
          </option>
        ))}
      </select>
      <textarea
        className="input"
        aria-label="Prompt to copy"
        value={recipe.prompt}
        readOnly
        placeholder="Add a prompt on the canvas or start on the provider site."
        onFocus={e => e.target.select()}
      />
      <div className="link-row">
        <button
          className="secondary"
          disabled={!recipe.prompt.trim()}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(recipe.prompt)
              setCopied('Copied')
            } catch {
              setIssue('Select the text above and copy it with your keyboard.')
            }
          }}
        >
          <Copy />
          {copied || 'Copy prompt'}
        </button>
        {recipe.frames.map((id, i) => {
          const source = findMedia(p, id)
          if (!source) return null
          return (
            <button
              className="web-frame"
              key={i}
              title={'Save frame ' + (i + 1)}
              aria-label={'Save frame ' + (i + 1)}
              onClick={async () => {
                try {
                  const image = await loadImage(urlFor(source)!)
                  const ctx = surface(image.width, image.height)
                  ctx.drawImage(image, 0, 0)
                  download(
                    await toBlob(ctx.canvas, 'image/jpeg', 0.95),
                    'FrameWork-reference-' + (i + 1) + '.jpg',
                  )
                } catch {
                  setIssue('Could not save this reference.')
                }
              }}
            >
              <img src={thumb(source)} alt="" />
              <ArrowDownToLine size={14} />
            </button>
          )
        })}
      </div>
      {issue && <p role="alert">{issue}</p>}
      <p>
        <Link to={target}>Open {sites[target]}</Link> in your browser. Save the finished file, then bring it
        back to the canvas.
      </p>
      <div className="modal-actions">
        <button className="primary" onClick={upload}>
          Import result
        </button>
      </div>
    </Modal>
  )
}
