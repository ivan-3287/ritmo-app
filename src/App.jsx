import { useEffect, useMemo, useState } from 'react'
import {
  Check, CircleUserRound, Flame, Home, ListChecks, Pencil,
  Plus, Repeat, Settings, Trash2
} from 'lucide-react'
import {
  addDaysStr, bestStreak, checksInLastDays, currentStreak, dueLabel,
  frequencyLabel, isChecked, isOverdue, longDateStr, parseWeekdays,
  shortDateStr, sortTasks, todayStr, weekdayOf
} from './lib.js'
import * as api from './api.js'

const WEEKDAY_LABELS_MON_FIRST = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'] // Mon..Sun
const WEEKDAY_NUMS_MON_FIRST = [1, 2, 3, 4, 5, 6, 0]
const WEEKDAY_NAMES_MON_FIRST = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']

function TaskRow({ task, today, onToggle, onEdit, onDelete }) {
  const overdue = isOverdue(task, today)
  return (
    <div className="row">
      <button className={`check ${task.done ? 'on' : ''}`} onClick={() => onToggle(task)} aria-label={task.done ? 'Marcar como pendente' : 'Concluir tarefa'}>
        {task.done && <Check />}
      </button>
      <div className="row-main" onClick={() => onEdit(task)}>
        <div className={`row-title ${task.done ? 'done' : ''}`}>{task.title}</div>
        {task.notes && <div className="row-notes">{task.notes}</div>}
        <div className={`row-meta ${overdue ? 'overdue' : ''}`}>{dueLabel(task.due_date, today)}</div>
      </div>
      <button className="icon-btn" onClick={() => onDelete(task)} aria-label="Excluir tarefa"><Trash2 size={17} /></button>
    </div>
  )
}

