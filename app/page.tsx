'use client'

import { useState, useEffect, useRef } from 'react'
import { parseLocal, toYMD, endDateOf, todayYMD } from '@/lib/dates'
import { downloadTaskReport, type ReportTask } from '@/lib/taskReport'

// ── Palette ───────────────────────────────────────────────────────────────────
// Every color is a CSS variable defined in app/globals.css, so the light and
// dark themes switch by changing <html data-theme> without re-rendering.
const P = {
  bg:           'var(--bg)',
  surface:      'var(--surface)',
  surface2:     'var(--surface-2)',
  surface3:     'var(--surface-3)',
  border:       'var(--border)',
  borderStrong: 'var(--border-strong)',
  nav:          'var(--nav)',
  navText:      'var(--nav-text)',
  navDim:       'var(--nav-dim)',
  gold:         'var(--gold)',
  goldLight:    'var(--gold-light)',
  goldDark:     'var(--gold-dark)',
  goldText:     'var(--gold-text)',   // gold that stays readable as text in both themes
  goldSoft:     'var(--gold-soft)',
  text:         'var(--text)',
  textDim:      'var(--text-dim)',
  textFaint:    'var(--text-faint)',
  textDark:     'var(--on-gold)',     // text on gold backgrounds
  success:      'var(--success)',
  successSoft:  'var(--success-soft)',
  successBorder:'var(--success-border)',
  danger:       'var(--danger)',
  dangerText:   'var(--danger-text)',
  dangerSoft:   'var(--danger-soft)',
  dangerBorder: 'var(--danger-border)',
  purple:       'var(--purple)',
  purpleSoft:   'var(--purple-soft)',
  purpleBorder: 'var(--purple-border)',
  thBg:         'var(--th-bg)',
  thBgAlt:      'var(--th-bg-alt)',
  rowEven:      'var(--row-even)',
  rowOdd:       'var(--row-odd)',
  mA:           'var(--grid-a)',
  mAWknd:       'var(--grid-a-wk)',
  mB:           'var(--grid-b)',
  mBWknd:       'var(--grid-b-wk)',
  gridLine:     'var(--grid-line)',
  todayBg:      'var(--today-bg)',
  todayLine:    'var(--today-line)',
} as const

// Bar color for days that have evidence: orange, clearly apart from the gold bar.
const EVIDENCE_BAR = 'linear-gradient(180deg,#fb923c,#ea580c)'

// ── Note color themes ─────────────────────────────────────────────────────────
// One accent per type; background and text are mixed with the theme surface/text.
const noteTheme = (accent: string, label: string) => ({
  accent, label, border: accent,
  bg:   `color-mix(in srgb, ${accent} 10%, var(--surface))`,
  text: `color-mix(in srgb, ${accent} 55%, var(--text))`,
})
const NC = {
  purple: noteTheme('#7c3aed', 'General'),
  green:  noteTheme('#16a34a', 'Avance'),
  blue:   noteTheme('#2563eb', 'Info'),
  yellow: noteTheme('#ca8a04', 'Alerta'),
  red:    noteTheme('#dc2626', 'Urgente'),
} as const
type NoteColor = keyof typeof NC

// ── Row heights (px) ──────────────────────────────────────────────────────────
const ROW_H   = 42
const HDR1_H  = 24
const DAY_COL = 32

// ── Task name truncation ────────────────────────────────────────────────────
const NAME_MAX_CHARS = 30
function truncateName(name: string): { text: string; truncated: boolean } {
  if (name.length <= NAME_MAX_CHARS) return { text: name, truncated: false }
  return { text: name.slice(0, NAME_MAX_CHARS).trimEnd() + '…', truncated: true }
}

// ── Types ─────────────────────────────────────────────────────────────────────
type NoteEntry = {
  id: string
  taskId: string
  text: string
  color: string
  author: string
  createdAt: string
}
type DayNoteMeta = { id: string; date: string }
// missing: the server no longer has the file on disk (fileUrl is then empty).
type DayNoteFileEntry = { id: string; fileUrl: string; fileType: string; fileName: string; missing?: boolean }
type DayNoteFull = {
  id: string; taskId: string; date: string
  title: string; text: string
  files: DayNoteFileEntry[]
  author: string; createdAt: string
}
type PendingFile = { fileUrl: string; fileType: string; fileName: string }
type Task = {
  id: string
  name: string
  startDate: string
  duration: number
  notes: string
  completed: boolean
  completedAt: string | null
  archived: boolean
  archivedAt: string | null
  noteEntries: NoteEntry[]
  dayNotes: DayNoteMeta[]
}
type PendingNote = { author: string; color: NoteColor; text: string }
const BLANK_PENDING: PendingNote = { author: '', color: 'purple', text: '' }
type Meeting = { id: string; name: string; reason: string; date: string; time: string; createdAt: string }

// ── Date labels ───────────────────────────────────────────────────────────────
const MONTH_ES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']
const MONTH_AB = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic']
const DAY_AB   = ['Dom','Lun','Mar','Mié','Jue','Vie','Sáb']

function fmtCol(ymd: string, fmt: 'short'|'long'): string {
  const d = parseLocal(ymd)
  if (fmt === 'short')
    return `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${String(d.getFullYear()).slice(2)}`
  return `${DAY_AB[d.getDay()]}/${MONTH_AB[d.getMonth()]}/${d.getFullYear()}`
}
function fmtCell(ymd: string, fmt: 'short'|'long'): string {
  const d = parseLocal(ymd)
  if (fmt === 'short')
    return `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${String(d.getFullYear()).slice(2)}`
  return `${d.getDate()} ${MONTH_AB[d.getMonth()]} ${d.getFullYear()}`
}
function fmtNoteDate(iso: string): string {
  const d = new Date(iso)
  return `${d.getDate()} ${MONTH_AB[d.getMonth()]} ${String(d.getFullYear()).slice(2)}, ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`
}

const PASSWORD = 'admin123'
const MAX_FILE_SIZE_MB = 50

// ── Left-panel column widths ───────────────────────────────────────────────────
// Multiples of 4px: at 125/150/175 % display scaling every column edge then lands on a
// whole device pixel, so the pinned columns' gold divider lines up with the one under
// the table instead of being rounded half a pixel off.
const W = { num: 44, name: 272, start: 96, days: 64, end: 96, actions: 152 }

// ── Shared styles ─────────────────────────────────────────────────────────────
const inp: React.CSSProperties = {
  width:'100%', background:P.surface, border:`1px solid ${P.borderStrong}`,
  borderRadius:'10px', color:P.text, fontSize:'14px',
  padding:'11px 13px', outline:'none', boxSizing:'border-box',
}
const lbl: React.CSSProperties = {
  display:'block', fontSize:'11px', fontWeight:'800', color:P.textDim,
  marginBottom:'6px', textTransform:'uppercase', letterSpacing:'1.2px',
}
const overlay: React.CSSProperties = {
  position:'fixed', inset:0, background:'var(--overlay)', backdropFilter:'blur(3px)',
  display:'flex', alignItems:'center', justifyContent:'center', zIndex:1000,
}
const modal: React.CSSProperties = {
  background:P.surface, border:`1px solid ${P.border}`, borderTop:`4px solid ${P.gold}`,
  borderRadius:'16px', padding:'28px 32px', width:'420px', maxWidth:'93vw',
  boxShadow:'var(--shadow-lg)', color:P.text,
}
function btnGold(flex?: boolean): React.CSSProperties {
  return {
    background:P.gold, color:P.textDark, border:'none', borderRadius:'10px',
    padding:'11px 20px', fontSize:'13px', fontWeight:'800',
    textTransform:'uppercase', letterSpacing:'1.2px',
    cursor:'pointer', flex: flex ? 1 : undefined,
  }
}
function btnGhost(flex?: boolean): React.CSSProperties {
  return {
    background:P.surface, color:P.text, border:`1px solid ${P.borderStrong}`,
    borderRadius:'10px', padding:'11px 20px', fontSize:'14px',
    fontWeight:'600', cursor:'pointer', flex: flex ? 1 : undefined,
  }
}
// Rounded outline button, like the shortcut buttons of the reference design.
const pillBtn: React.CSSProperties = {
  background:P.surface, color:P.text, border:`1px solid ${P.borderStrong}`,
  borderRadius:'999px', padding:'5px 12px', fontSize:'12px', fontWeight:'600',
  display:'inline-flex', alignItems:'center', gap:'6px', whiteSpace:'nowrap',
}
// Section heading inside modals: dark text with a gold bar on its left.
function ModalTitle({ children, color = P.gold }: { children: React.ReactNode; color?: string }) {
  return (
    <div style={{ display:'flex', alignItems:'center', gap:'12px', marginBottom:'22px' }}>
      <div style={{ width:'4px', height:'24px', background:color, borderRadius:'2px', flexShrink:0 }} />
      <h2 style={{ color:P.text, fontSize:'18px', fontWeight:'800', letterSpacing:'0.3px', flex:1 }}>{children}</h2>
    </div>
  )
}

function SunIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  )
}
function MoonIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
    </svg>
  )
}
function CalendarIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" />
    </svg>
  )
}

// Placeholder for an evidence file the server no longer has on disk.
function MissingFile({ name, compact }: { name: string; compact?: boolean }) {
  return (
    <div title={`${name} — archivo no disponible en el servidor`} style={{
      width:'100%', height:'100%', display:'flex', flexDirection:'column',
      alignItems:'center', justifyContent:'center', gap: compact ? '2px' : '6px',
      padding:'6px', boxSizing:'border-box', textAlign:'center', color:'var(--text-dim)',
    }}>
      <svg width={compact ? 18 : 26} height={compact ? 18 : 26} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="2" /><path d="m3 3 18 18" />
      </svg>
      <span style={{ fontSize: compact ? '9px' : '11px', fontWeight:600 }}>No disponible</span>
      {!compact && (
        <span style={{ fontSize:'10px', opacity:0.75, maxWidth:'100%', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{name}</span>
      )}
    </div>
  )
}

function DownloadIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" />
    </svg>
  )
}

function SparkIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
      <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />
    </svg>
  )
}

type SummaryResult = {
  text: string
  source: 'ai' | 'rules'
  warning?: string
  totals: { activas: number; completadas: number; enCurso: number; vencidas: number; porIniciar: number; archivadas: number }
}

