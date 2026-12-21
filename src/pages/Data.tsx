import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../state/store';
import { estimateStorage } from '../db/db';
import { exportBackup, backupToJson, backupFilename, restoreBackup, COLLECTION_LABEL } from '../lib/backup';
import { validateBackupFile } from '../lib/validate';
import { DATA_COLLECTIONS, type BackupFile, type DataCollection } from '../types';
import { ConfirmDialog, Modal } from '../components/Modal';
import { formatDateTime, formatMinutes } from '../lib/date';

type TrashRow = { store: string; id: string; title: string; deletedAt: number; type: string };

export function DataManage() {
  const { data, reload, trash, restore, hardDelete, toast } = useApp();
  const [usage, setUsage] = useState<{ usage?: number; quota?: number }>({});
  const [includeImages, setIncludeImages] = useState(false);
  const [restorePreview, setRestorePreview] = useState<{ backup: BackupFile; selected: DataCollection[]; mode: 'replace' | 'merge'; fileName: string } | null>(null);
  const [restoreIssues, setRestoreIssues] = useState<{ path: string; message: string; fix?: string }[]>([]);
  const [restoreError, setRestoreError] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmHardDelete, setConfirmHardDelete] = useState<TrashRow | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreResult, setRestoreResult] = useState<string>('');
  const [selectedCols, setSelectedCols] = useState<DataCollection[]>([]);

  useEffect(() => {
    estimateStorage().then(setUsage);
  }, [data]);

  const trashRows = useMemo<TrashRow[]>(() => {
    const rows: TrashRow[] = [];
    const add = (store: string, items: { id: string; deletedAt?: number }[], titleOf: (x: never) => string, type: string) => {
      for (const it of items) {
        if (it.deletedAt) rows.push({ store, id: it.id, title: titleOf(it as never), deletedAt: it.deletedAt, type });
      }
    };
    add('questions', data.questions, (q: { title?: string; stem: string }) => q.title || q.stem.slice(0, 40), '题目');
    add('knowledge', data.knowledge, (k: { title: string }) => k.title, '知识点');
    add('reviews', data.reviews, (r: { questionId: string }) => data.questions.find((q) => q.id === r.questionId)?.title || '复习项', '复习项');
    add('notes', data.notes, (n: { title: string }) => n.title, '笔记');
    add('formulas', data.formulas, (f: { name: string }) => f.name, '公式卡');
    add('imageCards', data.imageCards, (c: { caption: string }) => c.caption || '图片解析卡', '图片解析卡');
    add('papers', data.papers, (p: { title: string }) => p.title, '套卷');
    add('tasks', data.tasks, (t: { title: string }) => t.title, '任务');
    return rows.sort((a, b) => b.deletedAt - a.deletedAt);
  }, [data]);

  const doExport = async () => {
    try {
      const backup = await exportBackup({ includeImages });
      // 防御：确认导出字符串不含 API Key（Key 不在 store 中；这里只做检查，不打印 Key）
      const json = backupToJson(backup);
      if (/"apiKey"\s*:|"api_key"\s*:/i.test(json)) {
        toast('warn', '导出内容中出现疑似 apiKey 字段，已阻止导出。请检查设置数据。');
        return;
      }
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = backupFilename();
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      toast('ok', `已导出完整备份（${Math.round(blob.size / 1024)} KB）${includeImages ? '，包含图片' : '，不含图片（可勾选包含图片）'}。`);
    } catch (e) {
      toast('danger', `导出失败：${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const pickRestoreFile = async (file: File | undefined) => {
    if (!file) return;
    setRestoreError('');
    setRestoreIssues([]);
    setRestoreResult('');
    try {
      const text = await file.text();
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch (e) {
        setRestoreIssues([{ path: '$', message: `不是合法 JSON：${e instanceof Error ? e.message : String(e)}`, fix: '请选择本应用导出的完整备份文件' }]);
        return;
      }
      const res = validateBackupFile(json);
      if (!res.ok) {
        setRestoreIssues(res.issues);
        setRestoreError('备份文件校验失败，未修改任何现有数据。');
        return;
      }
      const backup = json as BackupFile;
      const available = DATA_COLLECTIONS.filter((c) => backup.data[c] !== undefined);
      setRestorePreview({ backup, selected: available, mode: 'merge', fileName: file.name });
    } catch (e) {
      setRestoreError(`读取文件失败：${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const doRestore = async () => {
    if (!restorePreview) return;
    setRestoring(true);
    setRestoreError('');
    try {
      // 恢复前自动下载一份当前数据的备份，降低误操作风险（提示用户）
      const pre = await exportBackup({ includeImages: false });
      const blob = new Blob([backupToJson(pre)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = backupFilename().replace('.json', '-before-restore.json');
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);

      const result = await restoreBackup(restorePreview.backup, {
        collections: restorePreview.selected,
        mode: restorePreview.mode,
        overwriteProfile: restorePreview.selected.includes('profile'),
        overwriteSettings: restorePreview.selected.includes('settings'),
      });
      await reload();
      setRestoreResult(`恢复完成：${Object.entries(result.imported).map(([k, n]) => `${COLLECTION_LABEL[k as DataCollection] ?? k} ${n} 条`).join('，')}。`);
      setRestorePreview(null);
      toast('ok', '数据已恢复。恢复前的当前数据已自动下载为备份文件。');
    } catch (e) {
      setRestoreError(`恢复失败，现有数据未被替换：${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setRestoring(false);
    }
  };

  const clearAll = async () => {
    await reload();
    // 通过逐条软删除实现“清空测试数据”：可恢复，避免不可逆误删
    const stores: { store: string; items: { id: string; deletedAt?: number }[] }[] = [
      { store: 'questions', items: data.questions },
      { store: 'reviews', items: data.reviews },
      { store: 'tasks', items: data.tasks },
      { store: 'formulas', items: data.formulas },
      { store: 'notes', items: data.notes },
      { store: 'imageCards', items: data.imageCards },
      { store: 'knowledge', items: data.knowledge },
      { store: 'papers', items: data.papers },
    ];
    for (const s of stores) {
      for (const it of s.items) if (!it.deletedAt) await trash(s.store, it.id);
    }
    setConfirmClear(false);
    toast('ok', '已把题目、知识树、复习、任务、笔记、公式卡、图片解析卡、套卷移入回收站（作答与套卷记录保留）。可在回收站逐项恢复。');
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>数据管理与备份</h1>
          <p>
            所有学习数据保存在当前浏览器的 IndexedDB 中，不会自动上传。更换设备或清理浏览器数据前，请导出完整 JSON 备份。
            跨设备同步<strong>未实现</strong>；导出/恢复是当前的数据迁移方式。
          </p>
        </div>
      </div>

      {data.settings.lastBackupAt ? null : null}
      <div className="notice warn small" style={{ marginBottom: 14 }}>
        <strong>导入前备份提示：</strong>恢复备份会用文件内容覆盖或合并当前数据。本页在恢复前会自动下载一份当前数据的备份文件（不含图片），但仍建议你先手动导出一次完整备份。
      </div>

      <div className="grid grid-2 section">
        <div className="card stack-sm">
          <h2>导出完整备份</h2>
          <p className="small muted">
            导出内容：备考档案、知识树状态、题目、作答、错因、复习计划、笔记、任务、公式卡、图片解析卡、套卷与套卷记录、周复盘。不含 API Key。
          </p>
          <label className="check">
            <input type="checkbox" checked={includeImages} onChange={(e) => setIncludeImages(e.target.checked)} />
            同时导出图片（纸笔解答/拍照；文件会明显变大，取决于图片数量）
          </label>
          <div className="row">
            <button className="btn primary" onClick={doExport}>导出完整 JSON</button>
            <span className="small muted">格式：{'"format":"shujie.backup", "schemaVersion":1'}</span>
          </div>
          <p className="tiny muted mb0">API Key 不写入导出文件；导出文件只包含学习数据与设置（不含 Key）。</p>
        </div>

        <div className="card stack-sm">
          <h2>完整恢复 / 选择性导入</h2>
          <p className="small muted">选择本应用导出的完整备份 JSON。校验通过后先预览，再选择要导入的数据集合与模式；校验失败不会修改现有数据。</p>
          <label className="btn" style={{ alignSelf: 'flex-start' }}>
            选择备份文件
            <input type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={(e) => pickRestoreFile(e.target.files?.[0])} />
          </label>
          {restoreError ? <div className="notice danger small">{restoreError}</div> : null}
          {restoreIssues.length > 0 ? (
            <div className="notice danger small">
              <strong>校验问题（{restoreIssues.length}）：</strong>
              <ul>{restoreIssues.slice(0, 10).map((it, i) => <li key={i}><code>{it.path}</code>：{it.message}{it.fix ? `（${it.fix}）` : ''}</li>)}</ul>
            </div>
          ) : null}
          {restoreResult ? <div className="notice ok small">{restoreResult}</div> : null}
        </div>
      </div>

      <div className="card section stack-sm">
        <h2>浏览器存储</h2>
        <div className="row">
          <span className="badge info">已用：{usage.usage !== undefined ? (usage.usage / 1048576).toFixed(2) + ' MB' : '浏览器未提供'}</span>
          <span className="badge outline">配额：{usage.quota !== undefined ? (usage.quota / 1048576).toFixed(0) + ' MB' : '浏览器未提供'}</span>
        </div>
        <p className="small muted mb0">
          浏览器可能在存储紧张时清理数据（尤其是未授予“持久存储”权限时）。应用会在首次加载时尝试申请持久存储；仍建议定期导出备份。
          如果保存失败，页面右下角会出现提示，请先导出备份，再清理回收站或删除不再需要的图片。
        </p>
      </div>

      <div className="card section stack-sm">
        <h2>清空测试数据（软删除，可恢复）</h2>
        <p className="small muted">
          把题目、知识树、复习项、任务、公式卡、笔记、图片解析卡、套卷移入回收站；作答记录、套卷作答记录与图片保留。之后可以在回收站恢复，或从备份恢复。
          如果你想验证“导出后清空再导入能恢复”，请先导出完整备份（建议勾选包含图片），再执行清空。
        </p>
        <div className="row">
          <button className="btn danger" onClick={() => setConfirmClear(true)}>清空测试数据（软删除）</button>
        </div>
      </div>

      <div className="card section">
        <h2>回收站（{trashRows.length}）</h2>
        {trashRows.length === 0 ? (
          <p className="small muted mb0">回收站为空。删除的题目、知识点、复习项、任务、笔记、公式卡、图片解析卡、套卷会先进入这里，可恢复或永久删除。</p>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>类型</th><th>内容</th><th>删除时间</th><th>操作</th></tr></thead>
              <tbody>
                {trashRows.map((r) => (
                  <tr key={`${r.store}:${r.id}`}>
                    <td>{r.type}</td>
                    <td className="wrap-any">{r.title}</td>
                    <td className="nowrap small">{formatDateTime(r.deletedAt)}</td>
                    <td>
                      <div className="row">
                        <button
                          className="btn sm"
                          onClick={async () => {
                            await restore(r.store, r.id);
                            if (r.store === 'knowledge') {
                              // 恢复知识点时，把随之软删除的子知识点一并恢复
                              const children = data.knowledge.filter((k) => k.parentId === r.id && k.deletedAt);
                              for (const c of children) await restore('knowledge', c.id);
                            }
                            toast('ok', '已恢复。');
                          }}
                        >
                          恢复
                        </button>
                        <button className="btn sm danger" onClick={() => setConfirmHardDelete(r)}>永久删除</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {restorePreview ? (
        <Modal
          title={`恢复预览：${restorePreview.fileName}`}
          onClose={() => setRestorePreview(null)}
          wide
          footer={
            <>
              <button className="btn" onClick={() => setRestorePreview(null)} disabled={restoring}>取消</button>
              <button className="btn primary" onClick={doRestore} disabled={restoring || restorePreview.selected.length === 0}>
                {restoring ? '正在恢复…' : '确认恢复（会先自动下载当前备份）'}
              </button>
            </>
          }
        >
          <div className="stack">
            <div className="small muted">
              导出时间：{restorePreview.backup.exportedAt} ｜ 格式版本：{restorePreview.backup.schemaVersion} ｜ 包含图片：{restorePreview.backup.includesImages ? '是' : '否'}
            </div>
            <div className="field">
              <span className="field-label">恢复模式</span>
              <div className="check-list">
                <label className="check"><input type="radio" name="restore-mode" checked={restorePreview.mode === 'merge'} onChange={() => setRestorePreview({ ...restorePreview, mode: 'merge' })} />合并：按 id 覆盖同 id 记录，保留本地其他记录</label>
                <label className="check"><input type="radio" name="restore-mode" checked={restorePreview.mode === 'replace'} onChange={() => setRestorePreview({ ...restorePreview, mode: 'replace' })} />替换：清空所选集合后再导入（谨慎）</label>
              </div>
            </div>
            <div className="field">
              <span className="field-label">选择要导入的数据集合</span>
              <div className="check-list">
                {DATA_COLLECTIONS.map((col) => {
                  const present = restorePreview.backup.data[col] !== undefined;
                  const count = present ? (Array.isArray(restorePreview.backup.data[col]) ? (restorePreview.backup.data[col] as unknown[]).length : 1) : 0;
                  return (
                    <label key={col} className="check" title={present ? undefined : '备份文件中没有该集合'}>
                      <input
                        type="checkbox"
                        disabled={!present}
                        checked={restorePreview.selected.includes(col)}
                        onChange={(e) => setRestorePreview({
                          ...restorePreview,
                          selected: e.target.checked ? [...restorePreview.selected, col] : restorePreview.selected.filter((c) => c !== col),
                        })}
                      />
                      {COLLECTION_LABEL[col]}（{present ? count : '备份中无'}）
                    </label>
                  );
                })}
              </div>
              <span className="field-hint">“替换”只影响上面勾选的集合；未勾选的集合保持不变。API Key 永远不会被导入。</span>
            </div>
            <div className="notice warn small">
              导入前请确认：恢复操作会修改本地数据。页面会自动下载一份当前备份（不含图片）；如你担心风险，请先取消并手动导出完整备份（含图片）后再恢复。
            </div>
          </div>
        </Modal>
      ) : null}

      {confirmClear ? (
        <ConfirmDialog
          title="确认清空测试数据"
          message={'将把题目、知识树、复习项、任务、公式卡、笔记、图片解析卡、套卷移入回收站（软删除）。\n\n作答记录、套卷作答记录与图片不会被删除。\n\n建议先导出完整备份。清空后可在回收站恢复，或通过备份恢复。'}
          confirmLabel="确认清空"
          danger
          onCancel={() => setConfirmClear(false)}
          onConfirm={clearAll}
        />
      ) : null}

      {confirmHardDelete ? (
        <ConfirmDialog
          title="永久删除"
          message={`确定永久删除“${confirmHardDelete.title}”吗？此操作不可撤销，也不会进入回收站。`}
          confirmLabel="永久删除"
          danger
          onCancel={() => setConfirmHardDelete(null)}
          onConfirm={async () => {
            await hardDelete(confirmHardDelete.store, confirmHardDelete.id);
            if (confirmHardDelete.store === 'imageCards') {
              // 永久删除解析卡时，同时删除仅被该卡引用的图片（其他卡仍引用的图片保留）
              const card = data.imageCards.find((c) => c.id === confirmHardDelete.id);
              if (card && !data.imageCards.some((c) => c.id !== card.id && c.imageId === card.imageId && !c.deletedAt)) {
                await hardDelete('images', card.imageId);
              }
            }
            setConfirmHardDelete(null);
            toast('ok', '已永久删除。');
          }}
        />
      ) : null}
    </div>
  );
}