function TaskForm({ initial, today, onClose, onSave }) {
  const [title, setTitle] = useState(initial?.title || '')
  const [notes, setNotes] = useState(initial?.notes || '')
  const [due, setDue] = useState(initial ? (initial.due_date || '') : today)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const save = () => {
    if (!title.trim()) return
    onSave({ title: title.trim(), notes: notes.trim(), due_date: due || null })
  }
  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grip" />
        <h3>{initial ? 'Editar tarefa' : 'Nova tarefa'}</h3>
        <div className="field">
          <label htmlFor="task-title">Título</label>
          <input id="task-title" type="text" value={title} maxLength={120} autoFocus
            placeholder="O que precisa ser feito?" onChange={(e) => setTitle(e.target.value)} />
          <div className="count">{title.length}/120</div>
        </div>
        <div className="field">
          <label htmlFor="task-notes">Notas (opcional)</label>
          <textarea id="task-notes" value={notes} maxLength={500}
            placeholder="Detalhes, se precisar" onChange={(e) => setNotes(e.target.value)} />
          <div className="count">{notes.length}/500</div>
        </div>
        <div className="field">
          <label>Data</label>
          <div className="chips">
            <button type="button" className={`chip small ${due === today ? 'on' : ''}`} onClick={() => setDue(today)}>Hoje</button>
            <button type="button" className={`chip small ${due === addDaysStr(today, 1) ? 'on' : ''}`} onClick={() => setDue(addDaysStr(today, 1))}>Amanhã</button>
            <button type="button" className={`chip small ${due === '' ? 'on' : ''}`} onClick={() => setDue('')}>Sem data</button>
            <input type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Escolher data" />
          </div>
        </div>
        <div className="sheet-actions">
          <button className="btn ghost" onClick={onClose}>Cancelar</button>
          <button className="btn primary" onClick={save} disabled={!title.trim()}>Salvar</button>
        </div>
        {initial && (
          <div style={{ marginTop: 18 }}>
            {!confirmDelete ? (
              <button className="text-btn danger" onClick={() => setConfirmDelete(true)}>Excluir tarefa</button>
            ) : (
              <div className="confirm-box">
                Excluir esta tarefa? Não dá para desfazer.
                <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
                  <button className="btn danger" onClick={() => onSave(null, true)}>Excluir mesmo</button>
                  <button className="btn ghost" onClick={() => setConfirmDelete(false)}>Manter tarefa</button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function HabitForm({ initial, onClose, onSave, onDelete }) {
  const [name, setName] = useState(initial?.name || '')
  const [weekdays, setWeekdays] = useState(initial ? parseWeekdays(initial.weekdays) : [0, 1, 2, 3, 4, 5, 6])
  const [confirmDelete, setConfirmDelete] = useState(false)
  const toggleDay = (n) => setWeekdays((w) => (w.includes(n) ? w.filter((d) => d !== n) : [...w, n].sort()))
  const save = () => {
    if (!name.trim() || weekdays.length === 0) return
    onSave({ name: name.trim(), weekdays })
  }
  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grip" />
        <h3>{initial ? 'Editar hábito' : 'Novo hábito'}</h3>
        <div className="field">
          <label htmlFor="habit-name">Nome</label>
          <input id="habit-name" type="text" value={name} maxLength={80} autoFocus
            placeholder="Nome do hábito" onChange={(e) => setName(e.target.value)} />
          <div className="count">{name.length}/80</div>
        </div>
        <div className="field">
          <label>Dias da semana</label>
          <div className="week-picker">
            {WEEKDAY_NUMS_MON_FIRST.map((n, i) => (
              <button key={n} type="button" className={weekdays.includes(n) ? 'on' : ''} onClick={() => toggleDay(n)} aria-label={WEEKDAY_NAMES_MON_FIRST[i]}>
                {WEEKDAY_LABELS_MON_FIRST[i]}
              </button>
            ))}
          </div>
          <div className="chips" style={{ marginTop: 12 }}>
            <button type="button" className="chip small" onClick={() => setWeekdays([0, 1, 2, 3, 4, 5, 6])}>Todos os dias</button>
            <button type="button" className="chip small" onClick={() => setWeekdays([1, 2, 3, 4, 5])}>Dias úteis</button>
          </div>
        </div>
        <div className="sheet-actions">
          <button className="btn ghost" onClick={onClose}>Cancelar</button>
          <button className="btn primary" onClick={save} disabled={!name.trim() || weekdays.length === 0}>Salvar</button>
        </div>
        {initial && (
          <div style={{ marginTop: 18 }}>
            {!confirmDelete ? (
              <button className="text-btn danger" onClick={() => setConfirmDelete(true)}>Excluir hábito</button>
            ) : (
              <div className="confirm-box">
                Excluir este hábito? O histórico de check-ins dele também será removido.
                <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
                  <button className="btn danger" onClick={onDelete}>Excluir mesmo</button>
                  <button className="btn ghost" onClick={() => setConfirmDelete(false)}>Manter hábito</button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function HabitCard({ habit, checks, today, onToggle, onEdit }) {
  const weekdays = parseWeekdays(habit.weekdays)
  const streak = currentStreak(habit, checks, today)
  // Last 7 days, Monday first.
  const monday = addDaysStr(today, -((weekdayOf(today) + 6) % 7))
  const days = Array.from({ length: 7 }, (_, i) => addDaysStr(monday, i))
  return (
    <div className="habit">
      <div className="habit-head">
        <div>
          <div className="habit-name">{habit.name}</div>
          <div className="habit-meta">
            {frequencyLabel(weekdays)}
            {streak > 0 && (
              <span className="flame"><Flame /> {streak} {streak === 1 ? 'dia' : 'dias'}</span>
            )}
          </div>
        </div>
        <button className="text-btn" onClick={onEdit}><Pencil size={14} style={{ verticalAlign: -2 }} /> Editar</button>
      </div>
      <div className="week-row">
        {days.map((date, i) => {
          const scheduled = weekdays.includes(weekdayOf(date))
          const future = date > today
          const done = isChecked(checks, habit.id, date)
          return (
            <button key={date} className={`day-dot ${done ? 'done' : ''}`} disabled={!scheduled || future}
              onClick={() => onToggle(habit.id, date)} aria-label={`${shortDateStr(date)} — ${done ? 'concluído' : 'pendente'}`}>
              <span>{WEEKDAY_LABELS_MON_FIRST[i]}</span>
              <b>{Number(date.slice(8, 10))}</b>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export default function App() {
  const today = todayStr()
  const [tab, setTab] = useState('inicio')
  const [tasks, setTasks] = useState([])
  const [habits, setHabits] = useState([])
  const [checks, setChecks] = useState([])
  const [dbConfigured, setDbConfigured] = useState(false)
  const [loading, setLoading] = useState(true)
  const [taskFilter, setTaskFilter] = useState('todas')
  const [taskForm, setTaskForm] = useState(null) // null | {task?} — undefined task = new
  const [habitForm, setHabitForm] = useState(null)
  const [error, setError] = useState('')

  const reload = async () => {
    const data = await api.loadAll()
    setTasks(data.tasks)
    setHabits(data.habits)
    setChecks(data.checks)
    setDbConfigured(data.configured)
    setLoading(false)
  }
  useEffect(() => { reload() }, [])

  const openTasks = useMemo(() => tasks.filter((t) => !t.done), [tasks])
  const doneTasks = useMemo(() => tasks.filter((t) => t.done), [tasks])
  const overdueTasks = useMemo(() => openTasks.filter((t) => isOverdue(t, today)), [openTasks, today])
  const dueTodayTasks = useMemo(() => openTasks.filter((t) => t.due_date === today), [openTasks, today])
  const habitsToday = useMemo(
    () => habits.filter((h) => parseWeekdays(h.weekdays).includes(weekdayOf(today))),
    [habits, today]
  )
  const habitsDoneToday = useMemo(
    () => habitsToday.filter((h) => isChecked(checks, h.id, today)).length,
    [habitsToday, checks, today]
  )
  const upcoming = useMemo(() => {
    const dated = openTasks.filter((t) => t.due_date).sort((a, b) => a.due_date.localeCompare(b.due_date))
    const undated = openTasks.filter((t) => !t.due_date)
    return [...dated, ...undated].slice(0, 5)
  }, [openTasks])

  const bestOverallStreak = useMemo(
    () => habits.reduce((m, h) => Math.max(m, bestStreak(h, checks)), 0),
    [habits, checks]
  )

  const last7 = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDaysStr(today, i - 6)
      const scheduled = habits.filter((h) => parseWeekdays(h.weekdays).includes(weekdayOf(date)))
      const done = scheduled.filter((h) => isChecked(checks, h.id, date)).length
      return { date, done, total: scheduled.length }
    })
  }, [habits, checks, today])
  const maxTotal7 = Math.max(1, ...last7.map((d) => d.total))

  const handleToggleTask = async (task) => {
    const updated = await api.toggleTask(task)
    setTasks((ts) => ts.map((t) => (t.id === task.id ? updated : t)))
  }
  const handleToggleCheck = async (habitId, date) => {
    const checked = await api.toggleCheck(habitId, date)
    setChecks((cs) => checked
      ? [...cs, { id: `local-${Date.now()}`, habit_id: habitId, date, created_at: new Date().toISOString() }]
      : cs.filter((c) => !(c.habit_id === habitId && c.date === date)))
  }
  const saveTask = async (values, isDelete) => {
    const task = taskForm?.task
    if (isDelete && task) { await api.deleteTask(task.id); setTasks((ts) => ts.filter((t) => t.id !== task.id)) }
    else if (task) {
      await api.updateTask(task.id, values)
      setTasks((ts) => ts.map((t) => (t.id === task.id ? { ...t, ...values } : t)))
    } else {
      const created = await api.createTask(values)
      setTasks((ts) => [...ts, created])
    }
    setTaskForm(null)
  }
  const saveHabit = async (values) => {
    const habit = habitForm?.habit
    if (habit) {
      const patch = { name: values.name, weekdays: JSON.stringify(values.weekdays) }
      await api.updateHabit(habit.id, patch)
      setHabits((hs) => hs.map((h) => (h.id === habit.id ? { ...h, ...patch } : h)))
    } else {
      const created = await api.createHabit(values)
      setHabits((hs) => [...hs, created])
    }
    setHabitForm(null)
  }
  const deleteHabit = async () => {
    const habit = habitForm?.habit
    if (!habit) return
    await api.deleteHabit(habit.id)
    setHabits((hs) => hs.filter((h) => h.id !== habit.id))
    setChecks((cs) => cs.filter((c) => c.habit_id !== habit.id))
    setHabitForm(null)
  }

  const filteredTasks = useMemo(() => {
    if (taskFilter === 'fazer') return sortTasks(openTasks)
    if (taskFilter === 'concluidas') return [...doneTasks].sort((a, b) => (b.done_at || '').localeCompare(a.done_at || ''))
    return sortTasks(tasks)
  }, [taskFilter, tasks, openTasks, doneTasks])

  const sections = useMemo(() => {
    if (taskFilter !== 'todas') return null
    const open = sortTasks(openTasks)
    return [
      { key: 'atrasadas', label: 'Atrasadas', overdue: true, items: open.filter((t) => isOverdue(t, today)) },
      { key: 'hoje', label: 'Hoje', items: open.filter((t) => t.due_date === today) },
      { key: 'proximas', label: 'Próximas', items: open.filter((t) => t.due_date && t.due_date > today) },
      { key: 'sem-data', label: 'Sem data', items: open.filter((t) => !t.due_date) },
      { key: 'concluidas', label: 'Concluídas', items: [...doneTasks].sort((a, b) => (b.done_at || '').localeCompare(a.done_at || '')) }
    ].filter((s) => s.items.length > 0)
  }, [taskFilter, openTasks, doneTasks, today])

  const fabAction = () => {
    if (tab === 'habitos') setHabitForm({})
    else setTaskForm({})
  }

  return (
    <div className="app">
      <header className="header">
        <div>
          <h1>Ritmo</h1>
          <div className="date">{longDateStr()}</div>
        </div>
        <button className="icon-btn" onClick={() => setTab('ajustes')} aria-label="Abrir ajustes">
          <CircleUserRound size={24} strokeWidth={1.5} />
        </button>
      </header>

      <main className="content">
        {loading ? (
          <div className="loading">Carregando…</div>
        ) : tab === 'inicio' ? (
          <>
            <div className="metrics">
              <div className="metric"><b>{dueTodayTasks.length}</b><span>Vencem hoje</span></div>
              <div className="metric overdue"><b>{overdueTasks.length}</b><span>Vencidas</span></div>
              <div className="metric"><b>{openTasks.length}</b><span>Pendentes</span></div>
              <div className="metric"><b>{doneTasks.length}</b><span>Concluídas</span></div>
            </div>

            <section className="section">
              <div className="section-head"><h2>Hábitos de hoje</h2><span>{habitsDoneToday} de {habitsToday.length}</span></div>
              {habitsToday.length === 0 ? (
                <p className="empty">Nenhum hábito para hoje. Pequenas repetições, feitas com calma, viram resultado.</p>
              ) : habitsToday.map((h) => (
                <HabitCard key={h.id} habit={h} checks={checks} today={today}
                  onToggle={handleToggleCheck} onEdit={() => setHabitForm({ habit: h })} />
              ))}
            </section>

            <section className="section">
              <div className="section-head"><h2>Próximas tarefas</h2><span>{openTasks.length} {openTasks.length === 1 ? 'pendente' : 'pendentes'}</span></div>
              {upcoming.length === 0 ? (
                <p className="empty">Nada pendente por aqui…</p>
              ) : upcoming.map((t) => (
                <TaskRow key={t.id} task={t} today={today} onToggle={handleToggleTask}
                  onEdit={(task) => setTaskForm({ task })} onDelete={async (task) => { await api.deleteTask(task.id); setTasks((ts) => ts.filter((x) => x.id !== task.id)) }} />
              ))}
            </section>
          </>
        ) : tab === 'tarefas' ? (
          <>
            <div className="chips">
              <button className={`chip ${taskFilter === 'todas' ? 'on' : ''}`} onClick={() => setTaskFilter('todas')}>Todas</button>
              <button className={`chip ${taskFilter === 'fazer' ? 'on' : ''}`} onClick={() => setTaskFilter('fazer')}>A fazer</button>
              <button className={`chip ${taskFilter === 'concluidas' ? 'on' : ''}`} onClick={() => setTaskFilter('concluidas')}>Concluídas</button>
            </div>
            {filteredTasks.length === 0 ? (
              <p className="empty">Nada pendente por aqui…</p>
            ) : sections ? sections.map((s) => (
              <div key={s.key}>
                <div className={`group-label ${s.overdue ? 'overdue' : ''}`}>{s.label}</div>
                {s.items.map((t) => (
                  <TaskRow key={t.id} task={t} today={today} onToggle={handleToggleTask}
                    onEdit={(task) => setTaskForm({ task })} onDelete={async (task) => { await api.deleteTask(task.id); setTasks((ts) => ts.filter((x) => x.id !== task.id)) }} />
                ))}
              </div>
            )) : filteredTasks.map((t) => (
              <TaskRow key={t.id} task={t} today={today} onToggle={handleToggleTask}
                onEdit={(task) => setTaskForm({ task })} onDelete={async (task) => { await api.deleteTask(task.id); setTasks((ts) => ts.filter((x) => x.id !== task.id)) }} />
            ))}
          </>
        ) : tab === 'habitos' ? (
          <>
            <section className="section" style={{ marginTop: 8 }}>
              <div className="section-head"><h2>Seus hábitos</h2><span>{habits.length} {habits.length === 1 ? 'hábito' : 'hábitos'}</span></div>
              {habits.length === 0 ? (
                <p className="empty">Nenhum hábito para hoje. Pequenas repetições, feitas com calma, viram resultado.</p>
              ) : habits.map((h) => (
                <HabitCard key={h.id} habit={h} checks={checks} today={today}
                  onToggle={handleToggleCheck} onEdit={() => setHabitForm({ habit: h })} />
              ))}
            </section>
          </>
        ) : (
          <>
            <section className="section" style={{ marginTop: 8 }}>
              <div className="section-head"><h2>Progresso</h2></div>
              <div className="metrics">
                <div className="metric"><b>{doneTasks.length}</b><span>Tarefas concluídas</span></div>
                <div className="metric"><b>{openTasks.length}</b><span>Pendentes</span></div>
                <div className="metric"><b>{bestOverallStreak}</b><span>Melhor sequência</span></div>
              </div>
              <p className="section-sub" style={{ marginTop: 14 }}>Hábitos concluídos por dia — últimos 7 dias</p>
              <div className="bars">
                {last7.map((d) => (
                  <div key={d.date} className="bar-col">
                    <span className="bar-value">{d.done}/{d.total}</span>
                    <div className={`bar ${d.done > 0 ? 'has' : ''}`} style={{ height: `${Math.max(4, (d.total / maxTotal7) * 64)}px` }} />
                    <span className="bar-label">{d.date === today ? 'Hoje' : shortDateStr(d.date)}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="section">
              <div className="section-head"><h2>Seus hábitos</h2></div>
              {habits.length === 0 ? (
                <p className="empty">Nenhum hábito para hoje. Pequenas repetições, feitas com calma, viram resultado.</p>
              ) : habits.map((h) => {
                const streak = currentStreak(h, checks, today)
                return (
                  <div className="row" key={h.id}>
                    <div className="row-main">
                      <div className="row-title">{h.name}</div>
                      <div className="row-meta">
                        {checksInLastDays(checks, h.id, 30, today)} check-ins nos últimos 30 dias
                        {streak > 0 && ` · ${streak} ${streak === 1 ? 'dia' : 'dias'} seguidos`}
                      </div>
                    </div>
                    <span className="flame"><Flame /> {streak}</span>
                  </div>
                )
              })}
            </section>

            <div className="status">
              <b>Banco de dados:</b>{' '}
              {dbConfigured
                ? 'Planilha Google (sincronizado)'
                : 'neste aparelho (conecte a planilha nas variáveis da Vercel para sincronizar)'}
              <br />
              <span className="muted">Ritmo 1.0 · Os dados começam vazios e são seus.</span>
            </div>
          </>
        )}
        {error && <p className="muted">{error}</p>}
      </main>

      {tab !== 'ajustes' && (
        <button className="fab" onClick={fabAction} aria-label={tab === 'habitos' ? 'Novo hábito' : 'Nova tarefa'}>
          <Plus />
        </button>
      )}

      <nav className="nav">
        <button className={tab === 'inicio' ? 'on' : ''} onClick={() => setTab('inicio')}><Home />Início</button>
        <button className={tab === 'tarefas' ? 'on' : ''} onClick={() => setTab('tarefas')}><ListChecks />Tarefas</button>
        <button className={tab === 'habitos' ? 'on' : ''} onClick={() => setTab('habitos')}><Repeat />Hábitos</button>
        <button className={tab === 'ajustes' ? 'on' : ''} onClick={() => setTab('ajustes')}><Settings />Ajustes</button>
      </nav>

      {taskForm && (
        <TaskForm initial={taskForm.task} today={today}
          onClose={() => setTaskForm(null)} onSave={saveTask} />
      )}
      {habitForm && (
        <HabitForm initial={habitForm.habit}
          onClose={() => setHabitForm(null)} onSave={saveHabit} onDelete={deleteHabit} />
      )}
    </div>
  )
}
