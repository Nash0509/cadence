import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'framer-motion';
import { Calendar, Clock, Flame, Plus, Trash2 } from 'lucide-react';
import { db } from '../../db/database';
import type { HabitCategory, TaskArea, TaskItem, TaskPriority, TaskStatus } from '../../db/types';
import { getOffsetDateKey, getRecentDateKeys, toDateKey } from '../../lib/date';
import { cn } from '../../lib/cn';
import { triggerHaptic } from '../../services/nativeBridge';
import { AnimatedCheck } from '../../components/ui/AnimatedCheck';
import { BottomSheet } from '../../components/ui/BottomSheet';

type TaskBucketFilter = 'today' | 'inbox' | 'upcoming' | 'done';

export const GtdTasksView: React.FC = () => {
  const todayKey = toDateKey();
  const tomorrowKey = getOffsetDateKey(1);
  const recent14Keys = useMemo(() => getRecentDateKeys(14), []);

  const tasks = useLiveQuery(() => db.tasks.toArray(), []);
  const habits = useLiveQuery(() => db.habits.orderBy('order').toArray(), []);
  const habitLogs = useLiveQuery(() => db.habitLogs.toArray(), []);

  const [bucket, setBucket] = useState<TaskBucketFilter>('today');
  const [areaFilter, setAreaFilter] = useState<string>('All');

  // Add task BottomSheet state
  const [addTaskOpen, setAddTaskOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [area, setArea] = useState<TaskArea>('Work');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [dueBucket, setDueBucket] = useState<'today' | 'tomorrow' | 'inbox' | 'custom'>('today');
  const [customDate, setCustomDate] = useState(todayKey);
  const [estMinutes, setEstMinutes] = useState<string>('30');

  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);

  const [habitModalOpen, setHabitModalOpen] = useState(false);
  const [newHabitName, setNewHabitName] = useState('');
  const [newHabitCat, setNewHabitCat] = useState<HabitCategory>('Training');

  const activeHabits = useMemo(() => (habits ?? []).filter((h) => h.active), [habits]);

  const habitLookup = useMemo(() => {
    const set = new Set<string>();
    for (const log of habitLogs ?? []) {
      if (log.completed) set.add(`${log.habitId}:${log.dateKey}`);
    }
    return set;
  }, [habitLogs]);

  const getStreakCount = (habitId: string): number => {
    let streak = 0;
    for (let offset = 0; offset < 60; offset += 1) {
      const dk = getOffsetDateKey(-offset);
      if (habitLookup.has(`${habitId}:${dk}`)) {
        streak += 1;
      } else if (offset === 0) {
        continue;
      } else {
        break;
      }
    }
    return streak;
  };

  const bucketCounts = useMemo(() => {
    const all = tasks ?? [];
    return {
      today: all.filter(
        (t) => t.status === 'today' || (t.status !== 'done' && t.dueDateKey && t.dueDateKey <= todayKey)
      ).length,
      inbox: all.filter((t) => t.status === 'inbox').length,
      upcoming: all.filter((t) => t.status === 'upcoming').length,
      done: all.filter((t) => t.status === 'done').length,
    };
  }, [tasks, todayKey]);

  const filteredTasks = useMemo(() => {
    const all = tasks ?? [];
    const byBucket = all.filter((t) => {
      if (bucket === 'today') {
        return t.status === 'today' || (t.status !== 'done' && t.dueDateKey && t.dueDateKey <= todayKey);
      }
      return t.status === bucket;
    });

    const byArea = areaFilter === 'All' ? byBucket : byBucket.filter((t) => t.area === areaFilter);

    const priorityRank: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };
    return byArea.sort((a, b) => {
      if (bucket === 'done') return (b.completedAt ?? 0) - (a.completedAt ?? 0);
      return priorityRank[a.priority] - priorityRank[b.priority] || b.createdAt - a.createdAt;
    });
  }, [tasks, bucket, areaFilter, todayKey]);

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = title.trim();
    if (!clean) return;
    await triggerHaptic('success');

    let status: TaskStatus = 'today';
    let dueDateKey: string | undefined = todayKey;
    if (dueBucket === 'inbox') {
      status = 'inbox';
      dueDateKey = undefined;
    } else if (dueBucket === 'tomorrow') {
      status = 'upcoming';
      dueDateKey = tomorrowKey;
    } else if (dueBucket === 'custom') {
      status = customDate <= todayKey ? 'today' : 'upcoming';
      dueDateKey = customDate;
    }

    await db.tasks.add({
      id: `tsk-${Date.now()}`,
      title: clean,
      status,
      priority,
      area,
      dueDateKey,
      estMinutes: estMinutes ? parseInt(estMinutes, 10) || undefined : undefined,
      createdAt: Date.now(),
    });
    setTitle('');
    setAddTaskOpen(false);
  };

  const handleToggleDone = async (task: TaskItem) => {
    await triggerHaptic('medium');
    if (task.status === 'done') {
      await db.tasks.update(task.id, {
        status: task.dueDateKey && task.dueDateKey > todayKey ? 'upcoming' : 'today',
        completedAt: undefined,
      });
    } else {
      await db.tasks.update(task.id, {
        status: 'done',
        completedAt: Date.now(),
      });
    }
  };

  const handleMoveToToday = async (taskId: string) => {
    await triggerHaptic('light');
    await db.tasks.update(taskId, { status: 'today', dueDateKey: todayKey });
  };

  const handleDeleteTask = async (taskId: string) => {
    await db.tasks.delete(taskId);
  };

  const handleSaveTaskEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTask) return;
    await db.tasks.put(editingTask);
    setEditingTask(null);
  };

  const handleToggleHabitDay = async (habitId: string, dateKey: string) => {
    await triggerHaptic('light');
    const id = `hl-${habitId}-${dateKey}`;
    const existing = await db.habitLogs.get(id);
    if (existing?.completed) {
      await db.habitLogs.delete(id);
    } else {
      await db.habitLogs.put({ id, habitId, dateKey, completed: true });
    }
  };

  const handleCreateHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newHabitName.trim();
    if (!clean) return;
    await db.habits.add({
      id: `hab-${Date.now()}`,
      name: clean,
      category: newHabitCat,
      active: true,
      order: (habits?.length ?? 0) + 1,
    });
    setNewHabitName('');
    setHabitModalOpen(false);
  };

  const handleDeleteHabit = async (habitId: string) => {
    await db.habits.delete(habitId);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-[26px] sm:text-3xl font-extrabold tracking-tight text-[#0B1220]">Tasks</h1>
        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          onClick={() => setAddTaskOpen(true)}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-2xl bg-[#2563EB] px-4 py-2 text-xs font-bold text-white shadow-[0_4px_14px_rgba(37,99,235,0.28)]"
        >
          <Plus className="h-4 w-4" />
          <span>New task</span>
        </motion.button>
      </div>

      {/* Main Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Tasks Card */}
        <section className="lg:col-span-7 rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.05] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex flex-wrap gap-1 rounded-2xl bg-[#F4F6F9] p-1">
              {(
                [
                  { id: 'today', label: `Today ${bucketCounts.today}` },
                  { id: 'inbox', label: `Inbox ${bucketCounts.inbox}` },
                  { id: 'upcoming', label: `Soon ${bucketCounts.upcoming}` },
                  { id: 'done', label: `Done ${bucketCounts.done}` },
                ] as const
              ).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setBucket(b.id)}
                  className={cn(
                    'rounded-xl px-3 py-1.5 text-xs font-bold transition-all',
                    bucket === b.id
                      ? 'bg-white text-[#0B1220] shadow-sm'
                      : 'text-[#64748B] hover:text-[#0B1220]'
                  )}
                >
                  {b.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {['All', 'Work', 'Build', 'Health', 'Personal'].map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => setAreaFilter(a)}
                  className={cn(
                    'shrink-0 rounded-xl px-2.5 py-1 text-xs font-semibold',
                    areaFilter === a
                      ? 'bg-[#EFF6FF] text-[#2563EB]'
                      : 'text-[#64748B] hover:bg-[#F4F6F9]'
                  )}
                >
                  {a}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <AnimatePresence initial={false}>
              {filteredTasks.length > 0 ? (
                filteredTasks.map((task) => {
                  const isOverdue =
                    task.status !== 'done' && task.dueDateKey && task.dueDateKey < todayKey;
                  return (
                    <motion.div
                      key={task.id}
                      layout
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, x: 12 }}
                      className={cn(
                        'flex items-center justify-between gap-3 rounded-2xl px-3.5 py-3 transition-colors',
                        task.status === 'done' ? 'bg-[#F4F6F9]/55 opacity-65' : 'bg-[#F4F6F9]'
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <AnimatedCheck
                          checked={task.status === 'done'}
                          onChange={() => handleToggleDone(task)}
                          accent="cobalt"
                        />

                        <button
                          type="button"
                          onClick={() => setEditingTask(task)}
                          className="text-left min-w-0 flex-1"
                        >
                          <div
                            className={cn(
                              'line-clamp-2 text-sm font-semibold leading-snug',
                              task.status === 'done'
                                ? 'line-through text-[#94A3B8]'
                                : 'text-[#0B1220]'
                            )}
                          >
                            {task.title}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
                            <span className="rounded-md bg-white px-1.5 py-0.5 font-semibold text-[#475569]">
                              {task.area}
                            </span>
                            {task.estMinutes && <span className="font-mono">{task.estMinutes}m</span>}
                            {task.dueDateKey && (
                              <span className="inline-flex items-center gap-1 font-mono">
                                <Calendar className="h-3 w-3" />
                                {task.dueDateKey}
                              </span>
                            )}
                            {isOverdue && (
                              <span className="rounded-md bg-[#FEF2F2] px-1.5 py-0.5 text-[10px] font-bold text-[#EF4444]">
                                Overdue
                              </span>
                            )}
                          </div>
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {task.priority === 'high' && task.status !== 'done' && (
                          <span className="h-2.5 w-2.5 rounded-full bg-[#F97316]" title="High priority" />
                        )}
                        {(task.status === 'inbox' || task.status === 'upcoming') && (
                          <button
                            type="button"
                            onClick={() => handleMoveToToday(task.id)}
                            className="rounded-xl bg-white px-2.5 py-1 text-[11px] font-bold text-[#2563EB] shadow-sm"
                          >
                            Today
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label="Delete task"
                          onClick={() => handleDeleteTask(task.id)}
                          className="rounded-full p-1.5 text-[#94A3B8] hover:bg-white hover:text-[#EF4444]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </motion.div>
                  );
                })
              ) : (
                <div className="rounded-2xl bg-[#F4F6F9] py-10 text-center text-xs font-medium text-[#64748B]">
                  Clear list — tap New task to capture an action
                </div>
              )}
            </AnimatePresence>
          </div>
        </section>

        {/* Habits Section */}
        <section className="lg:col-span-5 rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.05] space-y-4 self-start">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-bold tracking-tight text-[#0B1220]">Daily habits</h2>
            <button
              type="button"
              onClick={() => setHabitModalOpen(true)}
              aria-label="Add habit"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#F4F6F9] text-[#2563EB] hover:bg-[#EFF6FF]"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-3">
            {activeHabits.map((habit) => {
              const doneToday = habitLookup.has(`${habit.id}:${todayKey}`);
              const streak = getStreakCount(habit.id);
              return (
                <div key={habit.id} className="rounded-2xl bg-[#F4F6F9] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AnimatedCheck
                        checked={doneToday}
                        onChange={() => handleToggleHabitDay(habit.id, todayKey)}
                        accent="emerald"
                      />
                      <span className="truncate text-sm font-bold text-[#0B1220]">{habit.name}</span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#B45309]">
                        <Flame className="h-3 w-3 text-[#F59E0B]" />
                        {streak}d
                      </span>
                      <button
                        type="button"
                        aria-label="Delete habit"
                        onClick={() => handleDeleteHabit(habit.id)}
                        className="rounded-full p-1 text-[#94A3B8] hover:text-[#EF4444]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid gap-1" style={{ gridTemplateColumns: 'repeat(14, minmax(0, 1fr))' }}>
                    {recent14Keys.map((dk) => {
                      const done = habitLookup.has(`${habit.id}:${dk}`);
                      return (
                        <button
                          key={dk}
                          type="button"
                          title={`${habit.name} on ${dk}`}
                          onClick={() => handleToggleHabitDay(habit.id, dk)}
                          className={cn(
                            'h-3.5 rounded-full transition-colors',
                            done ? 'bg-[#10B981]' : 'bg-white'
                          )}
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Add Task BottomSheet */}
      <BottomSheet
        open={addTaskOpen}
        onClose={() => setAddTaskOpen(false)}
        title="New task"
      >
        <form onSubmit={handleAddTask} className="space-y-4">
          <input
            type="text"
            autoFocus
            required
            placeholder="Next action..."
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-2xl bg-[#F4F6F9] px-4 py-3 text-sm font-medium text-[#0B1220] focus:outline-none"
          />

          <div className="grid grid-cols-2 gap-2.5">
            <select
              value={dueBucket}
              onChange={(e) => setDueBucket(e.target.value as 'today' | 'tomorrow' | 'inbox' | 'custom')}
              className="rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5 text-sm font-semibold"
            >
              <option value="today">Today</option>
              <option value="tomorrow">Tomorrow</option>
              <option value="inbox">Inbox</option>
              <option value="custom">Custom date</option>
            </select>
            <select
              value={area}
              onChange={(e) => setArea(e.target.value as TaskArea)}
              className="rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5 text-sm font-semibold"
            >
              <option value="Work">Work</option>
              <option value="Build">Build</option>
              <option value="Health">Health</option>
              <option value="Personal">Personal</option>
            </select>
          </div>

          {dueBucket === 'custom' && (
            <input
              type="date"
              value={customDate}
              onChange={(e) => setCustomDate(e.target.value)}
              className="w-full rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5 font-mono text-sm"
            />
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
              className="rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5 text-sm font-semibold"
            >
              <option value="high">High priority</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
            <div className="flex items-center gap-1.5 rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5">
              <Clock className="h-4 w-4 text-[#94A3B8]" />
              <input
                type="number"
                min="5"
                step="5"
                value={estMinutes}
                onChange={(e) => setEstMinutes(e.target.value)}
                className="w-full bg-transparent font-mono text-sm font-semibold focus:outline-none"
              />
              <span className="text-xs text-[#64748B]">m</span>
            </div>
          </div>

          <button
            type="submit"
            className="w-full min-h-[46px] rounded-2xl bg-[#2563EB] text-sm font-bold text-white"
          >
            Save task
          </button>
        </form>
      </BottomSheet>

      {/* Edit Task BottomSheet */}
      <BottomSheet
        open={editingTask !== null}
        onClose={() => setEditingTask(null)}
        title="Edit task"
      >
        {editingTask && (
          <form onSubmit={handleSaveTaskEdit} className="space-y-4">
            <input
              type="text"
              required
              value={editingTask.title}
              onChange={(e) => setEditingTask({ ...editingTask, title: e.target.value })}
              className="w-full rounded-2xl bg-[#F4F6F9] px-4 py-3 text-sm font-medium"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={editingTask.area}
                onChange={(e) => setEditingTask({ ...editingTask, area: e.target.value as TaskArea })}
                className="rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5 text-sm font-semibold"
              >
                <option value="Work">Work</option>
                <option value="Build">Build</option>
                <option value="Health">Health</option>
                <option value="Personal">Personal</option>
              </select>
              <select
                value={editingTask.priority}
                onChange={(e) =>
                  setEditingTask({ ...editingTask, priority: e.target.value as TaskPriority })
                }
                className="rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5 text-sm font-semibold"
              >
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
            <button
              type="submit"
              className="w-full min-h-[46px] rounded-2xl bg-[#2563EB] text-sm font-bold text-white"
            >
              Save changes
            </button>
          </form>
        )}
      </BottomSheet>

      {/* Add Habit BottomSheet */}
      <BottomSheet
        open={habitModalOpen}
        onClose={() => setHabitModalOpen(false)}
        title="New daily habit"
      >
        <form onSubmit={handleCreateHabit} className="space-y-4">
          <input
            type="text"
            required
            placeholder="Habit name (e.g. 10m Mobility)"
            value={newHabitName}
            onChange={(e) => setNewHabitName(e.target.value)}
            className="w-full rounded-2xl bg-[#F4F6F9] px-4 py-3 text-sm font-medium"
          />
          <select
            value={newHabitCat}
            onChange={(e) => setNewHabitCat(e.target.value as HabitCategory)}
            className="w-full rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5 text-sm font-semibold"
          >
            <option value="Training">Training</option>
            <option value="Nutrition">Nutrition</option>
            <option value="Focus">Focus</option>
            <option value="Recovery">Recovery</option>
          </select>
          <button
            type="submit"
            className="w-full min-h-[46px] rounded-2xl bg-[#10B981] text-sm font-bold text-white"
          >
            Save habit
          </button>
        </form>
      </BottomSheet>
    </div>
  );
};
