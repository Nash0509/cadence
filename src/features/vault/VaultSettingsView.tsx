import React, { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, FileSpreadsheet, RotateCcw, Save, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { db } from '../../db/database';
import {
  createFullJsonBackup,
  createMetricsCsv,
  createWorkoutsCsv,
  restoreFromJsonBackup,
} from '../../db/backup';
import { clearDemoLogsKeepSetup, resetAllDataToCleanSlate } from '../../db/seed';
import type { UserProfile } from '../../db/types';
import { toDateKey } from '../../lib/date';
import { exportTextFile, isNativeApp, triggerHaptic } from '../../services/nativeBridge';

export const VaultSettingsView: React.FC = () => {
  const profile = useLiveQuery(() => db.profile.get('user'), []);
  const sessionCount = useLiveQuery(() => db.workoutSessions.count(), []) ?? 0;
  const taskCount = useLiveQuery(() => db.tasks.count(), []) ?? 0;
  const nutritionCount = useLiveQuery(() => db.nutritionLogs.count(), []) ?? 0;
  const metricCount = useLiveQuery(() => db.dailyMetrics.count(), []) ?? 0;

  const [form, setForm] = useState<UserProfile | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (profile) {
      setForm(profile);
    }
  }, [profile]);

  const showStatus = (kind: 'ok' | 'err', text: string) => {
    setStatusMsg({ kind, text });
    window.setTimeout(() => setStatusMsg(null), 4000);
  };

  const handleSaveTargets = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    await triggerHaptic('success');
    await db.profile.put(form);
    showStatus('ok', 'Personal targets and barbell settings saved.');
  };

  const handleExportJson = async () => {
    try {
      const json = await createFullJsonBackup();
      const mode = await exportTextFile(
        `cadence-backup-${toDateKey()}.json`,
        json,
        'application/json'
      );
      showStatus(
        'ok',
        mode === 'native-shared'
          ? 'Backup JSON exported to native share sheet.'
          : 'Full JSON backup downloaded.'
      );
    } catch (err) {
      showStatus('err', err instanceof Error ? err.message : 'Failed to export JSON.');
    }
  };

  const handleExportWorkoutsCsv = async () => {
    try {
      const csv = await createWorkoutsCsv();
      await exportTextFile(`cadence-workouts-${toDateKey()}.csv`, csv, 'text/csv');
      showStatus('ok', 'Workouts CSV exported.');
    } catch (err) {
      showStatus('err', err instanceof Error ? err.message : 'Failed to export workouts CSV.');
    }
  };

  const handleExportMetricsCsv = async () => {
    try {
      const csv = await createMetricsCsv();
      await exportTextFile(`cadence-metrics-${toDateKey()}.csv`, csv, 'text/csv');
      showStatus('ok', 'Biometrics & nutrition CSV exported.');
    } catch (err) {
      showStatus('err', err instanceof Error ? err.message : 'Failed to export metrics CSV.');
    }
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const { restoredRecords } = await restoreFromJsonBackup(text);
      await triggerHaptic('success');
      showStatus('ok', `Restored ${restoredRecords} records from backup.`);
    } catch (err) {
      showStatus('err', err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleClearDemo = async () => {
    await triggerHaptic('medium');
    await clearDemoLogsKeepSetup();
    showStatus('ok', 'Sample logs cleared. Your templates, exercises, staples, and habits were kept.');
  };

  const handleFullReset = async () => {
    if (!window.confirm('Reset all local Cadence data and start with an empty logbook?')) {
      return;
    }
    await triggerHaptic('medium');
    await resetAllDataToCleanSlate();
    showStatus('ok', 'Database reset to clean slate.');
  };

  if (!form) return null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F172A]">
          Data vault &amp; targets
        </h1>
        <p className="text-sm text-[#475569]">
          Configure daily targets, export offline backups (JSON / CSV), and inspect local storage.
        </p>
      </div>

      {statusMsg && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            statusMsg.kind === 'ok'
              ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]'
              : 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Targets Form */}
        <form
          onSubmit={handleSaveTargets}
          className="lg:col-span-7 rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-4"
        >
          <h2 className="text-base font-semibold text-[#0F172A]">Personal targets &amp; gym defaults</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#475569]">Display name</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#475569]">Target bodyweight (kg)</label>
              <input
                type="number"
                step="0.5"
                value={form.targetWeightKg}
                onChange={(e) => setForm({ ...form, targetWeightKg: Number(e.target.value) || 0 })}
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#475569]">Daily calories (kcal)</label>
              <input
                type="number"
                value={form.calorieTarget}
                onChange={(e) => setForm({ ...form, calorieTarget: Number(e.target.value) || 0 })}
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#475569]">Protein target (g)</label>
              <input
                type="number"
                value={form.proteinTargetG}
                onChange={(e) => setForm({ ...form, proteinTargetG: Number(e.target.value) || 0 })}
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#475569]">Carbs target (g)</label>
              <input
                type="number"
                value={form.carbsTargetG}
                onChange={(e) => setForm({ ...form, carbsTargetG: Number(e.target.value) || 0 })}
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#475569]">Fat target (g)</label>
              <input
                type="number"
                value={form.fatTargetG}
                onChange={(e) => setForm({ ...form, fatTargetG: Number(e.target.value) || 0 })}
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#475569]">Hydration target (ml)</label>
              <input
                type="number"
                step="250"
                value={form.waterTargetMl}
                onChange={(e) => setForm({ ...form, waterTargetMl: Number(e.target.value) || 0 })}
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#475569]">Default rest timer (sec)</label>
              <input
                type="number"
                step="15"
                value={form.defaultRestSec}
                onChange={(e) => setForm({ ...form, defaultRestSec: Number(e.target.value) || 90 })}
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#475569]">Standard barbell (kg)</label>
              <select
                value={form.barWeightKg}
                onChange={(e) => setForm({ ...form, barWeightKg: Number(e.target.value) })}
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 font-mono text-sm"
              >
                <option value={20}>20 kg (Olympic)</option>
                <option value={15}>15 kg</option>
                <option value={10}>10 kg</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1D4ED8]"
          >
            <Save className="h-4 w-4" />
            <span>Save targets</span>
          </button>
        </form>

        {/* Backup, Restore & Diagnostics */}
        <div className="lg:col-span-5 space-y-6">
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#059669]" />
              <h2 className="text-base font-semibold text-[#0F172A]">Backup &amp; portability</h2>
            </div>
            <p className="text-xs text-[#64748B]">
              All logs live locally in IndexedDB. Export full JSON snapshots to move data between laptop and phone.
            </p>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={handleExportJson}
                className="flex min-h-[42px] w-full items-center justify-between rounded-lg bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1D4ED8]"
              >
                <span>Export full JSON backup</span>
                <Download className="h-4 w-4" />
              </button>

              <label className="flex min-h-[42px] w-full cursor-pointer items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F1F5F9]">
                <span>Import JSON backup</span>
                <Upload className="h-4 w-4 text-[#2563EB]" />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportJson}
                  className="hidden"
                />
              </label>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleExportWorkoutsCsv}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F6F8FA]"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-[#059669]" />
                  <span>Workouts CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportMetricsCsv}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F6F8FA]"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-[#2563EB]" />
                  <span>Biometrics CSV</span>
                </button>
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-3">
            <h2 className="text-base font-semibold text-[#0F172A]">Local diagnostics &amp; reset</h2>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg bg-[#F6F8FA] p-2.5">
                <div className="text-[#64748B]">Workouts</div>
                <div className="font-mono text-sm font-semibold text-[#0F172A]">{sessionCount}</div>
              </div>
              <div className="rounded-lg bg-[#F6F8FA] p-2.5">
                <div className="text-[#64748B]">Tasks</div>
                <div className="font-mono text-sm font-semibold text-[#0F172A]">{taskCount}</div>
              </div>
              <div className="rounded-lg bg-[#F6F8FA] p-2.5">
                <div className="text-[#64748B]">Meal logs</div>
                <div className="font-mono text-sm font-semibold text-[#0F172A]">{nutritionCount}</div>
              </div>
              <div className="rounded-lg bg-[#F6F8FA] p-2.5">
                <div className="text-[#64748B]">Daily metric rows</div>
                <div className="font-mono text-sm font-semibold text-[#0F172A]">{metricCount}</div>
              </div>
            </div>

            <div className="text-xs text-[#64748B]">
              Runtime: <span className="font-mono text-[#0F172A]">{isNativeApp() ? 'Capacitor Android' : 'Browser WebView'}</span>
            </div>

            <div className="space-y-2 border-t border-[#E2E8F0] pt-3">
              <button
                type="button"
                onClick={handleClearDemo}
                className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F6F8FA] px-3 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[#2563EB]" />
                <span>Clear sample logs (keep splits &amp; foods)</span>
              </button>
              <button
                type="button"
                onClick={handleFullReset}
                className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#DC2626] hover:bg-[#FEE2E2]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Reset all data to clean slate</span>
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
