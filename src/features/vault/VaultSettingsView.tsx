import React, { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'framer-motion';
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
    if (profile) setForm(profile);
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
    showStatus('ok', 'Targets saved');
  };

  const handleExportJson = async () => {
    try {
      const json = await createFullJsonBackup();
      const mode = await exportTextFile(
        `cadence-backup-${toDateKey()}.json`,
        json,
        'application/json'
      );
      showStatus('ok', mode === 'native-shared' ? 'Backup shared' : 'JSON backup downloaded');
    } catch (err) {
      showStatus('err', err instanceof Error ? err.message : 'Export failed');
    }
  };

  const handleExportWorkoutsCsv = async () => {
    try {
      const csv = await createWorkoutsCsv();
      await exportTextFile(`cadence-workouts-${toDateKey()}.csv`, csv, 'text/csv');
      showStatus('ok', 'Workouts CSV exported');
    } catch (err) {
      showStatus('err', err instanceof Error ? err.message : 'Export failed');
    }
  };

  const handleExportMetricsCsv = async () => {
    try {
      const csv = await createMetricsCsv();
      await exportTextFile(`cadence-metrics-${toDateKey()}.csv`, csv, 'text/csv');
      showStatus('ok', 'Biometrics CSV exported');
    } catch (err) {
      showStatus('err', err instanceof Error ? err.message : 'Export failed');
    }
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const { restoredRecords } = await restoreFromJsonBackup(text);
      await triggerHaptic('success');
      showStatus('ok', `Restored ${restoredRecords} records`);
    } catch (err) {
      showStatus('err', err instanceof Error ? err.message : 'Restore failed');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleClearDemo = async () => {
    await triggerHaptic('medium');
    await clearDemoLogsKeepSetup();
    showStatus('ok', 'Sample logs cleared');
  };

  const handleFullReset = async () => {
    if (!window.confirm('Reset all local Cadence data and start fresh?')) return;
    await triggerHaptic('medium');
    await resetAllDataToCleanSlate();
    showStatus('ok', 'Database reset');
  };

  if (!form) return null;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-[26px] sm:text-3xl font-extrabold tracking-tight text-[#0B1220]">Vault</h1>
        <span className="rounded-full bg-white px-3 py-1 font-mono text-xs font-semibold text-[#64748B] shadow-card">
          {isNativeApp() ? 'Android' : 'Web'} · Offline
        </span>
      </div>

      {statusMsg && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className={`rounded-2xl px-4 py-3 text-xs font-bold ${
            statusMsg.kind === 'ok'
              ? 'bg-[#ECFDF5] text-[#059669]'
              : 'bg-[#FEF2F2] text-[#EF4444]'
          }`}
        >
          {statusMsg.text}
        </motion.div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Targets */}
        <form
          onSubmit={handleSaveTargets}
          className="lg:col-span-7 rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.05] space-y-4"
        >
          <h2 className="text-[17px] font-bold text-[#0B1220]">Targets</h2>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {[
              { label: 'Name', type: 'text', val: form.name, onChange: (v: string) => setForm({ ...form, name: v }) },
              { label: 'Goal weight (kg)', type: 'number', step: '0.5', val: form.targetWeightKg, onChange: (v: string) => setForm({ ...form, targetWeightKg: Number(v) || 0 }) },
              { label: 'Calories', type: 'number', val: form.calorieTarget, onChange: (v: string) => setForm({ ...form, calorieTarget: Number(v) || 0 }) },
              { label: 'Protein (g)', type: 'number', val: form.proteinTargetG, onChange: (v: string) => setForm({ ...form, proteinTargetG: Number(v) || 0 }) },
              { label: 'Carbs (g)', type: 'number', val: form.carbsTargetG, onChange: (v: string) => setForm({ ...form, carbsTargetG: Number(v) || 0 }) },
              { label: 'Fat (g)', type: 'number', val: form.fatTargetG, onChange: (v: string) => setForm({ ...form, fatTargetG: Number(v) || 0 }) },
              { label: 'Water (ml)', type: 'number', step: '250', val: form.waterTargetMl, onChange: (v: string) => setForm({ ...form, waterTargetMl: Number(v) || 0 }) },
              { label: 'Rest timer (s)', type: 'number', step: '15', val: form.defaultRestSec, onChange: (v: string) => setForm({ ...form, defaultRestSec: Number(v) || 90 }) },
            ].map((field) => (
              <div key={field.label} className="rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5">
                <label className="block text-[11px] font-semibold text-[#64748B]">{field.label}</label>
                <input
                  type={field.type}
                  step={field.step}
                  value={field.val}
                  onChange={(e) => field.onChange(e.target.value)}
                  className="mt-0.5 w-full bg-transparent font-mono text-sm font-bold text-[#0B1220] focus:outline-none"
                />
              </div>
            ))}

            <div className="rounded-2xl bg-[#F4F6F9] px-3.5 py-2.5">
              <label className="block text-[11px] font-semibold text-[#64748B]">Barbell</label>
              <select
                value={form.barWeightKg}
                onChange={(e) => setForm({ ...form, barWeightKg: Number(e.target.value) })}
                className="mt-0.5 w-full bg-transparent font-mono text-sm font-bold text-[#0B1220] focus:outline-none"
              >
                <option value={20}>20 kg</option>
                <option value={15}>15 kg</option>
                <option value={10}>10 kg</option>
              </select>
            </div>
          </div>

          <motion.button
            type="submit"
            whileTap={{ scale: 0.97 }}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-[#2563EB] px-5 py-2.5 text-sm font-bold text-white shadow-[0_4px_14px_rgba(37,99,235,0.28)]"
          >
            <Save className="h-4 w-4" />
            <span>Save targets</span>
          </motion.button>
        </form>

        {/* Backup & Diagnostics */}
        <div className="lg:col-span-5 space-y-5">
          <section className="rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.05] space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4.5 w-4.5 text-[#10B981]" />
              <h2 className="text-[17px] font-bold text-[#0B1220]">Backups</h2>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={handleExportJson}
                className="flex min-h-[44px] w-full items-center justify-between rounded-2xl bg-[#EFF6FF] px-4 py-2.5 text-xs font-bold text-[#2563EB] hover:bg-blue-100/70"
              >
                <span>Export JSON backup</span>
                <Download className="h-4 w-4" />
              </button>

              <label className="flex min-h-[44px] w-full cursor-pointer items-center justify-between rounded-2xl bg-[#F4F6F9] px-4 py-2.5 text-xs font-bold text-[#0B1220] hover:bg-slate-200/70">
                <span>Restore JSON backup</span>
                <Upload className="h-4 w-4 text-[#2563EB]" />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportJson}
                  className="hidden"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleExportWorkoutsCsv}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-2xl bg-[#F4F6F9] px-3 text-xs font-semibold text-[#0B1220] hover:bg-slate-200/70"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-[#10B981]" />
                  <span>Workouts CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportMetricsCsv}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-2xl bg-[#F4F6F9] px-3 text-xs font-semibold text-[#0B1220] hover:bg-slate-200/70"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-[#2563EB]" />
                  <span>Metrics CSV</span>
                </button>
              </div>
            </div>
          </section>

          <section className="rounded-[24px] bg-white p-5 shadow-card border border-slate-900/[0.05] space-y-3">
            <h2 className="text-[17px] font-bold text-[#0B1220]">Storage</h2>
            <div className="grid grid-cols-4 gap-2 text-center">
              {[
                { label: 'Lifts', val: sessionCount },
                { label: 'Tasks', val: taskCount },
                { label: 'Meals', val: nutritionCount },
                { label: 'Days', val: metricCount },
              ].map((stat) => (
                <div key={stat.label} className="rounded-2xl bg-[#F4F6F9] py-2.5">
                  <div className="font-mono text-sm font-extrabold text-[#0B1220]">{stat.val}</div>
                  <div className="text-[10px] font-semibold text-[#64748B]">{stat.label}</div>
                </div>
              ))}
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={handleClearDemo}
                className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-2xl bg-[#F4F6F9] px-3 text-xs font-bold text-[#0B1220] hover:bg-slate-200/70"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[#2563EB]" />
                <span>Clear sample logs</span>
              </button>
              <button
                type="button"
                onClick={handleFullReset}
                className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-2xl bg-[#FEF2F2] px-3 text-xs font-bold text-[#EF4444] hover:bg-red-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Reset all data</span>
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
