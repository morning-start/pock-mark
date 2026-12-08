/**
 * UI strings. Two locales for now; the type makes a missing translation a
 * compile error and a test checks every placeholder survives.
 *
 * Keys are flat and dot-separated so the test can diff two dictionaries
 * mechanically. `{name}` markers are substituted by {@link translate}.
 */

export const zhCN = {
  'common.loading': '加载中…',
  'common.cancel': '取消',
  'common.save': '保存',
  'common.undo': '撤销',
  'common.delete': '删除',
  'common.retry': '重试',

  'manager.title': 'Pockmark',
  'manager.search.placeholder': '搜索标题或网址…',
  'manager.search.label': '搜索书签',
  'manager.count': '{count} 个书签',
  'manager.selection.count': '已选 {count} 项',
  'manager.selection.clear': '取消选择',
  'manager.loading': '正在读取书签…',
  'manager.error': '读取书签失败：{message}',
  'manager.select': '选择 {title}',
  'manager.undo': '撤销',
  'manager.toast.deleted': '删除 {count} 项 · {applied} 项',
  'manager.toast.undone': '已撤销上一步',
  'manager.empty': '没有匹配的书签',
  'manager.emptyHint': '换个关键词，或者先导入一份书签。',
  'manager.search.clear': '清空搜索',
  'manager.ready': '就绪',
  'manager.lastSync': '上次同步 {time}',
  'manager.unnamedFolder': '未命名文件夹',

  'import.title': '导入书签',
  'import.subtitle': '从别的浏览器搬家。先看清楚，再决定写哪些。',
  'import.back': '返回管理器',
  'import.chooseFile': '选择文件',
  'import.dropHint': '把导出的 bookmarks.html 拖到这里，或粘贴下面的内容',
  'import.pasteLabel': '粘贴 HTML',
  'import.openManager': '打开管理器',
  'import.file.label': '选择导出的书签文件（bookmarks.html）',
  'import.paste.placeholder': '或者直接把书签 HTML 粘贴到这里',
  'import.pasted': '粘贴的内容',
  'import.summary': '共 {total} 条书签 · 已选 {selected}',
  'import.conflicts': '重复 {total}（同夹 {same} · 异夹 {other} · 标题不同 {title}），默认跳过',
  'import.preserveStructure': '保留文件中的文件夹结构',
  'import.target': '导入到',
  'import.action.import': '导入选中的 {count} 条',
  'import.action.importing': '导入中…',
  'import.done': '已导入 {bookmarks} 条书签（{folders} 个文件夹），跳过 {skipped} 条。',
  'import.cancelled': '已取消，未写入任何书签。',
  'import.nothingSelected': '没有选中任何书签，未写入。',
  'import.empty': '这个文件里没有解析到书签。',
  'import.noTarget': '请先选择导入到哪个文件夹。',
  'import.rows.empty': '没有可导入的条目',
  'import.badge.sameFolder': '已存在·同夹',
  'import.badge.otherFolder': '已存在·异夹',
  'import.badge.titleDiffers': '标题不同',
  'import.badge.tooltip': '与现有书签重复：{title}（{folder}）',
  'import.folder.top': '顶层',

  'settings.title': '同步设置',
  'settings.backToManager': '返回管理器',
  'settings.url': 'WebDAV 地址',
  'settings.username': '账号',
  'settings.password': '密码 / 应用密码',
  'settings.interval': '自动同步',
  'settings.interval.off': '关闭',
  'settings.interval.every': '每 {minutes} 分钟',
  'settings.interval.minutes': '{minutes} 分',
  'settings.interval.hours': '{hours} 小时',
  'settings.section.sync': '同步',
  'settings.subtitle': '把书签同步到你自己的 WebDAV，或者让 AI 帮忙整理。',
  'settings.action.save': '保存',
  'settings.action.saving': '保存中…',
  'settings.action.test': '连接测试',
  'settings.action.sync': '立即同步',
  'settings.action.syncing': '同步中…',
  'settings.status.saved': '已保存，自动同步关闭',
  'settings.status.savedWithInterval': '已保存，每 {minutes} 分钟自动同步',
  'settings.status.testOk': '连接成功，目录可写。',
  'settings.status.noop': '已是最新，无需同步。',
  'settings.status.pushed': '已上传本地书签。',
  'settings.status.pulled': '已从远端拉取 {count} 项变更。',
  'settings.status.conflict': '本地与远端都改过，请选择保留哪一边。',
  'settings.status.keptLocal': '已保留本地版本并覆盖远端。',
  'settings.status.keptRemote': '已保留远端版本，拉取 {count} 项。',
  'settings.conflict.title': '本地与远端都改过',
  'settings.conflict.body': '本地 {local} 项变更，远端 {remote} 项变更。请选择保留哪一边，另一边会被覆盖。',
  'settings.conflict.keepLocal': '保留本地',
  'settings.conflict.keepRemote': '保留远端',
  'settings.note': '密码只保存在本机扩展存储里，不参与同步、不写进日志。',
  'settings.error.permission': '未授权访问 {origin}，同步无法进行',
  'settings.error.background': '后台没有响应',
  'settings.error.notConfigured': '尚未配置 WebDAV 地址',
  'settings.error.invalidConfig': '配置无效',

  'manager.all': '全部书签',
  'manager.view.list': '列表模式',
  'manager.view.grid': '导航模式',
  'manager.theme': '切换外观',
  'manager.bookmarkCount': '{count} 个书签',
  'manager.selectedCount': '{count} 已选',
  'manager.selectAll': '全选',
  'manager.newFolder': '新建文件夹',
  'manager.newFolderPlaceholder': '文件夹名称',
  'time.now': '刚刚',
  'time.minute': '{count} 分钟前',
  'time.hour': '{count} 小时前',
  'time.day': '{count} 天前',
  'time.week': '{count} 周前',
  'time.month': '{count} 个月前',
  'time.year': '{count} 年前',
  'manager.folders': '文件夹',
  'manager.suggest': '整理建议',
  'manager.suggest.busy': '正在请求建议…',

  'agent.panel.title': '整理建议',
  'agent.panel.subtitle': '已发送 {sent} 条，共 {total} 条待整理',
  'agent.panel.rejected': '{count} 条建议被丢弃',
  'agent.panel.empty': '模型没有给出可用的建议。',
  'agent.panel.apply': '应用选中的 {count} 条',
  'agent.panel.done': '已整理 {count} 条书签。',
  'agent.error.notConfigured': '还没有配置 AI 服务，请先在设置页填写接口地址与密钥',
  'agent.error.permission': '未授权访问 {origin}，无法请求建议',

  'settings.agent.title': 'AI 整理',
  'settings.agent.baseUrl': '接口地址',
  'settings.agent.apiKey': '密钥',
  'settings.agent.model': '模型',
  'settings.agent.note': '密钥只保存在本机，随请求发送到上面的地址，不进日志。',
  'settings.agent.saved': 'AI 配置已保存',

  'popup.bookmarks': '书签',
  'popup.folders': '文件夹',
  'popup.error': '无法读取书签：{message}',
  'popup.loading': '正在读取书签…',
  'popup.footer': '管理器界面与同步正在开发中。',
} as const;

