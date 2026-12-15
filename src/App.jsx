import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Bell, CalendarCheck, Camera, Check, ChevronLeft, ChevronRight, Contrast, Eye, EyeOff,
  Home, ListChecks, LogOut, Pencil, Plus, RefreshCw, Repeat, Settings, Trash2, X
} from 'lucide-react'
import {
  addDaysStr, bestStreak, CATEGORIES, checksInLastDays, currentStreak, dueLabel,
  frequencyLabel, habitFrequencyLabel, habitRepeat, isChecked, isHabitScheduled, isOverdue,
  longDateStr, newId, parseSubtasks, parseWeekdays, PRIORITIES, priorityLabel,
  shortDateStr, sortTasks, todayStr, TZ, weekdayOf
} from './lib.js'
import * as api from './api.js'
import {
  avatarUrlFor, getSessionUser, onAuthChange, signOut as supabaseSignOut, getAccessToken,
  profileFor, removeAvatar, signUp, signIn, signInWithGoogle, sendPasswordReset, updateAvatar, updatePassword,
  updateProfile, applyRecoveryLink, supabaseConfigured, isPasswordRecoveryPending,
  clearPasswordRecovery
} from './auth.js'

const AUTH_KEY = 'ritmo-auth-v1'
const WEEKDAY_LABELS_MON_FIRST = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'] // Mon..Sun
const WEEKDAY_NUMS_MON_FIRST = [1, 2, 3, 4, 5, 6, 0]
const WEEKDAY_NAMES_MON_FIRST = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']

function loadAuth() {
  try {
    const raw = localStorage.getItem(AUTH_KEY)
    return raw ? JSON.parse(raw) : null
  } catch { return null }
}

