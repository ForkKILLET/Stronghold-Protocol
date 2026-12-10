import { useRef, useState } from '../../vendor/hooks.module.js';
import { html, Button, MicroLabel, Modal } from './components.js';
import { useStore } from '../store.js';
import { t } from '../../../shared/i18n.js';
import { LOCAL_GROUPS, LOCAL_SETTINGS_MAX, makeLocalSettingsBackup, parseLocalSettingsBackup, restoreLocalSettings } from './localSettingsBackup.js';
import { accountPreferenceStatus } from './accountPreferences.js';
import { profileStore } from './profile.js';

export function downloadSettingsFile(blob, name) {
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function SettingsDataManagement() {
  const input = useRef(null);
  const [backup, setBackup] = useState(null);
  const [selected, setSelected] = useState([]);
  const [reset, setReset] = useState(false);
  const [error, setError] = useState('');
  const blocked = useStore(s => !!s.room || !!s.match.public && !s.match.result);
  const account = useStore(s => s.enabled && !!s.user, Object.is, profileStore);
  const status = useStore(s => s.status, Object.is, accountPreferenceStatus);
  const preview = (next, resetting) => {
    setBackup(next); setSelected(Object.keys(next.groups)); setReset(resetting); setError('');
  };
  const load = async e => {
    const file = e.currentTarget.files[0]; e.currentTarget.value = '';
    if (!file) return;
    try {
      if (file.size > LOCAL_SETTINGS_MAX) throw new Error();
      preview(parseLocalSettingsBackup(await file.text()), false);
    } catch { setError(t('无法读取设置文件，请选择有效的设置备份 JSON。')); }
  };
  const save = () => {
    try {
      downloadSettingsFile(new Blob([JSON.stringify(makeLocalSettingsBackup(localStorage), null, 2)], { type:'application/json' }),
        'stronghold-settings-' + new Date().toISOString().slice(0,10) + '.json');
      setError('');
    } catch { setError(t('读取本地设置失败。')); }
  };
  const restore = () => {
    if (blocked || !backup || !selected.length) return;
    try { restoreLocalSettings(localStorage, backup, selected); location.reload(); }
    catch { setError(t('写入本地设置失败，请检查浏览器存储。')); setBackup(null); }
  };
  return html`<section class="set-list" data-testid="settings-data-management">
    <div class="set-keys__head"><span class="set-row__label">${t('本地设置管理')}<${MicroLabel}>LOCAL SETTINGS<//></span></div>
    <p class="set-hint">${t('备份声音、界面、快捷键、房间配置等设备设置，可在其他浏览器或游戏入口导入。主题包、素材包及自定义背景和音乐文件单独管理。')}</p>
    <div class="theme-page__actions">
      <${Button} variant="secondary" size="sm" data-testid="local-settings-export" onClick=${save}>${t('导出设置')}<//>
      <${Button} variant="secondary" size="sm" disabled=${blocked} data-testid="local-settings-import" onClick=${() => input.current?.click()}>${t('导入设置')}<//>
      <${Button} variant="danger" size="sm" disabled=${blocked} data-testid="local-settings-reset" onClick=${() => preview(makeLocalSettingsBackup(null, true), true)}>${t('恢复默认设置')}<//>
    </div>
    <input ref=${input} type="file" accept=".json,application/json" hidden data-testid="local-settings-file" onChange=${load} />
    ${blocked ? html`<p class="set-hint">${t('请返回大厅后导入设置或恢复默认设置。')}</p>` : null}
    ${error ? html`<p class="set-keys__note is-warn" role="alert">${error}</p>` : null}
    <div class="set-keys__head"><span class="set-row__label">${t('账号配置同步')}<${MicroLabel}>ACCOUNT SYNC<//></span>
      <span class="set-hint" role="status" data-testid="account-preference-status">${account ? status === 'synced' ? t('已同步') : status === 'offline' ? t('暂未同步，将自动重试') : t('正在同步') : t('账号存储不可用')}</span></div>
    <p class="set-hint">${t('干员调配、持有、自选编队（盟约期）、皮肤、名片和记牌器收藏随博士档案保存；在另一入口恢复同一档案即可同步。')}</p>
    <${Modal} open=${!!backup} onClose=${() => setBackup(null)} title=${reset ? t('恢复默认设置') : t('导入设置')} micro="LOCAL SETTINGS" utility=${true} class="settings-backup-dialog" width="min(440px, calc(100vw - 32px))"
      actions=${html`<${Button} variant="secondary" onClick=${() => setBackup(null)}>${t('取消')}<//><${Button} variant=${reset ? 'danger' : 'primary'} disabled=${blocked || !selected.length} data-testid="local-settings-confirm" onClick=${restore}>${t('确认并刷新')}<//>`}>
      <p class="set-hint">${t('选择需要覆盖的设置分类。其他分类、账号配置及已下载素材不受影响。应用后将刷新页面。')}</p>
      <div class="set-list">${LOCAL_GROUPS.filter(g => backup?.groups[g.id]).map(g => html`<label key=${g.id} class="set-row">
        <span class="set-row__label">${t(g.label)}</span><input data-backup-group=${g.id} type="checkbox" checked=${selected.includes(g.id)}
          onChange=${e => setSelected(e.currentTarget.checked ? [...selected, g.id] : selected.filter(id => id !== g.id))} /></label>`)}</div>
    <//>
  </section>`;
}