export type MessageKey = keyof typeof zhCN;
export type Dictionary = Record<MessageKey, string>;

export const en: Dictionary = {
  'common.loading': 'Loading…',
  'common.cancel': 'Cancel',
  'common.save': 'Save',
  'common.undo': 'Undo',
  'common.delete': 'Delete',
  'common.retry': 'Retry',

  'manager.title': 'Pockmark',
  'manager.search.placeholder': 'Search titles or URLs…',
  'manager.search.label': 'Search bookmarks',
  'manager.count': '{count} bookmarks',
  'manager.selection.count': '{count} selected',
  'manager.selection.clear': 'Clear selection',
  'manager.loading': 'Loading bookmarks…',
  'manager.error': 'Could not read bookmarks: {message}',
  'manager.select': 'Select {title}',
  'manager.undo': 'Undo',
  'manager.toast.deleted': 'Deleted {count} · {applied} applied',
  'manager.toast.undone': 'Undid the last change',
  'manager.empty': 'No matching bookmarks',
  'manager.emptyHint': 'Try another keyword, or import a bookmarks file first.',
  'manager.search.clear': 'Clear search',
  'manager.ready': 'Ready',
  'manager.lastSync': 'Last sync {time}',
  'manager.unnamedFolder': 'Untitled folder',

  'import.title': 'Import bookmarks',
  'import.subtitle': 'Move in from another browser. Review first, write only what you pick.',
  'import.back': 'Back to manager',
  'import.chooseFile': 'Choose file',
  'import.dropHint': 'Drop an exported bookmarks.html here, or paste it below',
  'import.pasteLabel': 'Paste HTML',
  'import.openManager': 'Open manager',
  'import.file.label': 'Choose an exported bookmarks file (bookmarks.html)',
  'import.paste.placeholder': 'Or paste the bookmarks HTML here',
  'import.pasted': 'Pasted content',
  'import.summary': '{total} bookmarks · {selected} selected',
  'import.conflicts': '{total} duplicates ({same} same folder · {other} elsewhere · {title} renamed), skipped by default',
  'import.preserveStructure': 'Keep the folder structure from the file',
  'import.target': 'Import into',
  'import.action.import': 'Import {count} selected',
  'import.action.importing': 'Importing…',
  'import.done': 'Imported {bookmarks} bookmarks ({folders} folders), skipped {skipped}.',
  'import.cancelled': 'Cancelled. Nothing was written.',
  'import.nothingSelected': 'Nothing selected, nothing written.',
  'import.empty': 'No bookmarks were found in that file.',
  'import.noTarget': 'Choose a target folder first.',
  'import.rows.empty': 'Nothing to import',
  'import.badge.sameFolder': 'Exists · same folder',
  'import.badge.otherFolder': 'Exists · elsewhere',
  'import.badge.titleDiffers': 'Title differs',
  'import.badge.tooltip': 'Already exists: {title} ({folder})',
  'import.folder.top': 'top level',

  'settings.title': 'Sync settings',
  'settings.backToManager': 'Back to manager',
  'settings.url': 'WebDAV URL',
  'settings.username': 'Username',
  'settings.password': 'Password / app password',
  'settings.interval': 'Automatic sync',
  'settings.interval.off': 'Off',
  'settings.interval.every': 'Every {minutes} minutes',
  'settings.interval.minutes': '{minutes} min',
  'settings.interval.hours': '{hours} h',
  'settings.section.sync': 'Sync',
  'settings.subtitle': 'Sync bookmarks to your own WebDAV, or let a model tidy them up.',
  'settings.action.save': 'Save',
  'settings.action.saving': 'Saving…',
  'settings.action.test': 'Test connection',
  'settings.action.sync': 'Sync now',
  'settings.action.syncing': 'Syncing…',
  'settings.status.saved': 'Saved. Automatic sync is off.',
  'settings.status.savedWithInterval': 'Saved. Syncing every {minutes} minutes.',
  'settings.status.testOk': 'Connected, the folder is writable.',
  'settings.status.noop': 'Already up to date.',
  'settings.status.pushed': 'Uploaded local bookmarks.',
  'settings.status.pulled': 'Pulled {count} changes from the server.',
  'settings.status.conflict': 'Both sides changed. Choose which one to keep.',
  'settings.status.keptLocal': 'Kept the local version and overwrote the server.',
  'settings.status.keptRemote': 'Kept the server version, pulled {count} changes.',
  'settings.conflict.title': 'Both sides changed',
  'settings.conflict.body': 'Local has {local} changes and the server has {remote}. Choose which side to keep; the other is overwritten.',
  'settings.conflict.keepLocal': 'Keep local',
  'settings.conflict.keepRemote': 'Keep server',
  'settings.note': 'The password stays in this browser\'s extension storage; it is never synced or logged.',
  'settings.error.permission': 'Access to {origin} was not granted, so sync cannot run',
  'settings.error.background': 'The background worker did not answer',
  'settings.error.notConfigured': 'No WebDAV URL configured yet',
  'settings.error.invalidConfig': 'The configuration is not valid',

  'manager.all': 'All bookmarks',
  'manager.view.list': 'List',
  'manager.view.grid': 'Grid',
  'manager.theme': 'Toggle appearance',
  'manager.bookmarkCount': '{count} bookmarks',
  'manager.selectedCount': '{count} selected',
  'manager.selectAll': 'Select all',
  'manager.newFolder': 'New folder',
  'manager.newFolderPlaceholder': 'Folder name',
  'time.now': 'just now',
  'time.minute': '{count}m ago',
  'time.hour': '{count}h ago',
  'time.day': '{count}d ago',
  'time.week': '{count}w ago',
  'time.month': '{count}mo ago',
  'time.year': '{count}y ago',
  'manager.folders': 'FOLDERS',
  'manager.suggest': 'Suggest tidy-up',
  'manager.suggest.busy': 'Asking the model…',

  'agent.panel.title': 'Tidy-up suggestions',
  'agent.panel.subtitle': 'Sent {sent} of {total} bookmarks',
  'agent.panel.rejected': '{count} suggestion(s) discarded',
  'agent.panel.empty': 'The model returned nothing usable.',
  'agent.panel.apply': 'Apply {count} selected',
  'agent.panel.done': 'Tidied up {count} bookmarks.',
  'agent.error.notConfigured': 'No AI service configured yet. Add an endpoint and key in settings.',
  'agent.error.permission': 'Access to {origin} was not granted, so suggestions cannot be requested',

  'settings.agent.title': 'AI tidy-up',
  'settings.agent.baseUrl': 'Endpoint URL',
  'settings.agent.apiKey': 'API key',
  'settings.agent.model': 'Model',
  'settings.agent.note': 'The key stays on this machine and is sent only to the endpoint above; it is never logged.',
  'settings.agent.saved': 'AI settings saved',

  'popup.bookmarks': 'Bookmarks',
  'popup.folders': 'Folders',
  'popup.error': 'Could not read bookmarks: {message}',
  'popup.loading': 'Loading bookmarks…',
  'popup.footer': 'The manager and sync are still being built.',
};

export const DICTIONARIES = { 'zh-CN': zhCN as Dictionary, en } as const;
export type Locale = keyof typeof DICTIONARIES;

export function isMessageKey(value: string): value is MessageKey {
  return value in zhCN;
}

export function isLocale(value: unknown): value is Locale {
  return value === 'zh-CN' || value === 'en';
}

/** Maps a browser UI language onto one of ours; everything unknown falls back to English. */
export function resolveLocale(language: string | undefined): Locale {
  if (!language) return 'zh-CN';
  const lower = language.toLowerCase();
  if (lower.startsWith('zh')) return 'zh-CN';
  return 'en';
}

export class MissingMessageError extends Error {
  constructor(key: string, locale: Locale) {
    super(`missing message "${key}" for locale "${locale}"`);
    this.name = 'MissingMessageError';
  }
}

/** Replaces `{name}` markers; a marker with no value is left visible rather than silently dropped. */
export function translate(locale: Locale, key: MessageKey, params: Record<string, string | number> = {}): string {
  const table = DICTIONARIES[locale] ?? DICTIONARIES['zh-CN'];
  const template = table[key];
  if (template === undefined) throw new MissingMessageError(key, locale);
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}