import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Calendar, Check, Clock, Flame, Plus, Trash2 } from 'lucide-react';
import { db } from '../../db/database';
import type { HabitCategory, TaskArea, TaskItem, TaskPriority, TaskStatus } from '../../db/types';
import { getOffsetDateKey, getRecentDateKeys, toDateKey } from '../../lib/date';
import { cn } from '../../lib/cn';
import { triggerHaptic } from '../../services/nativeBridge';
import { Modal } from '../../components/ui/Modal';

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

  // Quick capture state
  const [title, setTitle] = useState('');
  const [area, setArea] = useState<TaskArea>('Work');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [dueBucket, setDueBucket] = useState<'today' | 'tomorrow' | 'inbox' | 'custom'>('today');
  const [customDate, setCustomDate] = useState(todayKey);
  const [estMinutes, setEstMinutes] = useState<string>('30');

  // Edit task modal
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);

  // New habit state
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
        // Allow today to still be unchecked without breaking yesterday's streak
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

    const byArea =
      areaFilter === 'All' ? byBucket : byBucket.filter((t) => t.area === areaFilter);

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
  };

  const handleToggleDone = async (task: TaskItem) => {
    await triggerHaptic('light');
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
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F172A]">
          GTD tasks &amp; daily habits
        </h1>
        <p className="text-sm text-[#475569]">
          Capture next actions across work, engineering builds, health, and personal focus.
        </p>
      </div>

      {/* Quick Capture Card */}
      <form
        onSubmit={handleAddTask}
        className="rounded-xl border border-[#E2E8F0] bg-white p-4 sm:p-5 space-y-3"
      >
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            required
            placeholder="Capture a next action (e.g. Deploy Runvera backup cron or 30m chess tactics)..."
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="flex-1 rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3.5 py-2.5 text-sm text-[#0F172A] focus:border-[#2563EB] focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1D4ED8]"
          >
            <Plus className="h-4 w-4" />
            <span>Add action</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            aria-label="Task bucket"
            value={dueBucket}
            onChange={(e) => setDueBucket(e.target.value as 'today' | 'tomorrow' | 'inbox' | 'custom')}
            className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-2.5 py-1.5 font-medium text-[#0F172A]"
          >
            <option value="today">Today</option>
            <option value="tomorrow">Tomorrow</option>
            <option value="inbox">Inbox</option>
            <option value="custom">Custom date</option>
          </select>

          {dueBucket === 'custom' && (
            <input
              type="date"
              value={customDate}
              onChange={(e) => setCustomDate(e.target.value)}
              className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-2.5 py-1.5 font-mono text-xs"
            />
          )}

          <select
            aria-label="Task area"
            value={area}
            onChange={(e) => setArea(e.target.value as TaskArea)}
            className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-2.5 py-1.5 font-medium text-[#0F172A]"
          >
            <option value="Work">Work</option>
            <option value="Build">Build</option>
            <option value="Health">Health</option>
            <option value="Personal">Personal</option>
          </select>

          <select
            aria-label="Task priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value as TaskPriority)}
            className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-2.5 py-1.5 font-medium text-[#0F172A]"
          >
            <option value="high">High priority</option>
            <option value="medium">Medium priority</option>
            <option value="low">Low priority</option>
          </select>

          <div className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-2.5 py-1">
            <Clock className="h-3.5 w-3.5 text-[#64748B]" />
            <input
              type="number"
              min="5"
              step="5"
              value={estMinutes}
              onChange={(e) => setEstMinutes(e.target.value)}
              className="w-10 bg-transparent font-mono text-xs text-[#0F172A] focus:outline-none"
            />
            <span className="text-[#64748B]">min</span>
          </div>
        </div>
      </form>

      {/* Main Split: Tasks + Habits */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* GTD Task List */}
        <section className="lg:col-span-7 rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1 rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] p-1">
              {(
                [
                  { id: 'today', label: `Today (${bucketCounts.today})` },
                  { id: 'inbox', label: `Inbox (${bucketCounts.inbox})` },
                  { id: 'upcoming', label: `Upcoming (${bucketCounts.upcoming})` },
                  { id: 'done', label: `Done (${bucketCounts.done})` },
                ] as const
              ).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setBucket(b.id)}
                  className={cn(
                    'rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors',
                    bucket === b.id
                      ? 'bg-white text-[#2563EB] shadow-sm'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  )}
                >
                  {b.label}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter by area"
              value={areaFilter}
              onChange={(e) => setAreaFilter(e.target.value)}
              className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-2.5 py-1.5 text-xs font-medium text-[#0F172A]"
            >
              <option value="All">All areas</option>
              <option value="Work">Work</option>
              <option value="Build">Build</option>
              <option value="Health">Health</option>
              <option value="Personal">Personal</option>
            </select>
          </div>

          <div className="space-y-2">
            {filteredTasks.length > 0 ? (
              filteredTasks.map((task) => {
                const isOverdue =
                  task.status !== 'done' && task.dueDateKey && task.dueDateKey < todayKey;
                return (
                  <div
                    key={task.id}
                    className={cn(
                      'flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 transition-colors',
                      task.status === 'done'
                        ? 'border-[#E2E8F0] bg-[#F6F8FA]/50 opacity-75'
                        : 'border-[#E2E8F0] bg-white hover:border-[#CBD5E1]'
                    )}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <button
                        type="button"
                        aria-label={task.status === 'done' ? 'Mark incomplete' : 'Mark complete'}
                        onClick={() => handleToggleDone(task)}
                        className={cn(
                          'flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-colors',
                          task.status === 'done'
                            ? 'border-[#059669] bg-[#059669] text-white'
                            : 'border-[#CBD5E1] bg-white hover:border-[#2563EB]'
                        )}
                      >
                        {task.status === 'done' && <Check className="h-3.5 w-3.5" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => setEditingTask(task)}
                        className="text-left min-w-0 flex-1"
                      >
                        <div
                          className={cn(
                            'truncate text-sm font-medium',
                            task.status === 'done' ? 'line-through text-[#64748B]' : 'text-[#0F172A]'
                          )}
                        >
                          {task.title}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#64748B]">
                          <span>{task.area}</span>
                          {task.estMinutes && <span className="font-mono">{task.estMinutes}m</span>}
                          {task.dueDateKey && (
                            <span className="inline-flex items-center gap-1 font-mono">
                              <Calendar className="h-3 w-3" />
                              {task.dueDateKey}
                            </span>
                          )}
                        </div>
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isOverdue && (
                        <span className="rounded bg-[#FEF2F2] px-2 py-0.5 text-[11px] font-medium text-[#DC2626]">
                          Overdue
                        </span>
                      )}
                      {task.priority === 'high' && task.status !== 'done' && (
                        <span className="rounded bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-medium text-[#D97706]">
                          High
                        </span>
                      )}
                      {(task.status === 'inbox' || task.status === 'upcoming') && (
                        <button
                          type="button"
                          onClick={() => handleMoveToToday(task.id)}
                          className="rounded-md border border-[#E2E8F0] bg-[#F6F8FA] px-2 py-1 text-[11px] font-medium text-[#2563EB] hover:bg-[#EFF6FF]"
                        >
                          Move to Today
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label="Delete task"
                        onClick={() => handleDeleteTask(task.id)}
                        className="rounded p-1.5 text-[#94A3B8] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="rounded-lg border border-dashed border-[#CBD5E1] p-8 text-center text-xs text-[#64748B]">
                No tasks in this view. Capture a next action above.
              </div>
            )}
          </div>
        </section>

        {/* Daily Habits & 14-day Grid */}
        <section className="lg:col-span-5 rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-4 self-start">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">Daily habits &amp; streaks</h2>
              <p className="text-xs text-[#64748B]">Click any day square to toggle historical logs</p>
            </div>
            <button
              type="button"
              onClick={() => setHabitModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-2.5 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
            >
              <Plus className="h-3.5 w-3.5 text-[#2563EB]" />
              <span>Add habit</span>
            </button>
          </div>

          <div className="space-y-3">
            {activeHabits.map((habit) => {
              const doneToday = habitLookup.has(`${habit.id}:${todayKey}`);
              const streak = getStreakCount(habit.id);
              return (
                <div key={habit.id} className="rounded-lg border border-[#E2E8F0] p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleHabitDay(habit.id, todayKey)}
                      className="flex items-center gap-2.5 text-left min-w-0"
                    >
                      <span
                        className={cn(
                          'flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors',
                          doneToday
                            ? 'border-[#059669] bg-[#059669] text-white'
                            : 'border-[#CBD5E1] bg-white hover:border-[#2563EB]'
                        )}
                      >
                        {doneToday && <Check className="h-3.5 w-3.5" />}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-[#0F172A]">{habit.name}</div>
                        <div className="text-[11px] text-[#64748B]">{habit.category}</div>
                      </div>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="inline-flex items-center gap-1 rounded-md bg-[#FEF3C7] px-2 py-0.5 font-mono text-xs font-semibold text-[#D97706]">
                        <Flame className="h-3 w-3" />
                        {streak}d
                      </span>
                      <button
                        type="button"
                        aria-label="Delete habit"
                        onClick={() => handleDeleteHabit(habit.id)}
                        className="rounded p-1 text-[#94A3B8] hover:text-[#DC2626]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* 14-day interactive squares */}
                  <div className="grid grid-cols-14 gap-1" style={{ gridTemplateColumns: 'repeat(14, minmax(0, 1fr))' }}>
                    {recent14Keys.map((dk) => {
                      const done = habitLookup.has(`${habit.id}:${dk}`);
                      return (
                        <button
                          key={dk}
                          type="button"
                          title={`${habit.name} on ${dk}`}
                          onClick={() => handleToggleHabitDay(habit.id, dk)}
                          className={cn(
                            'h-4 rounded-[3px] transition-colors',
                            done ? 'bg-[#059669] hover:bg-[#047857]' : 'bg-[#E2E8F0] hover:bg-[#CBD5E1]'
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

      {/* Edit Task Modal */}
      <Modal
        open={editingTask !== null}
        onClose={() => setEditingTask(null)}
        title="Edit task"
      >
        {editingTask && (
          <form onSubmit={handleSaveTaskEdit} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#475569]">Title</label>
              <input
                type="text"
                required
                value={editingTask.title}
                onChange={(e) => setEditingTask({ ...editingTask, title: e.target.value })}
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#475569]">Area</label>
                <select
                  value={editingTask.area}
                  onChange={(e) => setEditingTask({ ...editingTask, area: e.target.value as TaskArea })}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 text-sm"
                >
                  <option value="Work">Work</option>
                  <option value="Build">Build</option>
                  <option value="Health">Health</option>
                  <option value="Personal">Personal</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#475569]">Priority</label>
                <select
                  value={editingTask.priority}
                  onChange={(e) =>
                    setEditingTask({ ...editingTask, priority: e.target.value as TaskPriority })
                  }
                  className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 text-sm"
                >
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingTask(null)}
                className="rounded-lg border border-[#E2E8F0] px-4 py-2 text-xs font-medium text-[#475569]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white"
              >
                Save changes
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* New Habit Modal */}
      <Modal
        open={habitModalOpen}
        onClose={() => setHabitModalOpen(false)}
        title="Add daily habit"
      >
        <form onSubmit={handleCreateHabit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#475569]">Habit name</label>
            <input
              type="text"
              required
              placeholder="e.g. Creatine + Mobility 10m"
              value={newHabitName}
              onChange={(e) => setNewHabitName(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#475569]">Category</label>
            <select
              value={newHabitCat}
              onChange={(e) => setNewHabitCat(e.target.value as HabitCategory)}
              className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 text-sm"
            >
              <option value="Training">Training</option>
              <option value="Nutrition">Nutrition</option>
              <option value="Focus">Focus</option>
              <option value="Recovery">Recovery</option>
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setHabitModalOpen(false)}
              className="rounded-lg border border-[#E2E8F0] px-4 py-2 text-xs font-medium text-[#475569]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white"
            >
              Save habit
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