// Renders the summary format: "## Heading", "- bullet" and plain paragraphs.
function SummaryText({ text }: { text: string }) {
  const blocks: React.ReactNode[] = []
  let bullets: string[] = []
  const flush = () => {
    if (!bullets.length) return
    blocks.push(
      <ul key={`ul${blocks.length}`} style={{ margin:'0 0 12px', paddingLeft:'18px', display:'flex', flexDirection:'column', gap:'5px' }}>
        {bullets.map((b, i) => <li key={i} style={{ color:P.text, fontSize:'13px', lineHeight:1.5 }}>{b}</li>)}
      </ul>,
    )
    bullets = []
  }
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (line.startsWith('- ')) { bullets.push(line.slice(2)); continue }
    flush()
    if (!line) continue
    if (line.startsWith('#')) {
      blocks.push(
        <h3 key={`h${blocks.length}`} style={{ color:P.goldText, fontSize:'12px', fontWeight:'700', letterSpacing:'1px', textTransform:'uppercase', margin:'16px 0 8px' }}>
          {line.replace(/^#+\s*/, '')}
        </h3>,
      )
    } else {
      blocks.push(<p key={`p${blocks.length}`} style={{ color:P.text, fontSize:'13px', lineHeight:1.6, margin:'0 0 12px' }}>{line}</p>)
    }
  }
  flush()
  return <div>{blocks}</div>
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function GanttPage() {
  const [tasks,          setTasks]          = useState<Task[]>([])
  const [pendingNotes,   setPendingNotes]   = useState<Record<string, PendingNote>>({})
  const [isLoggedIn,     setIsLoggedIn]     = useState(false)
  const [showLogin,      setShowLogin]      = useState(false)
  const [password,       setPassword]       = useState('')
  const [loginError,     setLoginError]     = useState('')
  const [showTaskModal,  setShowTaskModal]  = useState(false)
  const [editingTask,    setEditingTask]    = useState<Task | null>(null)
  const [form,           setForm]           = useState<{name:string;startDate:string;duration:number|'';notes:string;changeNote:string;completed:boolean;completedAt:string;archived:boolean}>({name:'',startDate:'',duration:5,notes:'',changeNote:'',completed:false,completedAt:'',archived:false})
  const [expandedNames,  setExpandedNames]  = useState<Set<string>>(new Set())
  const [theme,          setTheme]          = useState<'light'|'dark'>('light')
  const [today,          setToday]          = useState(todayYMD)
  const [infoTaskId,     setInfoTaskId]     = useState<string | null>(null)
  const [colorMenuOpen,  setColorMenuOpen]  = useState(false)
  const [mounted,        setMounted]        = useState(false)
  const [activeDayCell,  setActiveDayCell]  = useState<{ task: Task; date: string } | null>(null)
  const [activeDayNote,  setActiveDayNote]  = useState<DayNoteFull | null>(null)
  const [dayNoteLoading, setDayNoteLoading] = useState(false)
  const [dayNoteMode,    setDayNoteMode]    = useState<'view'|'add'|'edit'>('view')
  const [dayNoteForm,    setDayNoteForm]    = useState<{ title: string; text: string }>({ title: '', text: '' })
  const [pendingFiles,   setPendingFiles]   = useState<PendingFile[]>([])
  const [savingEvidence, setSavingEvidence] = useState(false)
  const [previewFile,    setPreviewFile]    = useState<DayNoteFileEntry | PendingFile | null>(null)
  const [showJuntaModal, setShowJuntaModal] = useState(false)
  const [juntaForm,      setJuntaForm]      = useState<{ name: string; reason: string; date: string; time: string }>({ name:'', reason:'', date:'', time:'' })
  const [juntaSaving,    setJuntaSaving]    = useState(false)
  const [juntaSaved,     setJuntaSaved]     = useState(false)
  const [showJuntasList, setShowJuntasList] = useState(false)
  const [meetings,       setMeetings]       = useState<Meeting[]>([])
  const [meetingsLoading,setMeetingsLoading]= useState(false)
  const [showArchivedList, setShowArchivedList] = useState(false)
  const [pdfLoadingId,   setPdfLoadingId]   = useState<string | null>(null)
  const [showSummary,    setShowSummary]    = useState(false)
  const [summary,        setSummary]        = useState<SummaryResult | null>(null)
  const [summaryLoading, setSummaryLoading] = useState(false)
  const [summaryError,   setSummaryError]   = useState('')
  const [summaryCopied,  setSummaryCopied]  = useState(false)

  useEffect(() => {
    setMounted(true)
    setTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')
    if (sessionStorage.getItem('gantt_auth') === '1') setIsLoggedIn(true)
    fetch('/api/tasks')
      .then(r => r.json())
      .then((data: Task[]) => setTasks(data.map(t => ({ ...t, noteEntries: t.noteEntries ?? [], dayNotes: t.dayNotes ?? [] }))))
      .catch(() => setTasks([]))
  }, [])

  // Wheel / touchpad (Photoshop-style):
  //  - plain scroll only moves the rows up and down, even if the touchpad
  //    gesture drifts sideways;
  //  - Ctrl + scroll (or Shift + scroll) moves the timeline sideways:
  //    up → left, down → right, wherever the pointer is, and the page never zooms.
  // Native window listener because React's onWheel is passive and can't preventDefault.
  // The chart hides its own horizontal scrollbar (overflow-x: hidden still allows
  // scrollLeft); a separate bar under the timeline, starting at the gold divider,
  // stays in sync with it — see hScrollRef below.
  const ganttRef = useRef<HTMLDivElement>(null)
  const hScrollRef = useRef<HTMLDivElement>(null)
  const [ganttViewW, setGanttViewW] = useState(0)
  useEffect(() => {
    const el = ganttRef.current
    if (!el) return
    // Inside an open modal (overlays are position:fixed) the wheel behaves normally.
    const inModal = (node: EventTarget | null) => {
      for (let n = node instanceof Element ? node : null; n; n = n.parentElement)
        if (getComputedStyle(n).position === 'fixed') return true
      return false
    }
    // Smooth sideways scrolling: each wheel step moves a target, and every frame the
    // chart glides a fixed share of the remaining distance toward it (ease-out).
    // Quick successive steps keep extending the same glide instead of stuttering.
    let target = 0, raf = 0, lastTime = 0, written = 0
    const glide = (now: number) => {
      // ~22 % of the remaining distance per 60 fps frame, adjusted to the real frame time.
      const dt = lastTime ? Math.min(now - lastTime, 50) : 16.7
      lastTime = now
      // Someone else moved it (scrollbar drag, keyboard): stop and let them win.
      if (Math.abs(el.scrollLeft - written) > 2) { raf = 0; return }
      const cur = el.scrollLeft
      const step = (target - cur) * (1 - Math.pow(0.78, dt / 16.7))
      if (Math.abs(target - cur) < 1) { el.scrollLeft = target; raf = 0; return }
      el.scrollLeft = cur + step
      // scrollLeft snaps to device pixels; if this step was too small to move, finish.
      if (el.scrollLeft === cur) { el.scrollLeft = target; raf = 0; return }
      written = el.scrollLeft
      raf = requestAnimationFrame(glide)
    }
    const scrollSideways = (px: number) => {
      if (!raf) { target = el.scrollLeft; lastTime = 0; written = el.scrollLeft }
      target = Math.max(0, Math.min(el.scrollWidth - el.clientWidth, target + px))
      if (!raf) raf = requestAnimationFrame(glide)
    }

    // Listens on the whole window so Ctrl + scroll moves the timeline wherever the
    // pointer is (task info, dates, the scrollbar, the title…) and never zooms the page.
    const onWheel = (e: WheelEvent) => {
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1 // lines/pages → px
      if (e.ctrlKey || e.shiftKey) {
        if (inModal(e.target)) {
          if (e.ctrlKey) e.preventDefault() // no page zoom from a modal either
          return
        }
        e.preventDefault()
        const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX
        scrollSideways(delta * unit * 1.2)
        return
      }
      if (e.deltaX === 0 || !el.contains(e.target as Node)) return // plain vertical scroll: browser does it
      // Touchpad gesture over the chart with a sideways component: keep only the vertical part.
      e.preventDefault()
      el.scrollTop += e.deltaY * unit
    }
    window.addEventListener('wheel', onWheel, { passive: false })
    // Width of the visible chart (without its vertical scrollbar), to size the timeline scrollbar.
    const ro = new ResizeObserver(() => setGanttViewW(el.clientWidth))
    ro.observe(el)
    return () => { window.removeEventListener('wheel', onWheel); ro.disconnect(); cancelAnimationFrame(raf) }
  }, [mounted])
  // Timeline scrollbar, drawn by hand: a native one is dropped by Windows (it
  // snaps back) when the pointer strays too far from it mid-drag. This one
  // captures the pointer, so the drag follows the mouse until the button is
  // released, wherever the cursor goes.
  const tlThumbRef = useRef<HTMLDivElement>(null)
  const tlDrag = useRef<{ pointerId: number; startX: number; startLeft: number } | null>(null)
  const MIN_THUMB = 48
  // Thumb geometry from the chart's current scroll state.
  const tlMetrics = () => {
    const g = ganttRef.current, track = hScrollRef.current
    if (!g || !track) return null
    const range = g.scrollWidth - g.clientWidth
    const trackW = track.clientWidth
    // Visible share of the timeline only (the pinned task columns don't scroll).
    // The track is exactly as wide as the visible timeline.
    const visible = trackW / Math.max(1, range + trackW)
    const thumbW = Math.min(trackW, Math.max(MIN_THUMB, trackW * visible))
    return { g, range, trackW, thumbW, free: Math.max(1, trackW - thumbW) }
  }
  // Mirrors the chart's position onto the thumb (written to the DOM directly,
  // so scrolling never re-renders the page).
  const syncFromGantt = () => {
    const m = tlMetrics(), thumb = tlThumbRef.current
    if (!m || !thumb) return
    thumb.style.width = `${m.thumbW}px`
    thumb.style.transform = `translateX(${m.range > 0 ? m.free * m.g.scrollLeft / m.range : 0}px)`
  }
  // Resizes, new columns, filters… can all change the thumb's size.
  useEffect(() => { syncFromGantt() })

  const onThumbPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault(); e.stopPropagation()
    const g = ganttRef.current
    if (!g) return
    e.currentTarget.setPointerCapture(e.pointerId)
    tlDrag.current = { pointerId: e.pointerId, startX: e.clientX, startLeft: g.scrollLeft }
    e.currentTarget.classList.add('dragging')
  }
  const onThumbPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = tlDrag.current, m = tlMetrics()
    if (!drag || drag.pointerId !== e.pointerId || !m) return
    m.g.scrollLeft = drag.startLeft + (e.clientX - drag.startX) * m.range / m.free
  }
  const endThumbDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (tlDrag.current?.pointerId !== e.pointerId) return
    tlDrag.current = null
    e.currentTarget.classList.remove('dragging')
  }
  // Clicking the empty track jumps one visible page toward the click.
  const onTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || e.target !== e.currentTarget) return
    const m = tlMetrics(), thumb = tlThumbRef.current
    if (!m || !thumb) return
    const thumbBox = thumb.getBoundingClientRect()
    const page = Math.max(DAY_COL, m.trackW - DAY_COL)
    m.g.scrollLeft += e.clientX < thumbBox.left ? -page : page
  }

  // A page left open overnight rolls over to the new day: the timeline gains
  // today's column and "Hoy" moves, without reloading.
  useEffect(() => {
    const id = setInterval(() => setToday(t => (t === todayYMD() ? t : todayYMD())), 60_000)
    return () => clearInterval(id)
  }, [])

  // Close the image preview modal with Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPreviewFile(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // ── Date columns ────────────────────────────────────────────────────────────
  // Archived tasks are hidden from the chart; they're listed in the archive modal.
  const archivedTasks = tasks.filter(t => t.archived)
  const visibleTasks  = tasks.filter(t => !t.archived)

  // The timeline ends today: future days are not shown, and a new column appears
  // each day. It starts at the earliest task date (or today, if every task is upcoming).
  const startYMDs = visibleTasks.map(t => t.startDate)
  const maxYMD  = today
  const minYMD  = startYMDs.reduce((a,b) => a<b?a:b, today)

  const dayColumns: string[] = []
  const cur = parseLocal(minYMD), endD = parseLocal(maxYMD)
  while (cur <= endD) { dayColumns.push(toYMD(cur)); cur.setDate(cur.getDate()+1) }
  // The timeline runs right-to-left: the latest date (due dates) comes first,
  // right after the task columns, and each bar grows toward its start on the right.
  dayColumns.reverse()

  // ── Month color helpers ─────────────────────────────────────────────────────
  const monthIndexMap = new Map<string, number>()
  let mSeq = 0, prevMKey = ''
  for (const ymd of dayColumns) {
    const d = parseLocal(ymd)
    const key = `${d.getFullYear()}-${d.getMonth()}`
    if (key !== prevMKey) { monthIndexMap.set(key, mSeq++); prevMKey = key }
  }
  const mKey = (ymd: string) => { const d = parseLocal(ymd); return `${d.getFullYear()}-${d.getMonth()}` }
  const isEvenMonth = (ymd: string) => (monthIndexMap.get(mKey(ymd)) ?? 0) % 2 === 0
  const cellBg = (ymd: string) => {
    if (isToday(ymd)) return P.todayBg
    const even = isEvenMonth(ymd)
    return isWeekend(ymd) ? (even ? P.mAWknd : P.mBWknd) : (even ? P.mA : P.mB)
  }

  // ── Month groups ────────────────────────────────────────────────────────────
  const monthGroups: { label: string; count: number; firstYmd: string }[] = []
  let curMKey = ''
  for (const ymd of dayColumns) {
    const key = mKey(ymd)
    if (key !== curMKey) {
      curMKey = key
      const d = parseLocal(ymd)
      monthGroups.push({ label: `${MONTH_ES[d.getMonth()]} ${d.getFullYear()}`, count: 1, firstYmd: ymd })
    } else {
      monthGroups[monthGroups.length-1].count++
    }
  }

  const isWeekend = (ymd: string) => { const d = parseLocal(ymd); return d.getDay()===0||d.getDay()===6 }
  const isToday   = (ymd: string) => ymd === today
  const isActive  = (task: Task, ymd: string) => !isWeekend(ymd) && ymd >= task.startDate && ymd <= endDateOf(task.startDate, task.duration)

  // ── Auth & CRUD ──────────────────────────────────────────────────────────────
  const handleLogin = () => {
    if (password === PASSWORD) {
      setIsLoggedIn(true); sessionStorage.setItem('gantt_auth','1')
      setShowLogin(false); setPassword(''); setLoginError('')
    } else { setLoginError('Contraseña incorrecta.') }
  }
  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    try { localStorage.setItem('theme', next) } catch { /* storage blocked: theme lasts this visit */ }
    setTheme(next)
  }
  const handleLogout = () => { setIsLoggedIn(false); sessionStorage.removeItem('gantt_auth') }
  const openAdd = () => { setEditingTask(null); setForm({name:'',startDate:todayYMD(),duration:5 as number|'',notes:'',changeNote:'',completed:false,completedAt:'',archived:false}); setShowTaskModal(true) }
  const openEdit = (t: Task) => { setEditingTask(t); setForm({name:t.name,startDate:t.startDate,duration:t.duration,notes:t.notes,changeNote:'',completed:t.completed,completedAt:t.completedAt ?? '',archived:t.archived}); setShowTaskModal(true) }
  const saveTask = async () => {
    if (!form.name.trim()) return
    const dur = Number(form.duration)
    if (!dur || dur < 1) return
    const payload = { name: form.name, startDate: form.startDate, duration: dur, notes: form.notes, completed: form.completed, completedAt: form.completedAt, archived: form.completed && form.archived }
    if (editingTask) {
      await fetch(`/api/tasks/${editingTask.id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (form.changeNote.trim()) {
        await fetch(`/api/tasks/${editingTask.id}/notes`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: form.changeNote.trim(), color: 'blue', author: 'Admin' }),
        })
      }
    } else {
      await fetch('/api/tasks', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
    }
    const updated: Task[] = await fetch('/api/tasks').then(r => r.json())
    setTasks(updated.map(t => ({ ...t, noteEntries: t.noteEntries ?? [], dayNotes: t.dayNotes ?? [] })))
    setShowTaskModal(false)
  }
  const deleteTask = async (id: string) => {
    if (!confirm('¿Eliminar esta tarea?')) return
    await fetch(`/api/tasks/${id}`, { method: 'DELETE' })
    setTasks(prev => prev.filter(t => t.id !== id))
  }
  const setTaskArchived = async (id: string, archived: boolean) => {
    const res = await fetch(`/api/tasks/${id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ archived }),
    })
    if (!res.ok) {
      const err = await res.json().catch(() => null)
      console.error('No se pudo actualizar el archivado:', err?.error ?? res.status)
      return false
    }
    const saved: Task = await res.json()
    setTasks(prev => prev.map(t => t.id === id ? { ...t, archived: saved.archived, archivedAt: saved.archivedAt } : t))
    return true
  }
  const toggleNameExpanded = (id: string) => { setExpandedNames(prev => { const n=new Set(prev); n.has(id)?n.delete(id):n.add(id); return n }) }
  const infoTask = tasks.find(t => t.id === infoTaskId) ?? null
  const openInfoModal = (id: string) => { setInfoTaskId(id); setColorMenuOpen(false) }
  const closeInfoModal = () => { setInfoTaskId(null); setColorMenuOpen(false) }
  const downloadPdf = async (id: string) => {
    if (pdfLoadingId) return
    setPdfLoadingId(id)
    try {
      const res = await fetch(`/api/tasks/${id}`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const full: ReportTask = await res.json()
      await downloadTaskReport(full)
    } catch (err) {
      console.error('No se pudo generar el PDF:', err)
      alert('No se pudo generar el PDF. Intenta de nuevo.')
    } finally {
      setPdfLoadingId(null)
    }
  }

  // ── Juntas ───────────────────────────────────────────────────────────────────
  const openJuntaModal  = () => { setJuntaForm({ name:'', reason:'', date:'', time:'' }); setJuntaSaved(false); setShowJuntaModal(true) }
  const closeJuntaModal = () => { setShowJuntaModal(false); setJuntaSaved(false) }
  const saveJunta = async () => {
    if (juntaSaving || !juntaForm.name.trim() || !juntaForm.reason.trim() || !juntaForm.date || !juntaForm.time) return
    setJuntaSaving(true)
    try {
      await fetch('/api/meetings', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(juntaForm),
      })
      setJuntaSaved(true)
    } finally {
      setJuntaSaving(false)
    }
  }
  const openJuntasList = () => {
    setShowJuntasList(true)
    setMeetingsLoading(true)
    fetch('/api/meetings').then(r => r.json()).then((data: Meeting[]) => {
      setMeetings(data)
      setMeetingsLoading(false)
    }).catch(() => setMeetingsLoading(false))
  }
  const generateSummary = async () => {
    setShowSummary(true)
    setSummaryLoading(true)
    setSummaryError('')
    setSummaryCopied(false)
    try {
      const res = await fetch('/api/summary', { method: 'POST' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      setSummary(await res.json())
    } catch (err) {
      console.error('No se pudo generar el resumen:', err)
      setSummaryError('No se pudo generar el resumen. Revisa que el servidor y la base de datos estén funcionando.')
    } finally {
      setSummaryLoading(false)
    }
  }
  const copySummary = async () => {
    if (!summary) return
    try {
      await navigator.clipboard.writeText(summary.text)
      setSummaryCopied(true)
      setTimeout(() => setSummaryCopied(false), 2000)
    } catch { /* clipboard blocked: the text is still selectable */ }
  }
  const deleteMeeting = async (id: string) => {
    if (!confirm('¿Eliminar esta junta?')) return
    const res = await fetch(`/api/meetings/${id}`, { method: 'DELETE' })
    if (res.ok) setMeetings(prev => prev.filter(m => m.id !== id))
  }

  // ── Notes ────────────────────────────────────────────────────────────────────
  const getPending = (id: string): PendingNote => pendingNotes[id] ?? BLANK_PENDING
  const setPending = (id: string, patch: Partial<PendingNote>) =>
    setPendingNotes(prev => ({ ...prev, [id]: { ...getPending(id), ...patch } }))

  const addNote = async (task: Task) => {
    const p = getPending(task.id)
    const text = p.text.trim()
    if (!text) return
    const author = isLoggedIn ? 'Admin' : p.author.trim()
    if (!author) return
    const note: NoteEntry = await fetch(`/api/tasks/${task.id}/notes`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, color: p.color, author }),
    }).then(r => r.json())
    setTasks(prev => prev.map(t => t.id === task.id ? { ...t, noteEntries: [...t.noteEntries, note] } : t))
    setPending(task.id, { text: '' })
  }

  const deleteNote = async (taskId: string, noteId: string) => {
    await fetch(`/api/tasks/${taskId}/notes/${noteId}`, { method: 'DELETE' })
    setTasks(prev => prev.map(t => t.id === taskId ? { ...t, noteEntries: t.noteEntries.filter(n => n.id !== noteId) } : t))
  }

  // ── Day evidence (DayNote) ──────────────────────────────────────────────────
  const hasDayNote     = (task: Task, ymd: string) => task.dayNotes.some(n => n.date === ymd)
  const getDayNoteMeta = (task: Task, ymd: string) => task.dayNotes.find(n => n.date === ymd)

  const openDayCell = async (task: Task, ymd: string) => {
    const meta = getDayNoteMeta(task, ymd)
    if (!meta && !isLoggedIn) return
    setActiveDayCell({ task, date: ymd })
    setPendingFiles([])
    if (meta) {
      setDayNoteLoading(true)
      setDayNoteMode('view')
      const full: DayNoteFull = await fetch(`/api/daynotes/${meta.id}`).then(r => r.json())
      setActiveDayNote(full)
      setDayNoteForm({ title: full.title, text: full.text })
      setDayNoteLoading(false)
    } else {
      setActiveDayNote(null)
      setDayNoteForm({ title: '', text: '' })
      setDayNoteMode('add')
    }
  }

  const closeDayModal = () => { setActiveDayCell(null); setActiveDayNote(null); setPendingFiles([]) }

  const handleFilesChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    files.forEach(file => {
      if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) { alert(`"${file.name}" supera el límite de ${MAX_FILE_SIZE_MB} MB`); return }
      const reader = new FileReader()
      reader.onload = () => {
        const type = file.type.startsWith('image/') ? 'image' : 'pdf'
        setPendingFiles(p => [...p, { fileUrl: reader.result as string, fileType: type, fileName: file.name }])
      }
      reader.readAsDataURL(file)
    })
    e.target.value = ''
  }

  const removePendingFile = (idx: number) => setPendingFiles(p => p.filter((_, i) => i !== idx))

  const openFile = (f: DayNoteFileEntry | PendingFile) => {
    if (!f.fileUrl) return // file missing on the server
    // Images open in an inline preview modal; PDFs keep opening in a new tab.
    if (f.fileType === 'image') { setPreviewFile(f); return }
    const [meta, b64] = f.fileUrl.split(',')
    const mime = meta.match(/:(.*?);/)?.[1] ?? (f.fileType === 'pdf' ? 'application/pdf' : 'image/jpeg')
    const bytes = atob(b64)
    const arr = new Uint8Array(bytes.length)
    for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i)
    const url = URL.createObjectURL(new Blob([arr], { type: mime }))
    window.open(url, '_blank')
  }

  const removeExistingFile = async (fileId: string) => {
    await fetch(`/api/dayfiles/${fileId}`, { method: 'DELETE' })
    setActiveDayNote(prev => prev ? { ...prev, files: prev.files.filter(f => f.id !== fileId) } : null)
  }

  const saveDayNote = async () => {
    if (!activeDayCell || savingEvidence) return
    setSavingEvidence(true)
    try {
      const { task, date } = activeDayCell
      // Upsert the note (title + text)
      const saved: DayNoteFull = await fetch('/api/daynotes', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskId: task.id, date, title: dayNoteForm.title, text: dayNoteForm.text }),
      }).then(r => r.json())
      // Upload pending files
      if (pendingFiles.length > 0) {
        const newFiles: DayNoteFileEntry[] = await fetch(`/api/daynotes/${saved.id}/files`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ files: pendingFiles }),
        }).then(r => r.json())
        saved.files = [...(saved.files ?? []), ...newFiles]
      }
      // Update tasks list (add meta if new)
      setTasks(prev => prev.map(t => {
        if (t.id !== task.id) return t
        const idx = t.dayNotes.findIndex(n => n.date === date)
        const meta: DayNoteMeta = { id: saved.id, date: saved.date }
        if (idx >= 0) { const dn = [...t.dayNotes]; dn[idx] = meta; return { ...t, dayNotes: dn } }
        return { ...t, dayNotes: [...t.dayNotes, meta] }
      }))
      closeDayModal()
    } finally {
      setSavingEvidence(false)
    }
  }

  const deleteDayNote = async () => {
    if (!activeDayCell || !activeDayNote) return
    if (!confirm('¿Eliminar esta evidencia y todos sus archivos?')) return
    await fetch(`/api/daynotes/${activeDayNote.id}`, { method: 'DELETE' })
    setTasks(prev => prev.map(t => {
      if (t.id !== activeDayCell.task.id) return t
      return { ...t, dayNotes: t.dayNotes.filter(n => n.date !== activeDayCell.date) }
    }))
    closeDayModal()
  }

  if (!mounted) return null

  const juntaInvalid = juntaSaving || !juntaForm.name.trim() || !juntaForm.reason.trim() || !juntaForm.date || !juntaForm.time

  // Derived widths — the info columns (#, name, dates, actions) are always shown.
  const hdr2H = 40
  const leftW = W.num + W.name + W.start + W.days + W.end + (isLoggedIn ? W.actions : 0)
  const totalW = leftW + dayColumns.length * DAY_COL
  // Task info and gantt live in ONE table so their rows can never drift apart.
  // The info columns are pinned with position:sticky, which needs a left offset
  // per column (the sum of the widths of every info column before it).
  const OFF = {
    num:     0,
    name:    W.num,
    start:   W.num + W.name,
    days:    W.num + W.name + W.start,
    end:     W.num + W.name + W.start + W.days,
    actions: W.num + W.name + W.start + W.days + W.end,
  }
  const lastInfoCol = isLoggedIn ? 'actions' : 'end'
  const infoBorder = (key: string) => key === lastInfoCol ? `2px solid ${P.gold}` : `1px solid ${P.gridLine}`
  // left pins a column against horizontal scroll, top pins a heading against
  // vertical scroll; heading cells that do both are the table's frozen corner.
  const pin = (left: number | null, top: number | null, z: number): React.CSSProperties => ({
    position: 'sticky',
    ...(left !== null ? { left: `${left}px` } : {}),
    ...(top  !== null ? { top:  `${top}px`  } : {}),
    zIndex: z,
  })

  // Header cell style for the info columns
  const lHdr = (extra?: React.CSSProperties): React.CSSProperties => ({
    background: P.thBg, color: P.textDim, fontSize: '11px', fontWeight: '800',
    textTransform: 'uppercase', letterSpacing: '1px',
    borderBottom: `2px solid ${P.gold}`, borderRight: `1px solid ${P.gridLine}`,
    padding: '0 10px', whiteSpace: 'nowrap', userSelect: 'none',
    verticalAlign: 'middle',
    ...extra,
  })
  const lCell = (rowBg: string, extra?: React.CSSProperties): React.CSSProperties => ({
    background: rowBg, height: `${ROW_H}px`,
    borderBottom: `1px solid ${P.gridLine}`, borderRight: `1px solid ${P.gridLine}`,
    verticalAlign: 'middle', padding: '0 10px',
    ...extra,
  })
  const navBtn: React.CSSProperties = {
    background:'transparent', color:P.navDim, border:'none', borderRadius:'9px',
    padding:'8px 12px', fontSize:'14px', fontWeight:'600', cursor:'pointer',
    display:'flex', alignItems:'center', gap:'7px', whiteSpace:'nowrap',
  }

  return (
    // Full-height column: the gantt is the only scroll container, so header,
    // toolbar and table headings stay put and only the task rows move.
    <div style={{ height:'100vh', display:'flex', flexDirection:'column', color:P.text }}>

      {/* ── Header: floating navy bar ─────────────────────────────────────── */}
      <div style={{ padding:'14px 20px 0', flexShrink:0 }}>
        <header style={{
          background:P.nav, border:`1px solid var(--nav-border)`, borderRadius:'16px',
          boxShadow:'var(--shadow-md)', padding:'10px 12px 10px 18px',
          display:'flex', alignItems:'center', justifyContent:'space-between', gap:'12px', flexWrap:'wrap',
        }}>
          <div style={{ display:'flex', alignItems:'center', gap:'12px' }}>
            <div style={{ width:'32px', height:'32px', borderRadius:'50%', background:P.gold, flexShrink:0, boxShadow:'0 0 0 4px rgba(232,177,15,0.15)' }} />
            <div>
              <h1 style={{ fontSize:'16px', fontWeight:'800', color:P.navText, letterSpacing:'1.5px', textTransform:'uppercase', lineHeight:1.2 }}>
                Cronograma
              </h1>
              <p style={{ fontSize:'10px', color:P.navDim, letterSpacing:'1.5px', textTransform:'uppercase', marginTop:'2px' }}>
                Equipo de TI · MB Signature Properties
              </p>
            </div>
          </div>
          <nav style={{ display:'flex', alignItems:'center', gap:'2px', flexWrap:'wrap' }}>
            <button className="nav-btn" onClick={generateSummary} title="Generar un resumen de lo hecho y lo pendiente" style={navBtn}>
              <SparkIcon /> Resumen
            </button>
            <button className="nav-btn" onClick={() => setShowArchivedList(true)} title="Tareas archivadas" style={navBtn}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="2" y="3" width="20" height="5" rx="1" />
                <path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8" />
                <path d="M10 12h4" />
              </svg>
              Archivadas
            </button>
            <button className="nav-btn" onClick={openJuntaModal} style={navBtn}>Agendar junta</button>
            {isLoggedIn && <button className="nav-btn" onClick={openJuntasList} style={navBtn}>Ver juntas</button>}
          </nav>
          <div style={{ display:'flex', alignItems:'center', gap:'8px' }}>
            <button
              className="nav-btn"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              style={{ ...navBtn, padding:'8px', border:'1px solid rgba(255,255,255,0.12)' }}
            >
              {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
            </button>
            {isLoggedIn && (
              <>
                <span style={{ fontSize:'13px', color:P.navDim, marginLeft:'6px', whiteSpace:'nowrap' }}>Administrador</span>
                <button className="gold-btn" onClick={openAdd} style={{ ...btnGold(), padding:'9px 16px', fontSize:'12px' }}>+ Nueva tarea</button>
              </>
            )}
            <button
              className={isLoggedIn ? 'nav-btn' : 'gold-btn'}
              onClick={isLoggedIn ? handleLogout : ()=>setShowLogin(true)}
              style={isLoggedIn
                ? { ...navBtn, border:'1px solid rgba(255,255,255,0.14)', fontSize:'12px', fontWeight:'800', letterSpacing:'1.2px', textTransform:'uppercase' }
                : { ...btnGold(), padding:'9px 18px', fontSize:'12px', boxShadow:'0 4px 14px rgba(232,177,15,0.3)' }}
            >
              {isLoggedIn ? 'Salir' : 'Iniciar sesión'}
            </button>
          </div>
        </header>
      </div>

      {/* ── Page title + color legend ─────────────────────────────────────── */}
      <div style={{ padding:'18px 24px 14px', display:'flex', alignItems:'center', justifyContent:'space-between', gap:'12px 24px', flexWrap:'wrap', flexShrink:0 }}>
        <div style={{ flexShrink:0 }}>
          <h2 style={{ fontSize:'17px', fontWeight:'900', fontStyle:'italic', textTransform:'uppercase', letterSpacing:'1.2px', color:P.text }}>
            Cronograma — Actividades
          </h2>
          <p style={{ fontSize:'11px', fontWeight:'700', color:P.textDim, textTransform:'uppercase', letterSpacing:'1.4px', marginTop:'3px' }}>
            Seguimiento de tareas · Equipo de TI
          </p>
        </div>
        <div style={{ display:'flex', flexWrap:'wrap', justifyContent:'flex-end', gap:'8px', alignItems:'center' }}>
          <span style={pillBtn}>
            <strong style={{ fontWeight:'800' }}>{visibleTasks.length}</strong> {visibleTasks.length===1?'tarea':'tareas'}
          </span>
          {dayColumns.length > 0 && (
            <span style={pillBtn}>
              <CalendarIcon /> {fmtCell(minYMD,'short')} → {fmtCell(maxYMD,'short')}
            </span>
          )}
          {([
            { color:`linear-gradient(90deg,${P.goldLight},${P.gold})`, label:'Período activo' },
            { color:P.todayBg, label:'Hoy', border:`1px solid ${P.goldDark}` },
            { color:P.mAWknd,  label:'Fin de semana', border:`1px solid ${P.borderStrong}` },
            { color:EVIDENCE_BAR, label:'Con evidencia' },
          ] as const).map(it => (
            <span key={it.label} style={{ ...pillBtn, color:P.textDim }}>
              <span style={{ width:'16px', height:'10px', background:it.color, borderRadius:'3px', border:(it as {border?:string}).border, flexShrink:0 }} />
              {it.label}
            </span>
          ))}
          <span style={{ ...pillBtn, color:P.textDim }}>
            {Object.entries(NC).map(([key, nc]) => (
              <span key={key} title={nc.label} style={{ width:'9px', height:'9px', borderRadius:'50%', background:nc.accent }} />
            ))}
            Tipos de nota
          </span>
          {!isLoggedIn && (
            <button onClick={()=>setShowLogin(true)} style={{ background:'none', border:'none', cursor:'pointer', color:P.textDim, fontSize:'12px', textDecoration:'underline', marginLeft:'4px' }}>
              Inicia sesión para editar
            </button>
          )}
        </div>
      </div>

      {/* ── Gantt card — one table: info columns pinned, headings pinned, rows scroll ── */}
      <div style={{ flex:1, minHeight:0, padding:'0 20px 20px' }}>
        <div style={{
          height:'100%', background:P.surface, border:`1px solid ${P.border}`,
          borderRadius:'16px', boxShadow:'var(--shadow-sm)', overflow:'hidden',
          display:'flex', flexDirection:'column',
        }}>
          <div ref={ganttRef} className="chart-scroll" onScroll={syncFromGantt} style={{ flex:1, minHeight:0, overflowX:'hidden', overflowY:'auto' }}>
            <table style={{ borderCollapse:'separate', borderSpacing:0, tableLayout:'fixed', width:`${totalW}px` }}>
              <colgroup>
                <col style={{ width:`${W.num}px` }} />
                <col style={{ width:`${W.name}px` }} />
                <col style={{ width:`${W.start}px` }} />
                <col style={{ width:`${W.days}px` }} />
                <col style={{ width:`${W.end}px` }} />
                {isLoggedIn && <col style={{ width:`${W.actions}px` }} />}
                {dayColumns.map(y => <col key={y} style={{ width:`${DAY_COL}px` }} />)}
              </colgroup>
              <thead>
                <tr style={{ height:`${HDR1_H}px` }}>
                  {/* Info headings span both heading rows, so every column (and the
                      gold divider) is one continuous edge from the top of the table. */}
                  <th rowSpan={2} style={lHdr({ ...pin(OFF.num, 0, 5), textAlign:'center', borderRight: infoBorder('num') })}>#</th>
                  <th rowSpan={2} style={lHdr({ ...pin(OFF.name, 0, 5), textAlign:'left', paddingLeft:'16px', borderRight: infoBorder('name') })}>Actividad / Tarea</th>
                  <th rowSpan={2} style={lHdr({ ...pin(OFF.start, 0, 5), textAlign:'center', borderRight: infoBorder('start') })}>Inicio</th>
                  <th rowSpan={2} style={lHdr({ ...pin(OFF.days, 0, 5), textAlign:'center', borderRight: infoBorder('days') })}>Días H.</th>
                  <th rowSpan={2} style={lHdr({ ...pin(OFF.end, 0, 5), textAlign:'center', borderRight: infoBorder('end') })}>Fin</th>
                  {isLoggedIn && <th rowSpan={2} style={lHdr({ ...pin(OFF.actions, 0, 5), textAlign:'center', borderRight: infoBorder('actions') })}>Acciones</th>}
                  {monthGroups.map(grp => {
                    const even = isEvenMonth(grp.firstYmd)
                    return (
                      <th key={grp.firstYmd} colSpan={grp.count} style={{
                        ...pin(null, 0, 4),
                        background: even ? P.thBg : P.thBgAlt,
                        color: even ? P.textDim : P.goldText,
                        fontSize:'10px', fontWeight:'800', textAlign:'center',
                        padding:'3px 4px', letterSpacing:'1.4px', textTransform:'uppercase',
                        borderBottom:`1px solid ${P.gridLine}`, borderRight:`1px solid ${P.gridLine}`,
                        whiteSpace:'nowrap',
                      }}>
                        {/* A month with only a few visible days (e.g. the current one
                            early in the month) gets a shorter label that fits. */}
                        {grp.count >= 4 ? grp.label
                          : grp.count >= 2 ? `${MONTH_AB[parseLocal(grp.firstYmd).getMonth()]} ${String(parseLocal(grp.firstYmd).getFullYear()).slice(2)}`
                          : MONTH_AB[parseLocal(grp.firstYmd).getMonth()]}
                      </th>
                    )
                  })}
                </tr>
                <tr style={{ height:`${hdr2H}px` }}>
                  {dayColumns.map(ymd => {
                    const today   = isToday(ymd)
                    const weekend = isWeekend(ymd)
                    const even    = isEvenMonth(ymd)
                    return (
                      <th key={ymd} title={fmtCol(ymd, 'long')} style={{
                        ...pin(null, HDR1_H, 4),
                        background: weekend
                          ? (even ? P.mAWknd : P.mBWknd)
                          : (even ? P.mA     : P.mB),
                        padding:'0', textAlign:'center', verticalAlign:'middle',
                        borderBottom:`2px solid ${P.gold}`,
                        borderRight:`1px solid ${P.gridLine}`,
                        userSelect:'none',
                      }}>
                        {/* Only the day number; the month is in the row above and the
                            full date shows on hover. Today is a gold badge. */}
                        <span style={{
                          display:'inline-flex', alignItems:'center', justifyContent:'center',
                          width:'24px', height:'24px', borderRadius:'50%',
                          background: today ? P.gold : 'transparent',
                          color: today ? P.textDark : weekend ? P.textDim : P.text,
                          fontSize:'12px', fontWeight: today ? '800' : weekend ? '600' : '700',
                          fontVariantNumeric:'tabular-nums',
                        }}>
                          {parseLocal(ymd).getDate()}
                        </span>
                      </th>
                    )
                  })}
                </tr>
              </thead>
              <tbody>
                {visibleTasks.map((task, idx) => {
                  const rowBg = idx % 2 === 0 ? P.rowEven : P.rowOdd
                  const endYMD = endDateOf(task.startDate, task.duration)
                  const num = String(idx+1).padStart(2,'0')
                  const noteCount = task.noteEntries.length
                  const nameExpanded = expandedNames.has(task.id)
                  const { text: shortName, truncated } = truncateName(task.name)
                  return (
                    <tr key={task.id} className="gantt-row" style={{ height:`${ROW_H}px`, cursor:'pointer' }} onClick={() => openInfoModal(task.id)}>
                      {/* # */}
                      <td style={lCell(rowBg, { ...pin(OFF.num, null, 2), textAlign:'center', fontSize:'12px', fontWeight:'600', color:P.textFaint, borderRight: infoBorder('num') })}>{num}</td>

                      {/* Task name — the accent bar is absolute so the row is free to
                          grow when an expanded name wraps onto more lines. */}
                      <td style={lCell(rowBg, { ...pin(OFF.name, null, 2), padding:0, borderRight: infoBorder('name') })}>
                        <div style={{ position:'absolute', top:'8px', bottom:'8px', left:0, width:'3px', borderRadius:'0 3px 3px 0', background: task.completed ? '#16a34a' : P.gold }} />
                        <div style={{ display:'flex', alignItems:'center', gap:'6px', padding:'0 10px 0 6px' }}>
                          <span
                            title={task.name}
                            style={{
                              fontSize:'14px', fontWeight:'600', color:P.text, flex:1, minWidth:0, padding:'8px 0 8px 8px',
                              whiteSpace: nameExpanded ? 'normal' : 'nowrap',
                              overflow: nameExpanded ? 'visible' : 'hidden',
                              textOverflow: nameExpanded ? 'clip' : 'ellipsis',
                              wordBreak: nameExpanded ? 'break-word' : 'normal',
                            }}
                          >
                            {nameExpanded ? task.name : shortName}
                          </span>
                          {truncated && (
                            <button
                              onClick={e => { e.stopPropagation(); toggleNameExpanded(task.id) }}
                              title={nameExpanded ? 'Contraer nombre' : 'Ver nombre completo'}
                              style={{
                                flexShrink:0, background:'transparent', border:'none',
                                color:P.goldText, cursor:'pointer', fontSize:'14px', fontWeight:'800',
                                padding:'2px 3px', lineHeight:1,
                                transform: nameExpanded ? 'rotate(90deg)' : 'none', transition:'transform .15s',
                              }}
                            >›</button>
                          )}
                          {task.completed && (
                            <span
                              title={task.completedAt ? `Completada el ${fmtCell(task.completedAt, 'long')}` : 'Completada'}
                              style={{
                                flexShrink:0, width:'20px', height:'20px', borderRadius:'50%',
                                background:P.successSoft, border:`1px solid ${P.successBorder}`, color:P.success,
                                display:'flex', alignItems:'center', justifyContent:'center', fontSize:'11px', fontWeight:'800',
                              }}
                            >
                              ✓
                            </span>
                          )}
                          {noteCount > 0 && (
                            <span
                              title={`${noteCount} ${noteCount === 1 ? 'nota' : 'notas'}`}
                              style={{
                                flexShrink:0, background:P.purpleSoft, border:`1px solid ${P.purpleBorder}`,
                                borderRadius:'999px', padding:'1px 7px',
                                color:P.purple, fontSize:'11px', fontWeight:'700', whiteSpace:'nowrap',
                              }}
                            >
                              {noteCount} {noteCount === 1 ? 'nota' : 'notas'}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Start */}
                      <td style={lCell(rowBg, { ...pin(OFF.start, null, 2), textAlign:'center', fontSize:'13px', color:P.textDim, whiteSpace:'nowrap', borderRight: infoBorder('start') })}>
                        {fmtCell(task.startDate, 'short')}
                      </td>

                      {/* Days */}
                      <td style={lCell(rowBg, { ...pin(OFF.days, null, 2), textAlign:'center', fontSize:'13px', color:P.goldText, fontWeight:'800', borderRight: infoBorder('days') })}>
                        {task.duration}
                      </td>

                      {/* End */}
                      <td style={lCell(rowBg, { ...pin(OFF.end, null, 2), textAlign:'center', fontSize:'13px', color:P.textDim, whiteSpace:'nowrap', borderRight: infoBorder('end') })}>
                        {fmtCell(endYMD, 'short')}
                      </td>

                      {/* Actions */}
                      {isLoggedIn && (
                        <td style={lCell(rowBg, { ...pin(OFF.actions, null, 2), textAlign:'center', borderRight: infoBorder('actions') })} onClick={e => e.stopPropagation()}>
                          <div style={{ display:'flex', gap:'6px', justifyContent:'center' }}>
                            <button className="pill-btn" onClick={()=>openEdit(task)} style={{ ...pillBtn, padding:'4px 10px', cursor:'pointer' }}>
                              Editar
                            </button>
                            <button onClick={()=>deleteTask(task.id)} style={{ ...pillBtn, padding:'4px 10px', cursor:'pointer', background:P.dangerSoft, color:P.dangerText, borderColor:P.dangerBorder }}>
                              Eliminar
                            </button>
                          </div>
                        </td>
                      )}
                      {/* Day cells — zIndex 0 confines their own stacking (the bar,
                          evidence outline and today line use z-index 1-3) below the
                          pinned info columns. */}
                      {dayColumns.map((ymd, i) => {
                        const active    = isActive(task, ymd)
                        const today     = isToday(ymd)
                        const hasNote   = hasDayNote(task, ymd)
                        const isFirst   = active && (i===0 || !isActive(task, dayColumns[i-1]))
                        const isLast    = active && (i===dayColumns.length-1 || !isActive(task, dayColumns[i+1]))
                        const clickable = active && (isLoggedIn || hasNote)
                        return (
                          <td key={ymd}
                            onClick={e => { if (clickable) { e.stopPropagation(); openDayCell(task, ymd) } }}
                            style={{
                              padding:0,
                              background: cellBg(ymd),
                              borderBottom:`1px solid ${P.gridLine}`,
                              borderRight:`1px solid ${P.gridLine}`,
                              position:'relative', zIndex:0,
                              cursor: clickable ? 'pointer' : 'default',
                            }}>
                            {/* Each day is its own cell, but the bar covers the cell's right
                                grid line (right:-1px) so consecutive days read as one bar.
                                Days with evidence are painted orange within the bar. */}
                            {active && (
                              <div style={{
                                position:'absolute', top:'10px', bottom:'10px',
                                left: isFirst ? '3px' : 0,
                                right: isLast  ? '3px' : '-1px',
                                background: hasNote ? EVIDENCE_BAR
                                  : task.completed ? 'linear-gradient(180deg,#4ade80,#16a34a)'
                                  : `linear-gradient(180deg,${P.goldLight},${P.gold})`,
                                borderRadius:`${isFirst?'6px':'0'} ${isLast?'6px':'0'} ${isLast?'6px':'0'} ${isFirst?'6px':'0'}`,
                              }} />
                            )}
                            {/* Evidence recorded on a day outside the bar (e.g. after the
                                dates changed) still shows as its own orange block. */}
                            {hasNote && !active && (
                              <div style={{ position:'absolute', top:'10px', bottom:'10px', left:'3px', right:'3px', background:EVIDENCE_BAR, borderRadius:'6px' }} />
                            )}
                            {today && (
                              <div style={{ position:'absolute', top:0, bottom:0, left:'50%', width:'2px', marginLeft:'-1px', background:P.todayLine, zIndex:1 }} />
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>

            {visibleTasks.length === 0 && (
              <div style={{ padding:'50px 20px', textAlign:'center', color:P.textDim }}>
                <p style={{ fontSize:'15px', marginBottom:'18px' }}>No hay tareas.</p>
                {isLoggedIn && <button className="gold-btn" onClick={openAdd} style={btnGold()}>+ Agregar tarea</button>}
              </div>
            )}
          </div>

          {/* Timeline scrollbar: starts at the gold divider, so it never runs under
              the task info. Its scroll range equals the chart's (both are
              timeline width minus visible timeline width). */}
          {totalW > ganttViewW && ganttViewW > leftW && (
            <div style={{ display:'flex', flexShrink:0, borderTop:`1px solid ${P.gridLine}` }}>
              <div style={{ width:`${leftW}px`, flexShrink:0, borderRight:`2px solid ${P.gold}` }} />
              <div
                ref={hScrollRef}
                className="tl-track"
                onPointerDown={onTrackPointerDown}
                style={{ width:`${ganttViewW - leftW}px` }}
              >
                <div
                  ref={tlThumbRef}
                  className="tl-thumb"
                  onPointerDown={onThumbPointerDown}
                  onPointerMove={onThumbPointerMove}
                  onPointerUp={endThumbDrag}
                  onPointerCancel={endThumbDrag}
                  onLostPointerCapture={endThumbDrag}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Login modal ────────────────────────────────────────────────────── */}
      {showLogin && (
        <div style={overlay} onClick={()=>{setShowLogin(false);setLoginError('');setPassword('')}}>
          <div style={modal} onClick={e=>e.stopPropagation()}>
            <ModalTitle>Iniciar sesión</ModalTitle>
            <label style={lbl}>Contraseña</label>
            <input type="password" value={password}
              onChange={e=>setPassword(e.target.value)}
              onKeyDown={e=>e.key==='Enter'&&handleLogin()}
              placeholder="••••••••" style={inp} autoFocus />
            {loginError && <p style={{ color:'var(--danger-text)', fontSize:'13px', marginTop:'8px' }}>{loginError}</p>}
            <div style={{ display:'flex', gap:'10px', marginTop:'22px' }}>
              <button onClick={handleLogin} style={btnGold(true)}>Entrar</button>
              <button onClick={()=>{setShowLogin(false);setLoginError('');setPassword('')}} style={btnGhost(true)}>Cancelar</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Task info / notes modal ──────────────────────────────────────────── */}
      {infoTask && (
        <div style={overlay} onClick={closeInfoModal}>
          <div style={{ ...modal, width:'480px', maxHeight:'86vh', overflowY:'auto', display:'flex', flexDirection:'column' }} onClick={e => { e.stopPropagation(); setColorMenuOpen(false) }}>
            <div style={{ display:'flex', alignItems:'flex-start', gap:'12px', marginBottom:'16px' }}>
              <div style={{ width:'4px', height:'32px', background:P.gold, borderRadius:'2px', flexShrink:0, marginTop:'2px' }} />
              <div style={{ flex:1, minWidth:0 }}>
                <h2 style={{ color:P.text, fontSize:'17px', fontWeight:'800', lineHeight:1.3, wordBreak:'break-word' }}>{infoTask.name}</h2>
                <p style={{ fontSize:'12px', color:P.textDim, marginTop:'6px' }}>
                  {fmtCell(infoTask.startDate,'long')} → {fmtCell(endDateOf(infoTask.startDate, infoTask.duration),'long')}
                  <span style={{ color:P.goldText, fontWeight:'700', marginLeft:'8px' }}>{infoTask.duration} días h.</span>
                </p>
                {infoTask.completed && (
                  <span style={{
                    display:'inline-block', marginTop:'8px',
                    background:'var(--success-soft)', border:'1px solid var(--success-border)',
                    borderRadius:'10px', padding:'2px 8px',
                    color:'var(--success)', fontSize:'11px', fontWeight:'600',
                  }}>
                    ✓ Completada{infoTask.completedAt ? ` el ${fmtCell(infoTask.completedAt, 'long')}` : ''}
                  </span>
                )}
                {infoTask.archived && (
                  <span style={{
                    display:'inline-block', marginTop:'8px', marginLeft:'6px',
                    background:'var(--surface-3)', border:'1px solid var(--border-strong)',
                    borderRadius:'10px', padding:'2px 8px',
                    color:'var(--text-dim)', fontSize:'11px', fontWeight:'600',
                  }}>
                    Archivada
                  </span>
                )}
                <div style={{ marginTop:'12px' }}>
                  <button
                    onClick={() => downloadPdf(infoTask.id)}
                    disabled={pdfLoadingId !== null}
                    title="Descargar un PDF con todas las fechas y descripciones de la tarea"
                    style={{
                      display:'inline-flex', alignItems:'center', gap:'7px',
                      background:`linear-gradient(135deg,${P.gold},${P.goldDark})`, color:P.textDark,
                      border:'none', borderRadius:'6px', padding:'7px 14px',
                      fontSize:'12px', fontWeight:'700',
                      cursor: pdfLoadingId ? 'wait' : 'pointer', opacity: pdfLoadingId ? 0.6 : 1,
                    }}
                  >
                    <DownloadIcon />
                    {pdfLoadingId === infoTask.id ? 'Generando PDF…' : 'Descargar PDF'}
                  </button>
                </div>
                {isLoggedIn && infoTask.completed && (
                  <div style={{ marginTop:'10px' }}>
                    <button
                      onClick={async () => { if (await setTaskArchived(infoTask.id, !infoTask.archived)) closeInfoModal() }}
                      style={{ background:'transparent', color:P.textDim, border:'1px solid var(--border-strong)', borderRadius:'5px', padding:'5px 12px', fontSize:'12px', fontWeight:'600', cursor:'pointer' }}
                    >
                      {infoTask.archived ? 'Desarchivar tarea' : 'Archivar tarea'}
                    </button>
                  </div>
                )}
              </div>
              <button onClick={closeInfoModal} style={{ background:'none', border:'none', color:P.textDim, cursor:'pointer', fontSize:'20px', lineHeight:1, padding:'0 2px', flexShrink:0 }}>✕</button>
            </div>

            {infoTask.notes && (
              <div style={{ flexShrink:0, fontSize:'12px', color:'var(--text-dim)', background:'var(--surface-2)', border:'1px solid var(--border)', borderRadius:'6px', padding:'8px 10px', marginBottom:'14px', whiteSpace:'pre-wrap', lineHeight:1.5 }}>
                {infoTask.notes}
              </div>
            )}

            <div style={{ flexShrink:0, fontSize:'11px', color:P.textDim, textTransform:'uppercase', letterSpacing:'0.5px', marginBottom:'6px' }}>
              Notas {infoTask.noteEntries.length > 0 && `(${infoTask.noteEntries.length})`}
            </div>
            <div style={{ flex:1, overflowY:'auto', display:'flex', flexDirection:'column', gap:'6px', paddingRight:'2px', maxHeight:'280px', marginBottom:'14px' }}>
              {infoTask.noteEntries.length === 0 && (
                <p style={{ margin:'6px 0', fontSize:'12px', color:'var(--text-faint)', fontStyle:'italic' }}>
                  Sin notas aún. Sé el primero en dejar una.
                </p>
              )}
              {infoTask.noteEntries.map(n => {
                const nc = NC[n.color as NoteColor] ?? NC.purple
                return (
                  <div key={n.id} style={{
                    borderLeft:`3px solid ${nc.accent}`,
                    background: nc.bg,
                    borderRadius:'0 4px 4px 0',
                    padding:'6px 10px',
                    position:'relative',
                    flexShrink:0,
                  }}>
                    <div style={{ fontSize:'10px', color:'var(--text-faint)', marginBottom:'3px', paddingRight:'20px' }}>
                      <span style={{ color: nc.accent, fontWeight:'700' }}>{n.author}</span>
                      {' · '}{fmtNoteDate(n.createdAt)}
                      <span style={{ marginLeft:'5px', fontSize:'9px', color:'var(--border-strong)', fontStyle:'italic' }}>{nc.label}</span>
                    </div>
                    <div style={{ fontSize:'13px', color: nc.text, lineHeight:1.4 }}>{n.text}</div>
                    {isLoggedIn && (
                      <button
                        onClick={() => deleteNote(infoTask.id, n.id)}
                        style={{ position:'absolute', top:'6px', right:'8px', background:'none', border:'none', color:'var(--text-faint)', cursor:'pointer', fontSize:'12px', lineHeight:1, padding:'0 2px' }}
                        title="Eliminar nota"
                      >✕</button>
                    )}
                  </div>
                )
              })}
            </div>

            {/* Add note form */}
            <div style={{ flexShrink:0, borderTop:'1px solid var(--border)', paddingTop:'10px', display:'flex', gap:'6px', alignItems:'center' }}>
              {!isLoggedIn && (
                <input
                  placeholder="Tu nombre *"
                  value={getPending(infoTask.id).author}
                  onChange={e => setPending(infoTask.id, { author: e.target.value })}
                  style={{ width:'96px', background:'var(--surface-2)', border:'1px solid var(--border-strong)', borderRadius:'4px', color:P.text, fontSize:'12px', padding:'6px 8px', outline:'none', flexShrink:0 }}
                />
              )}
              <div style={{ position:'relative', flexShrink:0 }}>
                <button
                  onClick={e => { e.stopPropagation(); setColorMenuOpen(o => !o) }}
                  title="Tipo de nota"
                  style={{
                    display:'flex', alignItems:'center', gap:'6px',
                    background:'var(--surface-2)', border:'1px solid var(--border-strong)', borderRadius:'4px',
                    padding:'6px 8px', cursor:'pointer', flexShrink:0,
                  }}
                >
                  <span style={{ width:'12px', height:'12px', borderRadius:'50%', background: NC[getPending(infoTask.id).color].accent, flexShrink:0 }} />
                  <span style={{ fontSize:'11px', color:P.textDim, whiteSpace:'nowrap' }}>{NC[getPending(infoTask.id).color].label}</span>
                  <span style={{ fontSize:'8px', color:'var(--text-faint)' }}>{colorMenuOpen ? '▴' : '▾'}</span>
                </button>
                {colorMenuOpen && (
                  <div style={{
                    position:'absolute', bottom:'calc(100% + 6px)', left:0, zIndex:10,
                    background:'var(--surface)', border:'1px solid var(--border-strong)', borderRadius:'8px',
                    padding:'5px', display:'flex', flexDirection:'column', gap:'2px',
                    boxShadow:'var(--shadow-md)', minWidth:'140px',
                  }}>
                    {(Object.keys(NC) as NoteColor[]).map(key => (
                      <button
                        key={key}
                        onClick={e => { e.stopPropagation(); setPending(infoTask.id, { color: key }); setColorMenuOpen(false) }}
                        style={{
                          display:'flex', alignItems:'center', gap:'8px', width:'100%',
                          background: getPending(infoTask.id).color === key ? 'var(--border)' : 'transparent',
                          border:'none', borderRadius:'5px', padding:'6px 8px', cursor:'pointer', textAlign:'left',
                        }}
                      >
                        <span style={{ width:'11px', height:'11px', borderRadius:'50%', background: NC[key].accent, flexShrink:0 }} />
                        <span style={{ fontSize:'12px', color:P.text, whiteSpace:'nowrap' }}>{NC[key].label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <input
                placeholder={isLoggedIn ? 'Escribe una nota...' : 'Escribe una nota... (Enter para enviar)'}
                value={getPending(infoTask.id).text}
                onChange={e => setPending(infoTask.id, { text: e.target.value })}
                onKeyDown={e => e.key === 'Enter' && addNote(infoTask)}
                style={{ flex:1, background:'var(--surface-2)', border:'1px solid var(--border-strong)', borderRadius:'4px', color:P.text, fontSize:'12px', padding:'6px 9px', outline:'none', minWidth:0 }}
              />
              <button
                onClick={() => addNote(infoTask)}
                title="Agregar nota"
                style={{ background:'#7c3aed', color:'#fff', border:'none', borderRadius:'4px', padding:'6px 12px', fontSize:'13px', fontWeight:'700', cursor:'pointer', flexShrink:0 }}
              >
                +
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Agendar junta modal (público) ────────────────────────────────────── */}
      {showJuntaModal && (
        <div style={overlay} onClick={closeJuntaModal}>
          <div style={modal} onClick={e=>e.stopPropagation()}>
            <ModalTitle color='#2563eb'>Agendar junta</ModalTitle>
            {juntaSaved ? (
              <>
                <p style={{ color:'var(--success)', fontSize:'14px', fontWeight:'600' }}>✓ Junta agendada correctamente.</p>
                <div style={{ display:'flex', gap:'10px', marginTop:'22px' }}>
                  <button onClick={closeJuntaModal} style={btnGold(true)}>Cerrar</button>
                </div>
              </>
            ) : (
              <>
                <label style={lbl}>Nombre</label>
                <input value={juntaForm.name} onChange={e=>setJuntaForm(p=>({...p,name:e.target.value}))}
                  placeholder="Tu nombre" style={inp} autoFocus />
                <label style={{...lbl,marginTop:'14px'}}>Motivo</label>
                <textarea value={juntaForm.reason} onChange={e=>setJuntaForm(p=>({...p,reason:e.target.value}))}
                  placeholder="¿De qué trata la junta?"
                  style={{...inp,minHeight:'60px',resize:'vertical',fontFamily:'inherit'}} />
                <label style={{...lbl,marginTop:'14px'}}>Fecha</label>
                <input type="date" value={juntaForm.date} onChange={e=>setJuntaForm(p=>({...p,date:e.target.value}))} style={inp} />
                <label style={{...lbl,marginTop:'14px'}}>Hora</label>
                <input type="time" value={juntaForm.time} onChange={e=>setJuntaForm(p=>({...p,time:e.target.value}))} style={inp} />
                <div style={{ display:'flex', gap:'10px', marginTop:'22px' }}>
                  <button
                    onClick={saveJunta}
                    disabled={juntaInvalid}
                    style={{
                      ...btnGold(true),
                      opacity: juntaInvalid ? 0.4 : 1,
                      cursor: juntaInvalid ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {juntaSaving ? 'Agendando…' : 'Agendar'}
                  </button>
                  <button onClick={closeJuntaModal} disabled={juntaSaving} style={{ ...btnGhost(true), opacity: juntaSaving?0.4:1, cursor: juntaSaving?'not-allowed':'pointer' }}>Cancelar</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── Ver juntas modal (admin) ─────────────────────────────────────────── */}
      {showArchivedList && (
        <div style={overlay} onClick={()=>setShowArchivedList(false)}>
          <div style={{ ...modal, width:'520px', maxHeight:'80vh', overflowY:'auto' }} onClick={e=>e.stopPropagation()}>
            <ModalTitle>Tareas archivadas</ModalTitle>
            {archivedTasks.length === 0 ? (
              <p style={{ color:P.textDim, fontSize:'13px' }}>No hay tareas archivadas.</p>
            ) : (
              <div style={{ display:'flex', flexDirection:'column', gap:'10px' }}>
                {archivedTasks.map(t => (
                  <div key={t.id} style={{ background:P.surface3, border:'1px solid var(--border-strong)', borderRadius:'8px', padding:'12px 14px', display:'flex', justifyContent:'space-between', alignItems:'center', gap:'10px' }}>
                    <div style={{ flex:1, minWidth:0 }}>
                      <p style={{ color:P.text, fontSize:'14px', fontWeight:'700', wordBreak:'break-word' }}>{t.name}</p>
                      <p style={{ color:P.textDim, fontSize:'12px', marginTop:'2px' }}>
                        {fmtCell(t.startDate,'long')} → {fmtCell(endDateOf(t.startDate, t.duration),'long')}
                      </p>
                      {t.completedAt && (
                        <p style={{ color:'var(--success)', fontSize:'12px', marginTop:'4px', fontWeight:'600' }}>✓ Completada el {fmtCell(t.completedAt,'long')}</p>
                      )}
                    </div>
                    <div style={{ display:'flex', flexDirection:'column', gap:'6px', flexShrink:0 }}>
                      <button
                        onClick={() => downloadPdf(t.id)}
                        disabled={pdfLoadingId !== null}
                        title="Descargar un PDF con todas las fechas y descripciones de la tarea"
                        style={{
                          display:'inline-flex', alignItems:'center', justifyContent:'center', gap:'6px',
                          background:`linear-gradient(135deg,${P.gold},${P.goldDark})`, color:P.textDark,
                          border:'none', borderRadius:'4px', padding:'6px 10px',
                          fontSize:'12px', fontWeight:'700',
                          cursor: pdfLoadingId ? 'wait' : 'pointer', opacity: pdfLoadingId && pdfLoadingId !== t.id ? 0.5 : 1,
                        }}
                      >
                        <DownloadIcon />
                        {pdfLoadingId === t.id ? 'Generando…' : 'PDF'}
                      </button>
                      {isLoggedIn && (
                        <button onClick={()=>setTaskArchived(t.id, false)} style={{ background:'transparent', color:P.goldText, border:`1px solid ${P.goldDark}`, borderRadius:'4px', padding:'5px 10px', fontSize:'12px', fontWeight:'600', cursor:'pointer' }}>
                          Desarchivar
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {!isLoggedIn && archivedTasks.length > 0 && (
              <p style={{ color:'var(--text-faint)', fontSize:'12px', marginTop:'14px' }}>Inicia sesión para desarchivar tareas.</p>
            )}
            <div style={{ display:'flex', marginTop:'20px' }}>
              <button onClick={()=>setShowArchivedList(false)} style={btnGhost(true)}>Cerrar</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Resumen inteligente modal ─────────────────────────────────────── */}
      {showSummary && (
        <div style={overlay} onClick={()=>setShowSummary(false)}>
          <div style={{ ...modal, width:'640px', maxHeight:'85vh', overflowY:'auto' }} onClick={e=>e.stopPropagation()}>
            <div style={{ display:'flex', alignItems:'center', gap:'12px', marginBottom:'18px' }}>
              <div style={{ width:'4px', height:'24px', background:P.gold, borderRadius:'2px' }} />
              <h2 style={{ color:P.text, fontSize:'18px', fontWeight:'800', flex:1 }}>Resumen</h2>
              {summary && !summaryLoading && (
                <span style={{
                  fontSize:'11px', fontWeight:'700', letterSpacing:'0.5px', borderRadius:'999px', padding:'3px 10px',
                  color: summary.source === 'ai' ? NC.purple.text : P.textDim,
                  border: `1px solid ${summary.source === 'ai' ? NC.purple.border : 'var(--border-strong)'}`,
                }}>
                  {summary.source === 'ai' ? 'Generado con IA' : 'Resumen básico'}
                </span>
              )}
            </div>

            {summaryLoading ? (
              <p style={{ color:P.textDim, fontSize:'13px', padding:'24px 0' }}>Analizando tareas, evidencias y notas…</p>
            ) : summaryError ? (
              <p style={{ color:NC.red.text, fontSize:'13px' }}>{summaryError}</p>
            ) : summary && (
              <>
                <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(100px,1fr))', gap:'8px', marginBottom:'6px' }}>
                  {([
                    { label:'Completadas', value:summary.totals.completadas, color:'var(--success)' },
                    { label:'En curso',    value:summary.totals.enCurso,     color:P.goldText },
                    { label:'Vencidas',    value:summary.totals.vencidas,    color:NC.red.text },
                    { label:'Por iniciar', value:summary.totals.porIniciar,  color:NC.blue.text },
                  ]).map(k => (
                    <div key={k.label} style={{ background:P.surface3, border:'1px solid var(--border-strong)', borderRadius:'8px', padding:'10px 12px' }}>
                      <p style={{ color:k.color, fontSize:'22px', fontWeight:'800', lineHeight:1 }}>{k.value}</p>
                      <p style={{ color:P.textDim, fontSize:'11px', marginTop:'5px', textTransform:'uppercase', letterSpacing:'0.5px' }}>{k.label}</p>
                    </div>
                  ))}
                </div>
                <SummaryText text={summary.text} />
                {summary.warning && (
                  <p style={{ color:NC.yellow.text, fontSize:'12px', marginTop:'4px' }}>
                    No se pudo usar la IA: {summary.warning} Se muestra el resumen básico.
                  </p>
                )}
              </>
            )}

            <div style={{ display:'flex', gap:'10px', marginTop:'20px' }}>
              <button onClick={generateSummary} disabled={summaryLoading} style={{ ...btnGold(true), opacity: summaryLoading?0.5:1, cursor: summaryLoading?'wait':'pointer' }}>
                {summaryLoading ? 'Generando…' : 'Regenerar'}
              </button>
              <button onClick={copySummary} disabled={!summary || summaryLoading} style={{ ...btnGhost(true), opacity: !summary || summaryLoading?0.4:1 }}>
                {summaryCopied ? 'Copiado ✓' : 'Copiar texto'}
              </button>
              <button onClick={()=>setShowSummary(false)} style={btnGhost(true)}>Cerrar</button>
            </div>
          </div>
        </div>
      )}

      {showJuntasList && (
        <div style={overlay} onClick={()=>setShowJuntasList(false)}>
          <div style={{ ...modal, width:'500px', maxHeight:'80vh', overflowY:'auto' }} onClick={e=>e.stopPropagation()}>
            <ModalTitle color='#2563eb'>Juntas agendadas</ModalTitle>
            {meetingsLoading ? (
              <p style={{ color:P.textDim, fontSize:'13px' }}>Cargando…</p>
            ) : meetings.length === 0 ? (
              <p style={{ color:P.textDim, fontSize:'13px' }}>No hay juntas agendadas.</p>
            ) : (
              <div style={{ display:'flex', flexDirection:'column', gap:'10px' }}>
                {meetings.map(m => (
                  <div key={m.id} style={{ background:P.surface3, border:'1px solid var(--border-strong)', borderRadius:'8px', padding:'12px 14px', display:'flex', justifyContent:'space-between', gap:'10px' }}>
                    <div style={{ flex:1, minWidth:0 }}>
                      <p style={{ color:P.text, fontSize:'14px', fontWeight:'700' }}>{m.name}</p>
                      <p style={{ color:P.textDim, fontSize:'12px', marginTop:'2px' }}>{m.reason}</p>
                      <p style={{ color:NC.blue.text, fontSize:'12px', marginTop:'4px', fontWeight:'600' }}>{fmtCell(m.date,'long')} · {m.time}</p>
                    </div>
                    <button onClick={()=>deleteMeeting(m.id)} style={{ background:P.danger, color:'#fff', border:'none', borderRadius:'4px', padding:'4px 10px', fontSize:'12px', cursor:'pointer', height:'fit-content', flexShrink:0 }}>
                      Eliminar
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div style={{ display:'flex', marginTop:'20px' }}>
              <button onClick={()=>setShowJuntasList(false)} style={btnGhost(true)}>Cerrar</button>
            </div>
          </div>
        </div>
      )}

      {/* ── DayNote / Evidence modal ───────────────────────────────────────── */}
      {activeDayCell && (
        <div style={overlay} onClick={closeDayModal}>
          <div style={{
            background:P.surface, border:`1px solid ${P.border}`, borderTop:'4px solid #dc2626',
            borderRadius:'16px', padding:'28px 32px', width:'560px', maxWidth:'96vw',
            maxHeight:'90vh', overflowY:'auto', color:P.text,
            boxShadow:'var(--shadow-lg)',
          }} onClick={e => e.stopPropagation()}>

            {/* Header */}
            <div style={{ display:'flex', alignItems:'flex-start', gap:'12px', marginBottom:'20px' }}>
              <div style={{ width:'4px', height:'32px', background:'#dc2626', borderRadius:'2px', flexShrink:0, marginTop:'2px' }} />
              <div style={{ flex:1 }}>
                <h2 style={{ color:'var(--danger-text)', fontSize:'15px', fontWeight:'800', letterSpacing:'1.5px', textTransform:'uppercase' }}>
                  {dayNoteMode === 'view' ? 'Evidencia' : dayNoteMode === 'add' ? 'Añadir Evidencia' : 'Editar Evidencia'}
                </h2>
                <p style={{ fontSize:'12px', color:'var(--text-faint)', marginTop:'3px' }}>
                  {activeDayCell.task.name} <span style={{ color:'var(--border-strong)' }}>·</span> {fmtCell(activeDayCell.date, 'long')}
                </p>
              </div>
              <button onClick={closeDayModal} style={{ background:'none', border:'none', color:'var(--text-faint)', cursor:'pointer', fontSize:'20px', lineHeight:1, padding:'0 2px', flexShrink:0 }}>✕</button>
            </div>

            {dayNoteLoading && (
              <p style={{ color:'var(--text-faint)', textAlign:'center', padding:'28px 0', fontSize:'13px' }}>Cargando evidencia...</p>
            )}

            {/* VIEW MODE */}
            {!dayNoteLoading && dayNoteMode === 'view' && activeDayNote && (
              <div>
                {activeDayNote.title && (
                  <h3 style={{ fontSize:'19px', fontWeight:'700', color:P.text, marginBottom:'8px', lineHeight:1.3 }}>
                    {activeDayNote.title}
                  </h3>
                )}
                {activeDayNote.text && (
                  <p style={{ fontSize:'14px', color:'var(--text-dim)', lineHeight:1.7, marginBottom:'16px', whiteSpace:'pre-wrap' }}>
                    {activeDayNote.text}
                  </p>
                )}

                {/* File gallery */}
                {activeDayNote.files.length > 0 && (
                  <div style={{ display:'flex', flexDirection:'column', gap:'10px', marginBottom:'14px' }}>
                    {/* Image grid */}
                    {activeDayNote.files.filter(f => f.fileType === 'image').length > 0 && (
                      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(150px,1fr))', gap:'8px' }}>
                        {activeDayNote.files.filter(f => f.fileType === 'image').map(f => f.missing ? (
                          <div key={f.id} style={{ borderRadius:'6px', overflow:'hidden', border:'1px dashed var(--border-strong)', background:'var(--surface-3)', aspectRatio:'4/3' }}>
                            <MissingFile name={f.fileName} />
                          </div>
                        ) : (
                          <div key={f.id} onClick={() => openFile(f)} title="Ver imagen"
                            style={{ display:'block', borderRadius:'6px', overflow:'hidden', border:'1px solid var(--border)', background:'var(--surface-3)', aspectRatio:'4/3', cursor:'pointer' }}>
                            <img src={f.fileUrl} alt={f.fileName} style={{ width:'100%', height:'100%', objectFit:'cover', display:'block' }} />
                          </div>
                        ))}
                      </div>
                    )}
                    {/* PDF links */}
                    {activeDayNote.files.filter(f => f.fileType === 'pdf').map(f => (
                      <button key={f.id} onClick={() => openFile(f)} disabled={f.missing}
                        title={f.missing ? 'Archivo no disponible en el servidor' : undefined}
                        style={{ display:'inline-flex', alignItems:'center', gap:'8px', padding:'10px 16px', background:'var(--danger-soft)', border:`1px ${f.missing ? 'dashed' : 'solid'} var(--danger-border)`, borderRadius:'8px', color:'var(--danger-text)', fontSize:'13px', fontWeight:'600', cursor: f.missing ? 'not-allowed' : 'pointer', opacity: f.missing ? 0.55 : 1 }}>
                        📄 {f.fileName || 'Abrir PDF'}{f.missing && ' (no disponible)'}
                      </button>
                    ))}
                  </div>
                )}

                <p style={{ fontSize:'11px', color:'var(--border-strong)', marginTop:'10px' }}>
                  {activeDayNote.author} · {fmtNoteDate(activeDayNote.createdAt)}
                  {activeDayNote.files.length > 0 && ` · ${activeDayNote.files.length} archivo${activeDayNote.files.length > 1 ? 's' : ''}`}
                </p>
                {isLoggedIn && (
                  <div style={{ display:'flex', gap:'10px', marginTop:'20px' }}>
                    <button onClick={() => { setDayNoteMode('edit'); setPendingFiles([]) }} style={btnGhost(true)}>Editar</button>
                    <button onClick={deleteDayNote} style={{ ...btnGhost(true), color:'var(--danger-text)', borderColor:'var(--danger-border)' }}>Eliminar evidencia</button>
                  </div>
                )}
              </div>
            )}

            {/* ADD / EDIT MODE */}
            {!dayNoteLoading && (dayNoteMode === 'add' || dayNoteMode === 'edit') && (
              <div>
                <label style={lbl}>Título</label>
                <input
                  value={dayNoteForm.title}
                  onChange={e => setDayNoteForm(p => ({ ...p, title: e.target.value }))}
                  placeholder="Ej. Actualización entregada al cliente"
                  style={inp} autoFocus
                />
                <label style={{ ...lbl, marginTop:'14px' }}>Descripción</label>
                <textarea
                  value={dayNoteForm.text}
                  onChange={e => setDayNoteForm(p => ({ ...p, text: e.target.value }))}
                  placeholder="Describe lo que se realizó..."
                  style={{ ...inp, minHeight:'68px', resize:'vertical', fontFamily:'inherit' }}
                />

                {/* Existing files (edit mode) */}
                {dayNoteMode === 'edit' && activeDayNote && activeDayNote.files.length > 0 && (
                  <div style={{ marginTop:'16px' }}>
                    <label style={lbl}>Archivos actuales</label>
                    <div style={{ display:'flex', flexWrap:'wrap', gap:'8px' }}>
                      {activeDayNote.files.map(f => (
                        <div key={f.id} style={{ position:'relative', borderRadius:'6px', overflow:'visible' }}>
                          {f.fileType === 'image' ? (
                            <div style={{ width:'90px', height:'70px', borderRadius:'6px', overflow:'hidden', border:`1px ${f.missing ? 'dashed' : 'solid'} var(--border-strong)`, background:'var(--surface-3)' }}>
                              {f.missing
                                ? <MissingFile name={f.fileName} compact />
                                : <img src={f.fileUrl} alt={f.fileName} style={{ width:'100%', height:'100%', objectFit:'cover' }} />}
                            </div>
                          ) : (
                            <div style={{ width:'90px', height:'70px', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', border:'1px solid var(--border-strong)', borderRadius:'6px', background:'var(--danger-soft)', gap:'4px' }}>
                              <span style={{ fontSize:'22px' }}>📄</span>
                              <span style={{ fontSize:'9px', color:'var(--text-dim)', textAlign:'center', padding:'0 4px', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', width:'82px' }}>{f.fileName}</span>
                            </div>
                          )}
                          <button
                            onClick={() => removeExistingFile(f.id)}
                            title="Eliminar archivo"
                            style={{ position:'absolute', top:'-6px', right:'-6px', width:'18px', height:'18px', borderRadius:'50%', background:'#dc2626', border:'none', color:'#fff', fontSize:'10px', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center', fontWeight:'700', zIndex:10 }}
                          >✕</button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* New files picker */}
                <div style={{ marginTop:'16px' }}>
                  <label style={lbl}>
                    {dayNoteMode === 'edit' ? 'Añadir más archivos' : 'Fotos o PDFs de evidencia'}
                    <span style={{ marginLeft:'6px', color:'var(--border-strong)', textTransform:'none', letterSpacing:0 }}>(múltiples · máx. {MAX_FILE_SIZE_MB} MB c/u)</span>
                  </label>
                  <input
                    type="file" multiple accept="image/*,.pdf"
                    onChange={handleFilesChange}
                    style={{ display:'block', color:'var(--text-dim)', fontSize:'13px', marginBottom:'10px', cursor:'pointer' }}
                  />
                  {/* Pending files preview */}
                  {pendingFiles.length > 0 && (
                    <div style={{ display:'flex', flexWrap:'wrap', gap:'8px', marginTop:'6px' }}>
                      {pendingFiles.map((f, i) => (
                        <div key={i} style={{ position:'relative' }}>
                          {f.fileType === 'image' ? (
                            <div onClick={() => openFile(f)} title="Ver imagen" style={{ width:'90px', height:'70px', borderRadius:'6px', overflow:'hidden', border:'1px solid var(--text-faint)', background:'var(--surface-3)', cursor:'pointer' }}>
                              <img src={f.fileUrl} alt={f.fileName} style={{ width:'100%', height:'100%', objectFit:'cover' }} />
                            </div>
                          ) : (
                            <div style={{ width:'90px', height:'70px', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', border:'1px solid var(--text-faint)', borderRadius:'6px', background:'var(--danger-soft)', gap:'4px' }}>
                              <span style={{ fontSize:'22px' }}>📄</span>
                              <span style={{ fontSize:'9px', color:'var(--text-dim)', textAlign:'center', padding:'0 4px', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', width:'82px' }}>{f.fileName}</span>
                            </div>
                          )}
                          <button
                            onClick={() => removePendingFile(i)}
                            title="Quitar"
                            style={{ position:'absolute', top:'-6px', right:'-6px', width:'18px', height:'18px', borderRadius:'50%', background:'var(--text-faint)', border:'none', color:'#fff', fontSize:'10px', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center', fontWeight:'700', zIndex:10 }}
                          >✕</button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div style={{ display:'flex', gap:'10px', marginTop:'22px' }}>
                  <button
                    onClick={saveDayNote}
                    disabled={!dayNoteForm.title.trim() || savingEvidence}
                    style={{
                      ...btnGold(true),
                      background:'linear-gradient(135deg,#ef4444,#991b1b)',
                      opacity: !dayNoteForm.title.trim() || savingEvidence ? 0.4 : 1,
                      cursor: !dayNoteForm.title.trim() || savingEvidence ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {savingEvidence
                      ? 'Guardando…'
                      : `Guardar evidencia${pendingFiles.length > 0 ? ` (${pendingFiles.length} archivo${pendingFiles.length > 1 ? 's' : ''})` : ''}`}
                  </button>
                  <button
                    onClick={() => dayNoteMode === 'edit' ? setDayNoteMode('view') : closeDayModal()}
                    style={btnGhost(true)}
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Task modal ─────────────────────────────────────────────────────── */}
      {showTaskModal && (
        <div style={overlay} onClick={()=>setShowTaskModal(false)}>
          <div style={{ ...modal, width:'460px', maxHeight:'92vh', overflowY:'auto' }} onClick={e=>e.stopPropagation()}>
            <ModalTitle>{editingTask ? 'Editar tarea' : 'Nueva tarea'}</ModalTitle>
            <label style={lbl}>Nombre de la tarea</label>
            <input value={form.name} onChange={e=>setForm(p=>({...p,name:e.target.value}))}
              placeholder="Descripción de la tarea..." style={inp} autoFocus />
            <label style={{...lbl,marginTop:'14px'}}>Fecha de inicio</label>
            <input type="date" value={form.startDate}
              onChange={e=>setForm(p=>({...p,startDate:e.target.value}))} style={inp} />
            <label style={{...lbl,marginTop:'14px'}}>Duración (días hábiles)</label>
            <input type="number" min={1} value={form.duration}
              onChange={e=>{const v=e.target.value;setForm(p=>({...p,duration:v===''?'':parseInt(v)}))}}
              style={inp} />
            <label style={{...lbl,marginTop:'14px'}}>Descripción / Contexto</label>
            <textarea value={form.notes} onChange={e=>setForm(p=>({...p,notes:e.target.value}))}
              placeholder="Notas o comentarios generales..."
              style={{...inp,minHeight:'60px',resize:'vertical',fontFamily:'inherit'}} />
            {editingTask && (
              <>
                <label style={{...lbl,marginTop:'14px'}}>Nota del cambio <span style={{ color:'var(--text-faint)', textTransform:'none', letterSpacing:0 }}>(opcional — se guardará en el historial)</span></label>
                <input
                  value={form.changeNote}
                  onChange={e=>setForm(p=>({...p,changeNote:e.target.value}))}
                  placeholder="¿Qué cambió y por qué?"
                  style={{...inp, borderColor:'#1d4ed8'}}
                />
                <label style={{ display:'flex', alignItems:'center', gap:'8px', marginTop:'16px', cursor:'pointer' }}>
                  <input
                    type="checkbox"
                    checked={form.completed}
                    onChange={e => {
                      const checked = e.target.checked
                      setForm(p => ({ ...p, completed: checked, completedAt: checked ? (p.completedAt || todayYMD()) : '', archived: checked ? p.archived : false }))
                    }}
                    style={{ width:'16px', height:'16px', accentColor:'#16a34a', cursor:'pointer' }}
                  />
                  <span style={{ fontSize:'13px', color:P.text, fontWeight:'600' }}>Marcar como completada</span>
                </label>
                {form.completed && (
                  <>
                    <label style={{...lbl,marginTop:'10px'}}>Fecha de finalización</label>
                    <input type="date" value={form.completedAt}
                      onChange={e=>setForm(p=>({...p,completedAt:e.target.value}))}
                      style={{...inp, borderColor:'#16a34a'}} />
                    <label style={{ display:'flex', alignItems:'center', gap:'8px', marginTop:'14px', cursor:'pointer' }}>
                      <input
                        type="checkbox"
                        checked={form.archived}
                        onChange={e => { const checked = e.target.checked; setForm(p => ({ ...p, archived: checked })) }}
                        style={{ width:'16px', height:'16px', accentColor:P.gold, cursor:'pointer' }}
                      />
                      <span style={{ fontSize:'13px', color:P.text, fontWeight:'600' }}>Marcar como archivada</span>
                      <span style={{ fontSize:'11px', color:'var(--text-faint)' }}>(se oculta del cronograma)</span>
                    </label>
                  </>
                )}
              </>
            )}
            <div style={{ display:'flex', gap:'10px', marginTop:'22px' }}>
              <button
                onClick={saveTask}
                disabled={!form.name.trim()||!form.duration||Number(form.duration)<1}
                style={{
                  ...btnGold(true),
                  opacity:(!form.name.trim()||!form.duration||Number(form.duration)<1)?0.4:1,
                  cursor:(!form.name.trim()||!form.duration||Number(form.duration)<1)?'not-allowed':'pointer',
                }}
              >
                {editingTask ? 'Guardar cambios' : 'Agregar tarea'}
              </button>
              <button onClick={()=>setShowTaskModal(false)} style={btnGhost(true)}>Cancelar</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Image preview modal ─────────────────────────────────────────────── */}
      {previewFile && (
        <div
          onClick={() => setPreviewFile(null)}
          style={{
            position:'fixed', inset:0, zIndex:1000,
            background:'rgba(0,0,0,0.88)',
            display:'flex', alignItems:'center', justifyContent:'center',
            cursor:'zoom-out', padding:'24px',
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              position:'relative', maxWidth:'95vw', maxHeight:'92vh',
              display:'flex', flexDirection:'column', alignItems:'center', gap:'12px',
            }}
          >
            <div style={{ display:'flex', alignItems:'center', gap:'12px', maxWidth:'95vw' }}>
              <span style={{ color:'#ddd', fontSize:'13px', fontWeight:'600', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
                {previewFile.fileName || 'Imagen'}
              </span>
              <button
                onClick={() => setPreviewFile(null)}
                title="Cerrar (Esc)"
                style={{
                  background:'#222', border:'1px solid #555', borderRadius:'6px',
                  color:'#eee', fontSize:'16px', lineHeight:1, padding:'6px 10px', cursor:'pointer', flexShrink:0,
                }}
              >
                ✕
              </button>
            </div>
            <img
              src={previewFile.fileUrl}
              alt={previewFile.fileName || 'Imagen'}
              style={{ maxWidth:'95vw', maxHeight:'82vh', objectFit:'contain', borderRadius:'8px', boxShadow:'0 8px 40px rgba(0,0,0,0.6)' }}
            />
          </div>
        </div>
      )}
    </div>
  )
}