function BrandMark() {
  return (
    <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <circle cx="14" cy="18" r="8.5" stroke="#fff" strokeWidth="3" />
      <circle cx="14" cy="18" r="2.6" fill="#fff" />
      <path d="M19.5 9.5 23 13l5.5-6" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/* ---------- Estado vazio desenhado ---------- */
/* Ícone discreto num círculo, título curto, texto de apoio e, quando faz
   sentido, uma ação clara — em vez de tela vazia ou texto solto. */
function EmptyState({ icon, title, text, actionLabel, onAction }) {
  return (
    <div className="empty-state">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {actionLabel && (
        <button type="button" className="btn-secondary" onClick={onAction}>{actionLabel}</button>
      )}
    </div>
  )
}

/* ---------- Tela de abertura (splash) ---------- */
/* Marca do Ritmo em tela cheia, breve e calma. Aparece ao abrir o app e
   some com um fade quando o conteúdo está pronto — nunca trava o app:
   dois temporizadores curtos garantem que ela sempre desaparece. */
function Splash({ phase }) {
  if (!phase) return null
  return (
    <div className={`splash${phase === 'leaving' ? ' leaving' : ''}`} aria-hidden="true">
      <div className="mark"><BrandMark /></div>
      <div className="name">Ritmo</div>
      <div className="tagline">Tarefas e hábitos, com calma.</div>
    </div>
  )
}

/* ---------- Entrar / Criar conta / Recuperar senha (Supabase Auth quando configurado) ---------- */
function AuthView({ onEnter }) {
  const real = supabaseConfigured
  // Se a página abriu pelo link de recuperação, já começa no formulário de
  // nova senha — não depende só do evento onAuthStateChange, que pode ter
  // disparado antes desta tela existir.
  const [mode, setMode] = useState(() => (real && isPasswordRecoveryPending() ? 'nova-senha' : 'entrar')) // 'entrar' | 'criar' | 'recuperar' | 'nova-senha'
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [pass, setPass] = useState('')
  const [pass2, setPass2] = useState('')
  const [link, setLink] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [msg, setMsg] = useState('')
  const [msgKind, setMsgKind] = useState('info')
  const [busy, setBusy] = useState(false)
  const criar = mode === 'criar'
  const recuperar = mode === 'recuperar'
  const novaSenha = mode === 'nova-senha'

  // O link de recuperação do Supabase abre o app com uma sessão de
  // recuperação: trocamos para o formulário de nova senha — e nunca entramos
  // direto no app com essa sessão. Também cobre o caso de o evento já ter
  // disparado antes desta tela montar: o sinal persistente já foi checado
  // no estado inicial acima.
  useEffect(() => {
    if (!real) return undefined
    if (isPasswordRecoveryPending()) { setMode('nova-senha'); setMsg('') }
    return onAuthChange((event) => {
      if (event === 'PASSWORD_RECOVERY') { setMode('nova-senha'); setMsg('') }
      // A sessão de recuperação também pode chegar como SIGNED_IN (fluxo
      // PKCE): continua sendo recuperação, não login normal.
      if (event === 'SIGNED_IN' && isPasswordRecoveryPending()) { setMode('nova-senha'); setMsg('') }
    })
  }, [real])

  const say = (text, kind = 'info') => { setMsg(text); setMsgKind(kind) }
  const canSubmit = novaSenha
    ? pass.length >= 6 && pass === pass2
    : recuperar
      ? email.trim()
      : email.trim() && pass.length >= 6 && (!criar || name.trim())

  const submit = async (e) => {
    e.preventDefault()
    if (!canSubmit || busy) return
    if (!real) {
      // Sem Supabase configurado: mantém a entrada local de antes.
      onEnter({ name: criar ? name.trim() : '', email: email.trim() })
      return
    }
    setBusy(true)
    setMsg('')
    try {
      if (criar) {
        const r = await signUp({ name: name.trim(), email: email.trim(), password: pass })
        if (r.error) return say(r.error, 'error')
        if (r.needsConfirmation) {
          say('Conta criada. Enviamos um link de confirmação para o seu e-mail — clique nele para entrar.')
          setMode('entrar')
          return
        }
        const token = await getAccessToken()
        onEnter(r.user, token)
      } else if (recuperar) {
        const r = await sendPasswordReset(email.trim())
        if (r.error) return say(r.error, 'error')
        say('Se existir uma conta com este e-mail, enviamos um link para criar uma nova senha. Verifique também a caixa de spam.')
      } else if (novaSenha) {
        const r = await updatePassword(pass)
        if (r.error) return say(r.error, 'error')
        const token = await getAccessToken()
        onEnter(r.user, token)
      } else {
        const r = await signIn({ email: email.trim(), password: pass })
        if (r.error) return say(r.error, 'error')
        const token = await getAccessToken()
        onEnter(r.user, token)
      }
    } finally {
      setBusy(false)
    }
  }

  const google = async () => {
    if (!real || busy) return
    setBusy(true)
    const r = await signInWithGoogle()
    setBusy(false)
    if (r?.error) say(r.error, 'error')
    // Sucesso: o Google redireciona de volta e a sessão entra sozinha.
  }

  // No APK (WebView), o link do e-mail abre no Chrome externo, e não dentro
  // do app — então o usuário pode colar o link aqui e a sessão de
  // recuperação passa a valer dentro do app.
  const useLink = async () => {
    if (!real || busy || !link.trim()) return
    setBusy(true)
    setMsg('')
    try {
      const r = await applyRecoveryLink(link.trim())
      if (r.error) return say(r.error, 'error')
      setLink('')
      setMode('nova-senha')
      say('Link reconhecido. Digite sua nova senha.')
    } finally {
      setBusy(false)
    }
  }

  // Abandonar a recuperação: limpa o sinal e sai da sessão de recuperação,
  // para o app não entrar sozinho na próxima vez com ela.
  const backToLogin = () => {
    if (novaSenha) {
      clearPasswordRecovery()
      supabaseSignOut()
    }
    setMode('entrar')
    setMsg('')
  }

  const title = criar ? 'Criar conta' : recuperar ? 'Recuperar senha' : novaSenha ? 'Nova senha' : 'Entrar'
  const sub = criar
    ? 'Comece a organizar seus hábitos e tarefas.'
    : recuperar
      ? 'Digite seu e-mail para enviarmos um link de recuperação.'
      : novaSenha
        ? 'Digite sua nova senha.'
        : 'Organize sua rotina com calma.'

  return (
    <div className="auth">
      <div className="brand">
        <div className="mark"><BrandMark /></div>
        <div className="name">Ritmo</div>
      </div>

      <h1 className="auth-title">{title}</h1>
      <p className="auth-sub">{sub}</p>
      {msg && <div className={`auth-msg show ${msgKind === 'error' ? 'error' : ''}`} role="status">{msg}</div>}

      <form onSubmit={submit} noValidate>
        {criar && (
          <div className="field">
            <label htmlFor="auth-name">Nome</label>
            <input className="input" id="auth-name" type="text" placeholder="Seu nome" autoComplete="name"
              value={name} onChange={(e) => setName(e.target.value)} />
          </div>
        )}
        {!novaSenha && (
          <div className="field">
            <label htmlFor="auth-email">E-mail</label>
            <input className="input" id="auth-email" type="email" placeholder="seu@email.com" autoComplete="email"
              value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
        )}
        {!recuperar && (
          <div className="field">
            <div className="label-row">
              <label htmlFor="auth-pass">{novaSenha ? 'Nova senha' : 'Senha'}</label>
              {mode === 'entrar' && (
                <button type="button" className="link" onClick={() => { setMode('recuperar'); setMsg('') }}>
                  Esqueceu a senha?
                </button>
              )}
            </div>
            <div className="input-wrap">
              <input className="input" id="auth-pass" type={showPass ? 'text' : 'password'}
                placeholder={novaSenha || criar ? 'Mínimo de 6 caracteres' : '••••••••'}
                autoComplete={criar ? 'new-password' : novaSenha ? 'new-password' : 'current-password'}
                style={{ paddingRight: 52 }} value={pass} onChange={(e) => setPass(e.target.value)} />
              <button type="button" className="eye" aria-label={showPass ? 'Ocultar senha' : 'Mostrar senha'}
                onClick={() => setShowPass((s) => !s)}>
                {showPass ? <EyeOff size={22} /> : <Eye size={22} />}
              </button>
            </div>
          </div>
        )}
        {novaSenha && (
          <div className="field">
            <label htmlFor="auth-pass2">Confirmar nova senha</label>
            <input className="input" id="auth-pass2" type={showPass ? 'text' : 'password'}
              placeholder="Repita a nova senha" autoComplete="new-password"
              value={pass2} onChange={(e) => setPass2(e.target.value)} />
            {pass && pass2 && pass !== pass2 && <p className="field-error">As senhas não são iguais.</p>}
          </div>
        )}
        <button type="submit" className="btn-primary" disabled={!canSubmit || busy}>
          {busy ? 'Aguarde…' : criar ? 'Criar conta' : recuperar ? 'Enviar link' : novaSenha ? 'Salvar nova senha' : 'Entrar'}
        </button>
        {real && recuperar && (
          <div style={{ marginTop: 20 }}>
            <div className="divider"><span>ou</span></div>
            <div className="field" style={{ marginTop: 16 }}>
              <label htmlFor="auth-link">Já recebeu o link? Cole aqui para abrir no app</label>
              <input className="input" id="auth-link" type="url" placeholder="Cole o link do e-mail" autoComplete="off"
                value={link} onChange={(e) => setLink(e.target.value)} />
            </div>
            <button type="button" className="btn-secondary" onClick={useLink} disabled={!link.trim() || busy}>
              Usar link
            </button>
            <p className="section-sub" style={{ marginTop: 10 }}>
              Útil no aplicativo instalado: o link do e-mail abre no navegador, e colando aqui a recuperação passa a valer dentro do app.
            </p>
          </div>
        )}
        {real && !recuperar && !novaSenha && (
          <>
            <div className="divider"><span>ou</span></div>
            <button type="button" className="btn-google" onClick={google} disabled={busy}>
              <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.5 6.1 29.5 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z" /><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.5 6.1 29.5 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" /><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" /><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" /></svg>
              Entrar com Google
            </button>
          </>
        )}
        {!real && (
          <button type="button" className="btn-secondary" onClick={() => onEnter({ name: '', email: '' })}>
            Explorar sem conta
          </button>
        )}
      </form>

      <p className="auth-foot">
        {recuperar || novaSenha ? (
          <>
            Lembrou a senha?{' '}
            <button type="button" onClick={backToLogin}>Voltar para o login</button>
          </>
        ) : criar ? (
          <>
            Já tem uma conta?{' '}
            <button type="button" onClick={() => { setMode('entrar'); setMsg('') }}>Entrar</button>
          </>
        ) : (
          <>
            Ainda não tem conta?{' '}
            <button type="button" onClick={() => { setMode('criar'); setMsg('') }}>Criar conta</button>
          </>
        )}
      </p>
    </div>
  )
}

/* ---------- Linhas ---------- */
function TaskRow({ task, today, onToggle, onEdit, onDelete, showDelete }) {
  const overdue = isOverdue(task, today)
  // Excluir em dois toques: o primeiro pede confirmação na própria linha e
  // volta sozinho depois de 3 s; o segundo exclui de verdade.
  const [confirming, setConfirming] = useState(false)
  const confirmTimer = useRef(null)
  useEffect(() => () => { if (confirmTimer.current) clearTimeout(confirmTimer.current) }, [])
  const askDelete = () => {
    setConfirming(true)
    if (confirmTimer.current) clearTimeout(confirmTimer.current)
    confirmTimer.current = setTimeout(() => setConfirming(false), 3000)
  }
  return (
    <div className={`task ${task.done ? 'done' : ''}`}>
      <button className="check" onClick={() => onToggle(task)} aria-pressed={task.done}
        aria-label={task.done ? 'Reabrir tarefa' : 'Concluir tarefa'}>
        <Check />
      </button>
      <button className="task-main" onClick={() => onEdit(task)}>
        <div className={`task-title ${task.done ? 'done' : ''}`}>{task.title}</div>
        <div className="task-meta">
          {overdue && <span className="tag strong">Atrasada</span>}
          <span className={`tag prio-${task.priority || 'media'}`}>{priorityLabel(task.priority)}</span>
          {task.category && <span className="tag">{task.category}</span>}
          <span>{dueLabel(task.due_date, today)}</span>
          {(task.subtasks || []).length > 0 && (
            <span>{(task.subtasks || []).filter((s) => s.done).length}/{(task.subtasks || []).length}</span>
          )}
        </div>
      </button>
      {showDelete && (
        confirming ? (
          <button className="del confirming" onClick={() => onDelete(task)}>Excluir?</button>
        ) : (
          <button className="del" onClick={askDelete} aria-label="Excluir tarefa"><Trash2 size={17} /></button>
        )
      )}
    </div>
  )
}

/* ---------- Linha só de leitura (Início: visão geral, sem ação) ---------- */
function TodayTaskRow({ task, today, onOpen }) {
  const overdue = isOverdue(task, today)
  return (
    <div className={`task ${task.done ? 'done' : ''}`}>
      <button className="task-main" onClick={() => onOpen(task)}>
        <div className="task-title">{task.title}</div>
        <div className="task-meta">
          {overdue && <span className="tag strong">Atrasada</span>}
          <span className={`tag prio-${task.priority || 'media'}`}>{priorityLabel(task.priority)}</span>
          {task.category && <span className="tag">{task.category}</span>}
          <span>{dueLabel(task.due_date, today)}</span>
        </div>
      </button>
    </div>
  )
}

/* Data local (America/Sao_Paulo) em que uma tarefa foi concluída. */
function doneLocalDate(iso) {
  if (!iso) return ''
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date(iso))
}

function HabitRow({ habit, checks, today, onToggle, onEdit, withWeek }) {
  const weekdays = parseWeekdays(habit.weekdays)
  const streak = currentStreak(habit, checks, today)
  const monday = addDaysStr(today, -((weekdayOf(today) + 6) % 7))
  const days = Array.from({ length: 7 }, (_, i) => addDaysStr(monday, i))
  const done = isChecked(checks, habit.id, today)
  return (
    <div className={`habit ${done ? 'done' : ''}`}>
      <button className="check" onClick={() => onToggle(habit.id, today)} aria-pressed={done}
        aria-label={done ? 'Desmarcar hábito' : 'Marcar hábito feito'}>
        <Check />
      </button>
      <button className="habit-main" onClick={() => onEdit(habit)}>
        <div className="habit-name">{habit.name}</div>
        <div className="habit-meta">
          {habitFrequencyLabel(habit)}
          {streak > 0 && <span> · {streak} {streak === 1 ? 'dia' : 'dias'} seguidos</span>}
        </div>
      </button>
      {withWeek && (
        <div className="week" aria-hidden="true">
          {days.map((date, i) => (
            <i key={date} className={`${isChecked(checks, habit.id, date) ? 'on' : ''} ${date === today ? 'today' : ''}`} />
          ))}
        </div>
      )}
    </div>
  )
}

/* ---------- Folha inferior: criar / editar tarefa ou hábito ---------- */
function ItemSheet({ sheet, today, onClose, onSaveTask, onSaveHabit, onDeleteTask, onDeleteHabit }) {
  const editingTask = sheet.task || null
  const editingHabit = sheet.habit || null
  const [kind, setKind] = useState(sheet.kind || (editingHabit ? 'habito' : 'tarefa'))
  const [title, setTitle] = useState(editingTask?.title || editingHabit?.name || '')
  const [notes, setNotes] = useState(editingTask?.notes || '')
  const [due, setDue] = useState(editingTask ? (editingTask.due_date || '') : today)
  const [weekdays, setWeekdays] = useState(editingHabit ? parseWeekdays(editingHabit.weekdays) : [0, 1, 2, 3, 4, 5, 6])
  const [priority, setPriority] = useState(editingTask?.priority || 'media')
  const [category, setCategory] = useState(editingTask?.category || 'Pessoal')
  // Frequência do hábito: 'todos' (todos os dias), 'dias' (dias da semana)
  // ou 'cada' (a cada X dias, a partir de hoje ou da criação).
  const initialRep = editingHabit ? habitRepeat(editingHabit) : { type: 'weekdays', interval: 1, weekdays: [0, 1, 2, 3, 4, 5, 6] }
  const [freqMode, setFreqMode] = useState(initialRep.type === 'every' ? 'cada' : (initialRep.weekdays.length === 7 ? 'todos' : 'dias'))
  const [interval, setInterval] = useState(initialRep.interval || 2)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const isTask = kind === 'tarefa'
  const toggleDay = (n) => setWeekdays((w) => (w.includes(n) ? w.filter((d) => d !== n) : [...w, n].sort()))
  const canSave = title.trim() && (isTask || weekdays.length > 0)
  // Tem algo escrito que ainda não foi salvo? Fechar nesse caso pede
  // confirmação, em vez de jogar o texto fora sem avisar.
  const initialTitle = editingTask?.title || editingHabit?.name || ''
  const initialNotes = editingTask?.notes || ''
  const initialDue = editingTask ? (editingTask.due_date || '') : today
  const initialWeekdays = editingHabit ? parseWeekdays(editingHabit.weekdays) : [0, 1, 2, 3, 4, 5, 6]
  const dirty = title !== initialTitle || notes !== initialNotes || due !== initialDue
    || JSON.stringify([...weekdays].sort()) !== JSON.stringify([...initialWeekdays].sort())
    || priority !== (editingTask?.priority || 'media') || category !== (editingTask?.category || 'Pessoal')
    || freqMode !== (initialRep.type === 'every' ? 'cada' : (initialRep.weekdays.length === 7 ? 'todos' : 'dias'))
    || interval !== (initialRep.interval || 2)

  // Botão voltar do Android fecha a folha, como num app nativo — em vez de
  // sair do app. A folha empilha um estado no histórico ao abrir; o voltar
  // desfaz esse estado e fecha a folha.
  const pushedRef = useRef(false)
  const closingRef = useRef(false)
  useEffect(() => {
    try {
      window.history.pushState({ ritmoSheet: true }, '')
      pushedRef.current = true
    } catch { /* sem histórico: o voltar continua como antes */ }
    const onPop = () => {
      if (closingRef.current) { closingRef.current = false; return }
      onClose()
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const doClose = () => {
    if (pushedRef.current) {
      closingRef.current = true
      try { window.history.back() } catch { /* segue sem histórico */ }
    }
    onClose()
  }
  const requestClose = () => {
    if (saving) return
    if (dirty) { setConfirmDiscard(true); return }
    doClose()
  }

  const save = async () => {
    if (!canSave || saving) return
    setSaving(true)
    setError('')
    try {
      if (isTask) await onSaveTask({ title: title.trim(), notes: notes.trim(), due_date: due || null, priority, category })
      else {
        const mode = freqMode === 'cada'
          ? { repeat_type: 'every', repeat_interval: interval, repeat_start: editingHabit?.repeat_start || today, weekdays: parseWeekdays(editingHabit?.weekdays) }
          : freqMode === 'todos'
            ? { repeat_type: 'weekdays', repeat_interval: 1, weekdays: [0, 1, 2, 3, 4, 5, 6] }
            : { repeat_type: 'weekdays', repeat_interval: 1, weekdays }
        await onSaveHabit({ name: title.trim(), ...mode })
      }
    } catch {
      // A folha fica aberta e mostra o motivo, em vez de fechar como se
      // tivesse salvo ou de não acontecer nada.
      setError('Não foi possível salvar. Verifique a conexão e tente novamente.')
      setSaving(false)
    }
  }

  const remove = async () => {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      if (editingTask) await onDeleteTask()
      else await onDeleteHabit()
    } catch {
      setError('Não foi possível excluir. Verifique a conexão e tente novamente.')
      setSaving(false)
    }
  }

  return (
    <div className="overlay" onClick={requestClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="grabber" />
        <div className="sheet-head">
          <div>
            <p className="kicker">{editingTask || editingHabit ? 'Editar' : isTask ? 'Nova tarefa' : 'Novo hábito'}</p>
            <h2>{editingTask ? 'Editar tarefa' : editingHabit ? 'Editar hábito' : isTask ? 'Adicionar ao dia' : 'Criar um hábito'}</h2>
          </div>
          <button type="button" className="close" onClick={requestClose} aria-label="Fechar"><X size={18} /></button>
        </div>

        {/* O corpo rola; as ações ficam fixas no rodapé da folha, sempre
            visíveis, em vez de sumirem para baixo da tela. */}
        <div className="sheet-body">
        {confirmDiscard && (
          <div className="confirm-box" role="alert">
            Descartar o que você escreveu?
            <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
              <button className="btn-primary" style={{ marginTop: 0 }} onClick={doClose}>Descartar</button>
              <button className="btn-secondary" style={{ marginTop: 0 }} onClick={() => setConfirmDiscard(false)}>Continuar editando</button>
            </div>
          </div>
        )}

        {!editingTask && !editingHabit && (
          <div className="segmented" aria-label="Tipo de item">
            <button type="button" className={isTask ? 'active' : ''} onClick={() => setKind('tarefa')}>Tarefa</button>
            <button type="button" className={!isTask ? 'active' : ''} onClick={() => setKind('habito')}>Hábito</button>
          </div>
        )}

        <div className="field">
          <label htmlFor="sheet-title">{isTask ? 'O que você precisa fazer? *' : 'Qual hábito você quer criar? *'}</label>
          <input className="input" id="sheet-title" type="text" autoFocus={!editingTask && !editingHabit} maxLength={isTask ? 120 : 80}
            placeholder={isTask ? 'Ex.: Revisar a proposta' : 'Ex.: Meditar por 10 minutos'}
            value={title} onChange={(e) => setTitle(e.target.value)} enterKeyHint="done" />
          <div className="count">{title.length}/{isTask ? 120 : 80}</div>
        </div>

        {isTask ? (
          <>
            <div className="field">
              <label>Prioridade</label>
              <div className="chip-grid">
                {PRIORITIES.map((p) => (
                  <button key={p.id} type="button" className={`chip ${priority === p.id ? 'active' : ''}`} onClick={() => setPriority(p.id)}>{p.label}</button>
                ))}
              </div>
            </div>
            <div className="field">
              <label>Categoria</label>
              <div className="chip-grid">
                {CATEGORIES.map((c) => (
                  <button key={c} type="button" className={`chip ${category === c ? 'active' : ''}`} onClick={() => setCategory(c)}>{c}</button>
                ))}
              </div>
            </div>
            <div className="field">
              <label>Data</label>
              <div className="chips">
                <button type="button" className={`chip ${due === today ? 'active' : ''}`} onClick={() => setDue(today)}>Hoje</button>
                <button type="button" className={`chip ${due === addDaysStr(today, 1) ? 'active' : ''}`} onClick={() => setDue(addDaysStr(today, 1))}>Amanhã</button>
                <button type="button" className={`chip ${due === '' ? 'active' : ''}`} onClick={() => setDue('')}>Sem data</button>
              </div>
              <input className="input date-input" type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Escolher data" />
            </div>
            <div className="field">
              <label htmlFor="sheet-notes">Observações (opcional)</label>
              <textarea className="input" id="sheet-notes" value={notes} maxLength={500}
                placeholder="Algum detalhe para lembrar depois" onChange={(e) => setNotes(e.target.value)} />
              <div className="count">{notes.length}/500</div>
            </div>
          </>
        ) : (
          <div className="field">
            <label>Com que frequência repetir?</label>
            <div className="chip-grid">
              <button type="button" className={`chip ${freqMode === 'todos' ? 'active' : ''}`} onClick={() => setFreqMode('todos')}>Todos os dias</button>
              <button type="button" className={`chip ${freqMode === 'dias' ? 'active' : ''}`} onClick={() => setFreqMode('dias')}>Dias da semana</button>
              <button type="button" className={`chip ${freqMode === 'cada' ? 'active' : ''}`} onClick={() => setFreqMode('cada')}>A cada X dias</button>
            </div>
            {freqMode === 'dias' && (
              <>
                <div className="week-picker" style={{ marginTop: 12 }}>
                  {WEEKDAY_NUMS_MON_FIRST.map((n, i) => (
                    <button key={n} type="button" className={weekdays.includes(n) ? 'on' : ''} onClick={() => toggleDay(n)} aria-label={WEEKDAY_NAMES_MON_FIRST[i]}>
                      {WEEKDAY_LABELS_MON_FIRST[i]}
                    </button>
                  ))}
                </div>
                <div className="chips" style={{ marginTop: 12 }}>
                  <button type="button" className="chip" onClick={() => setWeekdays([0, 1, 2, 3, 4, 5, 6])}>Todos os dias</button>
                  <button type="button" className="chip" onClick={() => setWeekdays([1, 2, 3, 4, 5])}>Dias úteis</button>
                </div>
              </>
            )}
            {freqMode === 'cada' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 12 }}>
                <span style={{ fontSize: 14 }}>A cada</span>
                <input className="input" type="number" min="2" max="30" value={interval}
                  onChange={(e) => setInterval(Math.max(2, Math.min(30, parseInt(e.target.value, 10) || 2)))}
                  style={{ width: 76, textAlign: 'center' }} aria-label="A cada quantos dias" />
                <span style={{ fontSize: 14 }}>dias</span>
              </div>
            )}
          </div>
        )}

        {error && <p className="field-error" role="alert" style={{ marginBottom: 12 }}>{error}</p>}

        {(editingTask || editingHabit) && (
          <div style={{ marginTop: 18 }}>
            {!confirmDelete ? (
              <button className="text-btn" onClick={() => setConfirmDelete(true)}>
                Excluir {editingTask ? 'tarefa' : 'hábito'}
              </button>
            ) : (
              <div className="confirm-box">
                Excluir {editingTask ? 'esta tarefa' : 'este hábito'}? Não dá para desfazer.
                <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
                  <button className="btn-primary" style={{ marginTop: 0 }} onClick={remove} disabled={saving}>{saving ? 'Excluindo…' : 'Excluir mesmo'}</button>
                  <button className="btn-secondary" style={{ marginTop: 0 }} onClick={() => setConfirmDelete(false)} disabled={saving}>Manter</button>
                </div>
              </div>
            )}
          </div>
        )}
        </div>

        <div className="sheet-actions">
          <button type="button" className="btn-secondary" onClick={requestClose} disabled={saving}>Cancelar</button>
          <button type="button" className="btn-primary" onClick={save} disabled={!canSave || saving}>
            {saving ? 'Salvando…' : <><Check size={18} /> {editingTask || editingHabit ? 'Salvar' : isTask ? 'Salvar tarefa' : 'Salvar hábito'}</>}
          </button>
        </div>
      </div>
    </div>
  )
}

/* ---------- Avatar: foto ou inicial ---------- */
function AvatarView({ url, name, size, onClick, large }) {
  if (url) {
    return <img className={`avatar-img${large ? ' lg' : ''}`} src={url} alt={name || 'Foto de perfil'} onClick={onClick}
      style={size ? { width: size, height: size } : undefined} />
  }
  return (
    <div className={`avatar${large ? ' lg' : ''}`} aria-hidden="true" onClick={onClick}
      style={size ? { width: size, height: size } : undefined}>
      {(name || 'I').charAt(0).toUpperCase()}
    </div>
  )
}

/* ---------- Editor dos dados do perfil: nome e telefone editáveis,
   e-mail só para consulta (é o da conta e não muda por aqui). ---------- */
function ProfileEditor({ user, onSave }) {
  const [name, setName] = useState(user.name || '')
  const [phone, setPhone] = useState(user.phone || '')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setName(user.name || '')
    setPhone(user.phone || '')
  }, [user.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const changed = name.trim() !== (user.name || '') || (phone || '').trim() !== (user.phone || '')
  const canSave = changed && name.trim().length > 0 && !busy
  const submit = async (e) => {
    e.preventDefault()
    if (!canSave) return
    setBusy(true)
    try { await onSave({ name: name.trim(), phone: (phone || '').trim() }) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} noValidate>
      <div className="section-head"><h2>Seus dados</h2></div>
      <div className="field">
        <label htmlFor="profile-name">Nome</label>
        <input className="input" id="profile-name" type="text" placeholder="Seu nome" autoComplete="name"
          value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="profile-phone">Telefone</label>
        <input className="input" id="profile-phone" type="tel" inputMode="tel" autoComplete="tel"
          placeholder="(00) 00000-0000" maxLength={15}
          value={phone} onChange={(e) => setPhone(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="profile-email">E-mail</label>
        <input className="input readonly" id="profile-email" type="email" value={user.email || ''}
          readOnly aria-readonly="true" />
      </div>
      <button type="submit" className="btn-primary" disabled={!canSave}>
        {busy ? 'Salvando…' : 'Salvar dados'}
      </button>
    </form>
  )
}

/* ---------- Tela de visualização da tarefa ---------- */
function TaskDetail({ task, today, onClose, onToggle, onEdit, onDelete, onSubtasks }) {
  const [doneDate, setDoneDate] = useState(task.done_at ? task.done_at.slice(0, 10) : today)
  const [newSub, setNewSub] = useState('')
  const [busy, setBusy] = useState(false)
  const subs = parseSubtasks(task.subtasks)
  const doneCount = subs.filter((s) => s.done).length
  const toggle = async () => {
    setBusy(true)
    try { await onToggle(task, task.done ? undefined : doneDate) } finally { setBusy(false) }
  }
  const changeSubs = async (next) => { await onSubtasks(task, next) }
  const addSub = async () => {
    if (!newSub.trim()) return
    const next = [...subs, { id: newId(), title: newSub.trim(), done: false }]
    setNewSub('')
    await changeSubs(next)
  }
  return (
    <div className="detail">
      <div className="detail-head">
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Voltar"><ChevronLeft size={22} /></button>
        <button type="button" className="icon-btn" onClick={onEdit} aria-label="Editar tarefa"><Pencil size={20} /></button>
      </div>
      <h1 className="detail-title">{task.title}</h1>
      <div className="task-meta" style={{ marginBottom: 16 }}>
        <span className={`tag prio-${task.priority || 'media'}`}>{priorityLabel(task.priority)}</span>
        {task.category && <span className="tag">{task.category}</span>}
        <span>{dueLabel(task.due_date, today)}</span>
        {task.done && task.done_at && <span>Concluída em {shortDateStr(task.done_at.slice(0, 10))}</span>}
      </div>
      {task.notes && <p className="detail-notes">{task.notes}</p>}
      <div className="field">
        <label htmlFor="done-date">Data da conclusão</label>
        <input className="input date-input" id="done-date" type="date" value={doneDate}
          onChange={(e) => setDoneDate(e.target.value)} disabled={task.done} />
      </div>
      <button type="button" className="btn-primary" onClick={toggle} disabled={busy}>
        <Check size={18} /> {task.done ? 'Reabrir tarefa' : 'Concluir tarefa'}
      </button>
      <div className="section-head"><h2>Subtarefas</h2>{subs.length > 0 && <span>{doneCount} de {subs.length}</span>}</div>
      {subs.length === 0 && <p className="empty">Nenhuma subtarefa ainda.</p>}
      {subs.map((s) => (
        <div className="subtask" key={s.id}>
          <button className="check" onClick={() => changeSubs(subs.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)))} aria-pressed={s.done} aria-label={s.done ? 'Desmarcar subtarefa' : 'Concluir subtarefa'}>
            <Check />
          </button>
          <span className={`subtask-title ${s.done ? 'done' : ''}`}>{s.title}</span>
          <button className="del" onClick={() => changeSubs(subs.filter((x) => x.id !== s.id))} aria-label="Excluir subtarefa"><Trash2 size={16} /></button>
        </div>
      ))}
      <div className="subtask-add">
        <input className="input" type="text" placeholder="Nova subtarefa" value={newSub}
          onChange={(e) => setNewSub(e.target.value)} maxLength={120}
          onKeyDown={(e) => { if (e.key === 'Enter') addSub() }} />
        <button type="button" className="btn-primary" onClick={addSub} disabled={!newSub.trim()}><Plus size={18} /></button>
      </div>
      <button type="button" className="text-btn" style={{ marginTop: 24 }} onClick={onDelete}>Excluir tarefa</button>
    </div>
  )
}

/* ---------- Tela de visualização do hábito ---------- */
function HabitDetail({ habit, checks, today, onClose, onToggle, onEdit, onDelete }) {
  const streak = currentStreak(habit, checks, today)
  const done = isChecked(checks, habit.id, today)
  const last14 = Array.from({ length: 14 }, (_, i) => addDaysStr(today, -13 + i)).reverse()
  return (
    <div className="detail">
      <div className="detail-head">
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Voltar"><ChevronLeft size={22} /></button>
        <button type="button" className="icon-btn" onClick={onEdit} aria-label="Editar hábito"><Pencil size={20} /></button>
      </div>
      <h1 className="detail-title">{habit.name}</h1>
      <div className="task-meta" style={{ marginBottom: 16 }}>
        <span>{habitFrequencyLabel(habit)}</span>
        {streak > 0 && <span> · {streak} {streak === 1 ? 'dia' : 'dias'} seguidos</span>}
      </div>
      <button type="button" className="btn-primary" onClick={() => onToggle(habit.id, today)}>
        <Check size={18} /> {done ? 'Desmarcar hoje' : 'Marcar feito hoje'}
      </button>
      <div className="section-head"><h2>Últimos 14 dias</h2></div>
      {last14.map((d) => (
        <div className="row" key={d} style={{ minHeight: 48 }}>
          <span className="grow">{d === today ? 'Hoje' : shortDateStr(d)}</span>
          <button className="check" onClick={() => onToggle(habit.id, d)} aria-pressed={isChecked(checks, habit.id, d)}
            aria-label={isChecked(checks, habit.id, d) ? `Desmarcar ${d}` : `Marcar ${d}`}>
            <Check />
          </button>
        </div>
      ))}
      <p className="section-sub" style={{ marginTop: 12 }}>
        {checksInLastDays(checks, habit.id, 30, today)} check-ins nos últimos 30 dias
      </p>
      <button type="button" className="text-btn" style={{ marginTop: 24 }} onClick={onDelete}>Excluir hábito</button>
    </div>
  )
}

export default function App() {
  const today = todayStr()
  const [auth, setAuth] = useState(loadAuth)
  const [tab, setTab] = useState('hoje')
  const [tasks, setTasks] = useState([])
  const [habits, setHabits] = useState([])
  const [checks, setChecks] = useState([])
  const [dbConfigured, setDbConfigured] = useState(false)
  const [loading, setLoading] = useState(true)
  const [offline, setOffline] = useState(false)
  const [notice, setNotice] = useState('')
  const noticeTimer = useRef(null)
  const [taskFilter, setTaskFilter] = useState('todas')
  const [sheet, setSheet] = useState(null) // null | {kind, task?} | {kind, habit?}
  const [detail, setDetail] = useState(null) // null | {kind:'tarefa'|'habito', id}
  const [avatarUrl, setAvatarUrl] = useState('')
  // Tela de abertura: 'show' nos primeiros ~700ms, 'leaving' no fade de
  // saída e null depois. O temporizador é o que garante que ela some.
  const [splash, setSplash] = useState('show')
  useEffect(() => {
    const t1 = setTimeout(() => setSplash('leaving'), 700)
    const t2 = setTimeout(() => setSplash(null), 1000)
    return () => { clearTimeout(t1); clearTimeout(t2) }
  }, [])

  // Aviso temporário no pé da tela (toast), para erros de rede e afins.
  const showNotice = (text) => {
    setNotice(text)
    if (noticeTimer.current) clearTimeout(noticeTimer.current)
    noticeTimer.current = setTimeout(() => setNotice(''), 3500)
  }
  useEffect(() => () => { if (noticeTimer.current) clearTimeout(noticeTimer.current) }, [])

  const reload = async () => {
    const data = await api.loadAll()
    setTasks(data.tasks)
    setHabits(data.habits)
    setChecks(data.checks)
    setDbConfigured(data.configured)
    setOffline(Boolean(data.offline))
    setLoading(false)
  }
  // Trocar de aba volta ao topo, como num app nativo — antes a rolagem da
  // aba anterior continuava valendo na nova aba.
  useEffect(() => { window.scrollTo(0, 0) }, [tab])
  // Sessão real (Supabase) quando configurado; senão, entrada local de antes.
  // A assinatura dos eventos vem ANTES de ler a sessão: o evento de
  // recuperação (PASSWORD_RECOVERY) pode disparar no instante em que o
  // cliente lê a URL, e perdê-lo era parte do bug.
  useEffect(() => {
    let unsub = () => {}
    const handleAuth = async (event, u, sess) => {
      // Sessão de recuperação NÃO é login: o usuário ainda precisa trocar a
      // senha. Mantém a tela de login (que abre no formulário de nova senha)
      // e não entra no app, não carrega dados nem troca de aba. INITIAL_SESSION
      // é o evento da sessão já gravada ao abrir a página — sem tratá-lo, uma
      // recuperação que chegou antes da assinatura entrava direto no app.
      if (event === 'PASSWORD_RECOVERY') {
        api.setAuthContext({})
        setAuth(null)
        return
      }
      if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && u) {
        if (isPasswordRecoveryPending()) {
          api.setAuthContext({})
          setAuth(null)
          return
        }
        api.setAuthContext({ userId: u.id, token: sess?.access_token })
        setAuth(profileFor(u))
        setAvatarUrl(avatarUrlFor(u))
        setTab('hoje')
        await reload()
      } else if (event === 'SIGNED_OUT') {
        api.setAuthContext({})
        setAuth(null)
        setAvatarUrl('')
      }
    }
    ;(async () => {
      unsub = onAuthChange(handleAuth)
      // Uma sessão de recuperação pendente nunca entra no app — nem com uma
      // entrada local antiga salva no aparelho (loadAuth). Sem este setAuth
      // explícito, o App renderizava o Início direto e o AuthView (com o
      // formulário de nova senha) nem chegava a montar.
      if (isPasswordRecoveryPending()) {
        api.setAuthContext({})
        setAuth(null)
      }
      const { user, session } = await getSessionUser()
      // Na carga inicial, uma sessão de recuperação também não entra no app:
      // o AuthView abre no formulário de nova senha (o sinal persistente
      // cobre o caso de o evento já ter disparado antes da assinatura).
      if (user && !isPasswordRecoveryPending()) {
        const token = session?.access_token || (await getAccessToken())
        api.setAuthContext({ userId: user.id, token })
        setAuth(profileFor(user))
        setAvatarUrl(avatarUrlFor(user))
      } else if (!supabaseConfigured) {
        const local = loadAuth()
        if (local) setAuth(local)
      }
      await reload()
    })()
    return () => unsub()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const enter = async (info, token) => {
    const value = { id: info.id || null, name: info.name || 'Ivan', email: info.email || '', phone: info.phone || '' }
    if (!supabaseConfigured) {
      try { localStorage.setItem(AUTH_KEY, JSON.stringify(value)) } catch { /* sem armazenamento */ }
    }
    api.setAuthContext({ userId: value.id, token: token || null })
    setAuth(profileFor(value))
    setAvatarUrl(avatarUrlFor(info))
    setTab('hoje')
    await reload()
  }
  const logout = async () => {
    if (supabaseConfigured) await supabaseSignOut()
    api.setAuthContext({})
    try { localStorage.removeItem(AUTH_KEY) } catch { /* sem armazenamento */ }
    setAuth(null)
    setAvatarUrl('')
  }

  // Foto de perfil: redimensiona para 256px no aparelho antes de guardar,
  // para a foto não pesar nem estourar o perfil do Supabase.
  const handleAvatarFile = async (file) => {
    if (!file) return
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const img = new Image()
        img.onload = () => {
          const size = 256
          const canvas = document.createElement('canvas')
          canvas.width = size; canvas.height = size
          const ctx = canvas.getContext('2d')
          const s = Math.min(img.width, img.height)
          ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size)
          resolve(canvas.toDataURL('image/jpeg', 0.85))
        }
        img.onerror = reject
        img.src = URL.createObjectURL(file)
      })
      await updateAvatar(dataUrl)
      setAvatarUrl(dataUrl)
      showNotice('Foto de perfil atualizada.')
    } catch {
      showNotice('Não foi possível usar essa foto. Tente outra imagem.')
    }
  }
  const handleRemoveAvatar = async () => {
    await removeAvatar()
    setAvatarUrl('')
  }

  // Salva nome e telefone do perfil: no Supabase quando configurado, com
  // cópia local no aparelho como fallback (a mesma lógica da foto).
  const handleSaveProfile = async ({ name, phone }) => {
    const r = await updateProfile({ name, phone })
    if (r?.error) { showNotice(r.error); return }
    const next = { ...auth, name, phone }
    setAuth(next)
    if (!supabaseConfigured) {
      try { localStorage.setItem(AUTH_KEY, JSON.stringify(next)) } catch { /* sem armazenamento */ }
    }
    showNotice(r?.localOnly ? 'Perfil salvo neste aparelho.' : 'Perfil atualizado.')
  }

  const openTasks = useMemo(() => tasks.filter((t) => !t.done), [tasks])
  const doneTasks = useMemo(() => tasks.filter((t) => t.done), [tasks])
  const habitsToday = useMemo(
    () => habits.filter((h) => isHabitScheduled(h, today)),
    [habits, today]
  )
  const habitsDoneToday = useMemo(
    () => habitsToday.filter((h) => isChecked(checks, h.id, today)).length,
    [habitsToday, checks, today]
  )
  // Início é só visão geral: o "hoje" são as tarefas com data de hoje, as
  // atrasadas ainda abertas e as concluídas hoje; os hábitos são os da
  // agenda de hoje. Concluir, criar e editar vivem nas abas Tarefas e Hábitos.
  const todayTasks = useMemo(() => sortTasks(tasks.filter((t) =>
    t.due_date === today || isOverdue(t, today) || doneLocalDate(t.done_at) === today
  )), [tasks, today])
  const doneTasksToday = useMemo(() => todayTasks.filter((t) => t.done).length, [todayTasks])
  const remainingTasksToday = todayTasks.length - doneTasksToday
  const remainingHabitsToday = habitsToday.length - habitsDoneToday
  const totalToday = todayTasks.length + habitsToday.length
  const doneToday = doneTasksToday + habitsDoneToday
  const remainingToday = totalToday - doneToday
  const pct = totalToday ? Math.round((doneToday / totalToday) * 100) : 0

  const bestOverallStreak = useMemo(
    () => habits.reduce((m, h) => Math.max(m, bestStreak(h, checks)), 0),
    [habits, checks]
  )
  const last7 = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDaysStr(today, i - 6)
      const scheduled = habits.filter((h) => isHabitScheduled(h, date))
      const done = scheduled.filter((h) => isChecked(checks, h.id, date)).length
      return { date, done, total: scheduled.length }
    })
  }, [habits, checks, today])
  // Sem nenhum hábito agendado nos últimos 7 dias, o gráfico seria só
  // barras vazias — mostra um estado vazio no lugar.
  const hasChartData = useMemo(() => last7.some((d) => d.total > 0), [last7])

  const handleToggleTask = async (task, doneDate) => {
    try {
      const updated = await api.toggleTask(task, doneDate)
      setTasks((ts) => ts.map((t) => (t.id === task.id ? updated : t)))
    } catch {
      showNotice('Não foi possível atualizar a tarefa. Tente novamente.')
    }
  }
  const handleSubtasks = async (task, subs) => {
    try {
      await api.updateTask(task.id, { subtasks: subs })
      setTasks((ts) => ts.map((t) => (t.id === task.id ? { ...t, subtasks: subs } : t)))
    } catch {
      showNotice('Não foi possível salvar as subtarefas. Tente novamente.')
    }
  }
  const handleToggleCheck = async (habitId, date) => {
    try {
      const checked = await api.toggleCheck(habitId, date)
      setChecks((cs) => checked
        ? [...cs, { id: `local-${Date.now()}`, habit_id: habitId, date, created_at: new Date().toISOString() }]
        : cs.filter((c) => !(c.habit_id === habitId && c.date === date)))
    } catch {
      showNotice('Não foi possível marcar o hábito. Tente novamente.')
    }
  }
  const deleteTaskById = async (id) => {
    await api.deleteTask(id)
    setTasks((ts) => ts.filter((t) => t.id !== id))
  }
  // Excluir pela lista mostra o aviso se falhar; excluir pela folha mostra
  // o erro dentro da folha (o erro sobe até o ItemSheet).
  const handleDeleteTaskFromList = async (task) => {
    try {
      await deleteTaskById(task.id)
    } catch {
      showNotice('Não foi possível excluir a tarefa. Tente novamente.')
    }
  }
  const saveTask = async (values) => {
    const task = sheet?.task
    if (task) {
      await api.updateTask(task.id, values)
      setTasks((ts) => ts.map((t) => (t.id === task.id ? { ...t, ...values } : t)))
    } else {
      const created = await api.createTask(values)
      setTasks((ts) => [...ts, created])
    }
    setSheet(null)
  }
  const saveHabit = async (values) => {
    const habit = sheet?.habit
    if (habit) {
      const patch = { name: values.name, weekdays: JSON.stringify(values.weekdays), repeat_type: values.repeat_type, repeat_interval: values.repeat_interval, repeat_start: values.repeat_start }
      await api.updateHabit(habit.id, patch)
      setHabits((hs) => hs.map((h) => (h.id === habit.id ? { ...h, ...patch } : h)))
    } else {
      const created = await api.createHabit(values)
      setHabits((hs) => [...hs, created])
    }
    setSheet(null)
  }
  const deleteHabitById = async (id) => {
    await api.deleteHabit(id)
    setHabits((hs) => hs.filter((h) => h.id !== id))
    setChecks((cs) => cs.filter((c) => c.habit_id !== id))
    setSheet(null)
    setDetail(null)
  }
  const deleteHabit = async () => {
    const habit = sheet?.habit
    if (!habit) return
    await api.deleteHabit(habit.id)
    setHabits((hs) => hs.filter((h) => h.id !== habit.id))
    setChecks((cs) => cs.filter((c) => c.habit_id !== habit.id))
    setSheet(null)
  }

  const filteredTasks = useMemo(() => {
    if (taskFilter === 'abertas') return sortTasks(openTasks)
    if (taskFilter === 'feitas') return [...doneTasks].sort((a, b) => (b.done_at || '').localeCompare(a.done_at || ''))
    return sortTasks(tasks)
  }, [taskFilter, tasks, openTasks, doneTasks])

  // Com recuperação pendente, mostra sempre a tela de login (que abre no
  // formulário de nova senha), mesmo que exista uma entrada local antiga.
  if (!auth || isPasswordRecoveryPending()) {
    return (
      <div className="app">
        <Splash phase={splash} />
        <AuthView onEnter={enter} />
      </div>
    )
  }

  const firstName = (auth.name || 'Ivan').split(' ')[0]
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite'
  const dateLabel = longDateStr()
  const dateLabelCap = dateLabel.charAt(0).toUpperCase() + dateLabel.slice(1)

  return (
    <div className="app">
      <Splash phase={splash} />
      {/* A chave remonta o conteúdo ao trocar de aba ou abrir o detalhe, o
          que dispara a transição de entrada — sem ela a troca seria seca. */}
      <main className="content view" key={detail ? `detalhe-${detail.kind}-${detail.id}` : tab}>
        {loading ? (
          <div className="loading-skeleton" aria-label="Carregando"><i /><i /><i /><i /></div>
        ) : (
          <>
            {!loading && offline && (
              <p className="offline-note">Sem conexão — mostrando os dados salvos neste aparelho. Eles sincronizam quando a internet voltar.</p>
            )}
            {detail ? (
              detail.kind === 'tarefa' ? (
                (() => {
                  const task = tasks.find((t) => t.id === detail.id)
                  if (!task) return <p className="empty">Tarefa não encontrada.</p>
                  return (
                    <TaskDetail task={task} today={today} onClose={() => setDetail(null)}
                      onToggle={handleToggleTask} onEdit={() => setSheet({ kind: 'tarefa', task })}
                      onDelete={async () => { await deleteTaskById(task.id); setDetail(null) }}
                      onSubtasks={handleSubtasks} />
                  )
                })()
              ) : (
                (() => {
                  const habit = habits.find((h) => h.id === detail.id)
                  if (!habit) return <p className="empty">Hábito não encontrado.</p>
                  return (
                    <HabitDetail habit={habit} checks={checks} today={today} onClose={() => setDetail(null)}
                      onToggle={handleToggleCheck} onEdit={() => setSheet({ kind: 'habito', habit })}
                      onDelete={() => deleteHabitById(habit.id)} />
                  )
                })()
              )
            ) : tab === 'hoje' ? (
          <>
            <div className="topbar">
              <button type="button" className="topbar-avatar" onClick={() => { setDetail(null); setTab('perfil') }} aria-label="Abrir perfil">
                <AvatarView url={avatarUrl} name={auth.name} size={34} />
              </button>
              <span className="date">{dateLabelCap}</span>
              <button type="button" className="icon-btn" onClick={() => setTab('notificacoes')} aria-label="Notificações">
                <Bell size={20} />
                {(tasks.filter((t) => isOverdue(t, today)).length + habitsToday.filter((h) => !isChecked(checks, h.id, today)).length) > 0 && (
                  <i className="bell-dot" aria-hidden="true" />
                )}
              </button>
            </div>
            <h1 className="hello">{greeting}, {firstName}</h1>
            <p className="hello-sub">
              {remainingToday === 0 ? 'Tudo concluído por hoje. Aproveite o resto do dia.'
                : remainingToday === 1 ? 'Falta 1 coisa para hoje.'
                : `Faltam ${remainingToday} coisas para hoje.`}
            </p>

            <div className="progress" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>
            <p className="overview-note">
              {totalToday === 0 ? 'Nada agendado para hoje.' : `${doneToday} de ${totalToday} concluídos hoje`}
            </p>

            <div className="section-head"><h2>Resumo de hoje</h2></div>
            <div className="row">
              <span className="grow">Tarefas</span>
              <span className="value">
                {todayTasks.length === 0 ? 'Nenhuma para hoje' : remainingTasksToday === 0 ? `${doneTasksToday} de ${todayTasks.length} · todas feitas` : `${doneTasksToday} de ${todayTasks.length} · faltam ${remainingTasksToday}`}
              </span>
            </div>
            <div className="row">
              <span className="grow">Hábitos</span>
              <span className="value">
                {habitsToday.length === 0 ? 'Nenhum para hoje' : remainingHabitsToday === 0 ? `${habitsDoneToday} de ${habitsToday.length} · todos feitos` : `${habitsDoneToday} de ${habitsToday.length} · faltam ${remainingHabitsToday}`}
              </span>
            </div>

            <div className="section-head"><h2>Tarefas de hoje</h2><span>{doneTasksToday} de {todayTasks.length} feitas</span></div>
            {todayTasks.length === 0 ? (
              <EmptyState icon={<CalendarCheck size={24} />} title="Nada por aqui hoje"
                text="Nenhuma tarefa para hoje. Que tal criar a primeira?"
                actionLabel="Criar tarefa" onAction={() => setSheet({ kind: 'tarefa' })} />
            ) : todayTasks.map((t) => (
              <TodayTaskRow key={t.id} task={t} today={today} onOpen={(task) => setDetail({ kind: 'tarefa', id: task.id })} />
            ))}
          </>
        ) : tab === 'notificacoes' ? (
          <>
            <div className="detail-head" style={{ marginTop: 18 }}>
              <button type="button" className="icon-btn" onClick={() => { setDetail(null); setTab('hoje') }} aria-label="Voltar"><ChevronLeft size={22} /></button>
              <h1 className="page-title" style={{ margin: 0, flex: 1, textAlign: 'center' }}>Notificações</h1>
              <span className="spacer" aria-hidden="true" />
            </div>
            {(() => {
              const overdue = tasks.filter((t) => isOverdue(t, today))
              const pending = habitsToday.filter((h) => !isChecked(checks, h.id, today))
              if (overdue.length === 0 && pending.length === 0) {
                return (
                  <EmptyState icon={<Bell size={24} />} title="Nenhuma notificação"
                    text="Tarefas atrasadas e hábitos de hoje aparecem aqui." />
                )
              }
              return (
                <>
                  {overdue.map((t) => (
                    <button key={t.id} className="row" type="button" onClick={() => setDetail({ kind: 'tarefa', id: t.id })}>
                      <span className="grow"><span className="notif-title">{t.title}</span><span className="notif-sub">Tarefa atrasada · {dueLabel(t.due_date, today)}</span></span>
                    </button>
                  ))}
                  {pending.map((h) => (
                    <button key={h.id} className="row" type="button" onClick={() => setDetail({ kind: 'habito', id: h.id })}>
                      <span className="grow"><span className="notif-title">{h.name}</span><span className="notif-sub">Hábito de hoje ainda não feito</span></span>
                    </button>
                  ))}
                </>
              )
            })()}
          </>
        ) : tab === 'tarefas' ? (
          <>
            <h1 className="page-title">Tarefas</h1>
            <p className="page-sub">Tudo o que está no seu ritmo.</p>
            <div className="segmented" role="tablist" aria-label="Filtrar tarefas">
              <button type="button" className={taskFilter === 'todas' ? 'active' : ''} onClick={() => setTaskFilter('todas')}>Todas</button>
              <button type="button" className={taskFilter === 'abertas' ? 'active' : ''} onClick={() => setTaskFilter('abertas')}>Abertas</button>
              <button type="button" className={taskFilter === 'feitas' ? 'active' : ''} onClick={() => setTaskFilter('feitas')}>Concluídas</button>
            </div>
            {filteredTasks.length === 0 ? (
              taskFilter === 'feitas' ? (
                <EmptyState icon={<Check size={24} />} title="Nada concluído ainda"
                  text="As tarefas concluídas aparecem aqui." />
              ) : taskFilter === 'abertas' ? (
                <EmptyState icon={<ListChecks size={24} />} title="Nenhuma tarefa aberta"
                  text="Bom trabalho — tudo concluído." />
              ) : (
                <EmptyState icon={<ListChecks size={24} />} title="Nenhuma tarefa ainda"
                  text="Crie a primeira tarefa para começar."
                  actionLabel="Criar tarefa" onAction={() => setSheet({ kind: 'tarefa' })} />
              )
            ) : filteredTasks.map((t) => (
              <TaskRow key={t.id} task={t} today={today} onToggle={handleToggleTask}
                onEdit={(task) => setDetail({ kind: 'tarefa', id: task.id })} onDelete={handleDeleteTaskFromList} showDelete />
            ))}
          </>
        ) : tab === 'habitos' ? (
          <>
            <h1 className="page-title">Hábitos</h1>
            <p className="page-sub">Pequenos, todos os dias.</p>
            <div className="section-head"><h2>Esta semana</h2><span>seg — dom</span></div>
            {habits.length === 0 ? (
              <EmptyState icon={<Repeat size={24} />} title="Nenhum hábito ainda"
                text="Crie o primeiro hábito para começar, pequeno e todos os dias."
                actionLabel="Criar hábito" onAction={() => setSheet({ kind: 'habito' })} />
            ) : habits.map((h) => (
              <HabitRow key={h.id} habit={h} checks={checks} today={today} withWeek
                onToggle={handleToggleCheck} onEdit={(habit) => setDetail({ kind: 'habito', id: habit.id })} />
            ))}
          </>
        ) : tab === 'ajustes' ? (
          <>
            <h1 className="page-title">Ajustes</h1>
            {/* Cartão do usuário no topo dos Ajustes: tocar abre o Perfil. */}
            <button type="button" className="user-card" onClick={() => { setDetail(null); setTab('perfil') }} aria-label="Abrir perfil">
              <AvatarView url={avatarUrl} name={auth.name} size={44} />
              <span className="user-info">
                <b>{auth.name || 'Ivan'}</b>
                <span>{auth.email || 'Explorar sem conta'}</span>
              </span>
              <ChevronRight className="chev" size={20} />
            </button>
            <div className="row">
              <Bell size={22} /><span className="grow">Notificações</span><span className="value">No aplicativo</span>
            </div>
            <div className="row">
              <Contrast size={22} /><span className="grow">Aparência</span><span className="value">Preto e branco</span>
            </div>
            <div className="row">
              <RefreshCw size={22} /><span className="grow">Sincronização</span>
              <span className="value">{dbConfigured ? 'Google Planilhas' : 'Neste aparelho'}</span>
            </div>
            <button type="button" className="row danger" onClick={logout}>
              <LogOut size={22} /><span className="grow">Sair</span>
            </button>

            <div className="status">
              <b>Banco de dados:</b>{' '}
              {dbConfigured
                ? 'Planilha Google (sincronizado)'
                : 'neste aparelho (conecte a planilha nas variáveis da Vercel para sincronizar)'}
              <br />
              <span className="muted">Ritmo 1.0</span>
            </div>
          </>
        ) : (
          <>
            <div className="detail-head" style={{ marginTop: 18 }}>
              <button type="button" className="icon-btn" onClick={() => { setDetail(null); setTab('ajustes') }} aria-label="Voltar para Ajustes"><ChevronLeft size={22} /></button>
              <h1 className="page-title" style={{ margin: 0, flex: 1, textAlign: 'center' }}>Perfil</h1>
              <span className="spacer" aria-hidden="true" />
            </div>
            <div className="profile-head">
              <label className="avatar-edit" title="Alterar foto de perfil">
                <AvatarView url={avatarUrl} name={auth.name} large />
                <span className="avatar-badge" aria-hidden="true"><Camera size={13} /></span>
                <input type="file" accept="image/*" hidden onChange={(e) => { handleAvatarFile(e.target.files?.[0]); e.target.value = '' }} />
              </label>
              <div><b>{auth.name || 'Ivan'}</b><span>{auth.email || 'Explorar sem conta'}</span><span className="avatar-hint">Toque na foto para alterar</span></div>
            </div>
            <div className="row photo-row" style={{ minHeight: 48 }}>
              <Camera size={22} /><span className="grow">Foto de perfil</span>
              <span className="actions">
                <label className="link" style={{ fontWeight: 700, color: 'var(--ink)', cursor: 'pointer' }}>
                  Trocar foto
                  <input type="file" accept="image/*" hidden onChange={(e) => { handleAvatarFile(e.target.files?.[0]); e.target.value = '' }} />
                </label>
                {avatarUrl && <button type="button" className="link" onClick={handleRemoveAvatar}>Remover</button>}
              </span>
            </div>
            <ProfileEditor user={auth} onSave={handleSaveProfile} />

            <section className="section">
              <div className="section-head"><h2>Progresso</h2></div>
              <div className="metrics">
                <div className="metric"><b>{doneTasks.length}</b><span>Concluídas</span></div>
                <div className="metric"><b>{openTasks.length}</b><span>Pendentes</span></div>
                <div className="metric"><b>{bestOverallStreak}</b><span>Sequência</span></div>
              </div>
              <p className="section-sub" style={{ marginTop: 14 }}>Hábitos concluídos por dia — últimos 7 dias</p>
              {!hasChartData ? (
                <p className="empty">Sem dados ainda — marque um hábito para ver o gráfico aqui.</p>
              ) : (
                <div className="bars">
                  {last7.map((d) => (
                    <div key={d.date} className="bar-col">
                      <span className="bar-value">{d.done}/{d.total}</span>
                      {/* A altura mostra a proporção feita, não o total, e
                          dias sem nada feito têm uma barra mínima visível
                          (12px), em vez de um risquinho quase invisível. */}
                      <div className={`bar ${d.done > 0 ? 'has' : ''}`} style={{ height: `${d.total === 0 ? 4 : d.done === 0 ? 12 : Math.max(16, (d.done / d.total) * 64)}px` }} />
                      <span className="bar-label">{d.date === today ? 'Hoje' : `${d.date.slice(8, 10)}/${d.date.slice(5, 7)}`}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="section">
              <div className="section-head"><h2>Seus hábitos</h2></div>
              {habits.length === 0 ? (
                <EmptyState icon={<Repeat size={24} />} title="Nenhum hábito ainda"
                  text="Seus hábitos aparecem aqui com a sequência de cada um." />
              ) : habits.map((h) => {
                const streak = currentStreak(h, checks, today)
                return (
                  <div className="row" key={h.id}>
                    <div className="task-main">
                      <div className="task-title">{h.name}</div>
                      <div className="task-meta">
                        {checksInLastDays(checks, h.id, 30, today)} check-ins nos últimos 30 dias
                        {streak > 0 && ` · ${streak} ${streak === 1 ? 'dia' : 'dias'} seguidos`}
                      </div>
                    </div>
                    <span className="tag">Sequência {streak} {streak === 1 ? 'dia' : 'dias'}</span>
                  </div>
                )
              })}
            </section>
          </>
        )}
      </>
    )}
      </main>

      <nav className="bottombar" aria-label="Navegação principal">
        <div className="nav">
          <button type="button" className={tab === 'hoje' ? 'active' : ''} aria-current={tab === 'hoje' ? 'page' : undefined} onClick={() => { setDetail(null); setTab('hoje') }}>
            <Home size={24} strokeWidth={1.8} />Hoje
          </button>
          <button type="button" className={tab === 'tarefas' ? 'active' : ''} aria-current={tab === 'tarefas' ? 'page' : undefined} onClick={() => { setDetail(null); setTab('tarefas') }}>
            <ListChecks size={24} strokeWidth={1.8} />Tarefas
          </button>
          {/* O botão + aparece em todas as abas, incluindo o Início: antes
              ele sumia no Início e voltava nas outras, o que confundia. */}
          <div className="fab-slot">
            <button type="button" className="fab" aria-label={tab === 'habitos' ? 'Novo hábito' : 'Nova tarefa'}
              onClick={() => { setDetail(null); setSheet({ kind: tab === 'habitos' ? 'habito' : 'tarefa' }) }}>
              <Plus />
            </button>
          </div>
          <button type="button" className={tab === 'habitos' ? 'active' : ''} aria-current={tab === 'habitos' ? 'page' : undefined} onClick={() => { setDetail(null); setTab('habitos') }}>
            <Repeat size={24} strokeWidth={1.8} />Hábitos
          </button>
          <button type="button" className={tab === 'ajustes' || tab === 'perfil' ? 'active' : ''} aria-current={tab === 'ajustes' || tab === 'perfil' ? 'page' : undefined} onClick={() => { setDetail(null); setTab('ajustes') }}>
            <Settings size={24} strokeWidth={1.8} />Ajustes
          </button>
        </div>
      </nav>

      {notice && <div className="toast" role="status">{notice}</div>}

      {sheet && (
        <ItemSheet sheet={sheet} today={today}
          onClose={() => setSheet(null)}
          onSaveTask={saveTask} onSaveHabit={saveHabit}
          onDeleteTask={async () => { await deleteTaskById(sheet.task.id); setSheet(null) }}
          onDeleteHabit={deleteHabit} />
      )}
    </div>
  )
}
