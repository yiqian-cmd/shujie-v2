import React, { useEffect, useState } from 'react';
import { AppProvider, useApp } from './state/store';
import { RouterProvider, useRouter, routeKey, type Route } from './state/router';
import { Toasts } from './components/Toasts';
import { Onboarding } from './pages/Onboarding';
import { Home } from './pages/Home';
import { Knowledge } from './pages/Knowledge';
import { Practice } from './pages/Practice';
import { Review } from './pages/Review';
import { Formulas } from './pages/Formulas';
import { History } from './pages/History';
import { Notes } from './pages/Notes';
import { Photos } from './pages/Photos';
import { ImportPage } from './pages/Import';
import { AiSettings } from './pages/AiSettings';
import { Papers } from './pages/Papers';
import { Stats } from './pages/Stats';
import { DataManage } from './pages/Data';
import { SettingsPage } from './pages/SettingsPage';
import { Help } from './pages/Help';

interface NavItem {
  route: Route['name'];
  label: string;
  ico: string;
  title: string;
}

const PRIMARY_NAV: NavItem[] = [
  { route: 'home', label: '今日计划', ico: '◎', title: '今日学习工作台' },
  { route: 'review', label: '复习', ico: '↻', title: '复习队列' },
  { route: 'practice', label: '做题', ico: '✎', title: '做题工作台' },
  { route: 'photos', label: '拍照解析', ico: '▣', title: '拍照解析：卡点·知识点·题目归纳' },
];

const SECONDARY_NAV: NavItem[] = [
  { route: 'knowledge', label: '知识树 · 基础篇教材', ico: '⌘', title: '知识树与基础篇教材' },
  { route: 'stats', label: '统计与周复盘', ico: '▤', title: '统计与周复盘' },
  { route: 'formulas', label: '公式回忆', ico: 'ƒ', title: '公式与定理主动回忆' },
  { route: 'history', label: '历史作答', ico: '≡', title: '历史作答' },
  { route: 'notes', label: '笔记', ico: '✎', title: '笔记与搜索' },
  { route: 'import', label: '题库与导入', ico: '⇩', title: '题库与导入' },
  { route: 'papers', label: '真题与套卷', ico: '▢', title: '真题与套卷' },
  { route: 'ai', label: 'AI 设置', ico: '✦', title: 'AI 设置' },
  { route: 'data', label: '数据管理', ico: '⛁', title: '数据管理与备份' },
  { route: 'settings', label: '计划与档案', ico: '⚙', title: '计划与档案' },
  { route: 'help', label: '说明与验收', ico: '?', title: '使用说明与验收对照' },
];

const MOBILE_NAV: NavItem[] = [
  { route: 'home', label: '今日计划', ico: '◎', title: '今日计划' },
  { route: 'review', label: '复习', ico: '↻', title: '复习' },
  { route: 'practice', label: '做题', ico: '✎', title: '做题' },
  { route: 'photos', label: '拍照', ico: '▣', title: '拍照解析' },
];

function applyTheme(theme: 'light' | 'dark') {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem('shujie.theme', theme);
  } catch {
    /* ignore */
  }
}

function currentTheme(): 'light' | 'dark' {
  const t = document.documentElement.dataset.theme;
  if (t === 'dark' || t === 'light') return t;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function Shell() {
  const { ready, error, data, storageWarning, dbBlocked } = useApp();
  const { route, navigate } = useRouter();
  const [theme, setTheme] = useState<'light' | 'dark'>(() => currentTheme());
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    if (!document.documentElement.dataset.theme) applyTheme(theme);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (error) {
    return (
      <div className="card" style={{ maxWidth: 640, margin: '48px auto' }}>
        <h1>无法打开本地数据库</h1>
        <p>浏览器可能禁用了 IndexedDB，或处于某些隐私模式。请使用普通浏览器窗口并允许本地存储后重试。</p>
        <pre className="scroll-x" style={{ whiteSpace: 'pre-wrap' }}>{error}</pre>
      </div>
    );
  }

  if (!ready) {
    return <LoadingSplash blocked={dbBlocked} />;
  }

  if (!data.profile) {
    return (
      <>
        <main className="main" style={{ margin: '0 auto' }}>
          <Onboarding />
        </main>
        <Toasts />
      </>
    );
  }

  const renderPage = () => {
    switch (route.name) {
      case 'home': return <Home />;
      case 'knowledge': return <Knowledge initialTab={route.tab} />;
      case 'practice': return <Practice />;
      case 'review': return <Review />;
      case 'formulas': return <Formulas />;
      case 'history': return <History />;
      case 'notes': return <Notes />;
      case 'photos': return <Photos />;
      case 'import': return <ImportPage initialTab={route.tab} />;
      case 'ai': return <AiSettings />;
      case 'papers': return <Papers />;
      case 'stats': return <Stats />;
      case 'data': return <DataManage />;
      case 'settings': return <SettingsPage />;
      case 'help': return <Help />;
      default: return <Home />;
    }
  };

  const isActive = (name: Route['name']) => {
    if (name === 'practice' && route.name === 'practice') return true;
    return route.name === name;
  };

  const go = (name: Route['name']) => {
    if (name === 'practice') {
      const last = data.settings.lastPracticeQuestionId;
      const exists = last && data.questions.some((q) => q.id === last && !q.deletedAt);
      navigate({ name: 'practice', questionId: exists ? last : 'demo-gs-indef-1', mode: exists ? 'retry' : 'first' });
    }
    else navigate({ name } as Route);
    setMoreOpen(false);
  };

  const secondaryActive = SECONDARY_NAV.some((n) => isActive(n.route));

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="主导航">
        <a className="brand" href="#/home" onClick={(e) => { e.preventDefault(); navigate({ name: 'home' }); }}>
          <span className="brand-mark" aria-hidden="true">数</span>
          <span>
            <span className="brand-name">数阶</span>
            <span className="brand-sub" style={{ display: 'block' }}>数学一备考工作台</span>
          </span>
        </a>
        <nav aria-label="学习导航">
          <ul className="nav-list">
            {PRIMARY_NAV.map((item) => (
              <li key={item.route}>
                <a
                  className="nav-item"
                  href={`#/${item.route}`}
                  aria-current={isActive(item.route) ? 'page' : undefined}
                  onClick={(e) => { e.preventDefault(); go(item.route); }}
                >
                  <span className="nav-ico" aria-hidden="true">{item.ico}</span>
                  <span>{item.label}</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <button
          className="nav-item"
          onClick={() => setMoreOpen(true)}
          style={{ marginTop: 6 }}
          aria-haspopup="dialog"
        >
          <span className="nav-ico" aria-hidden="true">⋯</span>
          <span>更多功能{secondaryActive ? ' · 当前页面' : ''}</span>
        </button>
        <div className="sidebar-foot">
          <button
            className="btn sm"
            onClick={() => {
              const next = theme === 'dark' ? 'light' : 'dark';
              setTheme(next);
              applyTheme(next);
            }}
          >
            {theme === 'dark' ? '切换到浅色' : '切换到深色'}
          </button>
          <span className="tiny muted">数据仅保存在本机浏览器</span>
        </div>
      </aside>

      <main className="main">
        <div className="mobile-top">
          <a className="brand" href="#/home" onClick={(e) => { e.preventDefault(); navigate({ name: 'home' }); }} style={{ padding: 0 }}>
            <span className="brand-mark" aria-hidden="true" style={{ width: 32, height: 32, flexBasis: 32, fontSize: '0.9rem' }}>数</span>
            <span className="brand-name">数阶 · 数学一</span>
          </a>
          <button
            className="btn sm"
            onClick={() => {
              const next = theme === 'dark' ? 'light' : 'dark';
              setTheme(next);
              applyTheme(next);
            }}
          >
            {theme === 'dark' ? '浅色' : '深色'}
          </button>
        </div>
        {storageWarning ? <div className="notice danger" role="alert" style={{ marginBottom: 12 }}>{storageWarning}</div> : null}
        <React.Fragment key={routeKey(route)}>{renderPage()}</React.Fragment>
      </main>

      <nav className="bottom-nav" aria-label="手机主导航">
        {MOBILE_NAV.map((item) => (
          <a
            key={item.route}
            className="nav-item"
            href={`#/${item.route}`}
            aria-current={isActive(item.route) ? 'page' : undefined}
            onClick={(e) => { e.preventDefault(); go(item.route); }}
          >
            <span className="nav-ico" aria-hidden="true">{item.ico}</span>
            <span>{item.label}</span>
          </a>
        ))}
        <button className="nav-item" onClick={() => setMoreOpen(true)} aria-label="更多功能">
          <span className="nav-ico" aria-hidden="true">⋯</span>
          <span>更多</span>
        </button>
      </nav>

      {moreOpen ? (
        <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setMoreOpen(false); }}>
          <div className="modal" role="dialog" aria-modal="true" aria-label="更多功能">
            <div className="modal-head">
              <h2>更多功能</h2>
              <button className="btn sm ghost" onClick={() => setMoreOpen(false)}>关闭</button>
            </div>
            <div className="stack-sm">
              {SECONDARY_NAV.map((item) => (
                <a
                  key={item.route}
                  className="nav-item"
                  href={`#/${item.route}`}
                  aria-current={isActive(item.route) ? 'page' : undefined}
                  onClick={(e) => { e.preventDefault(); go(item.route); }}
                >
                  <span className="nav-ico" aria-hidden="true">{item.ico}</span>
                  <span>{item.label}</span>
                </a>
              ))}
              <button
                className="nav-item"
                onClick={() => {
                  const next = theme === 'dark' ? 'light' : 'dark';
                  setTheme(next);
                  applyTheme(next);
                }}
              >
                <span className="nav-ico" aria-hidden="true">◐</span>
                <span>{theme === 'dark' ? '切换到浅色主题' : '切换到深色主题'}</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <Toasts />
    </div>
  );
}

function LoadingSplash({ blocked }: { blocked: 'blocked' | 'blocking' | null }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 4500);
    return () => clearTimeout(t);
  }, []);

  if (!blocked && !slow) {
    return (
      <div className="card" style={{ maxWidth: 520, margin: '48px auto' }}>
        <h1>数阶 · 数学一备考工作台</h1>
        <p className="muted mb0">正在加载本地学习数据…</p>
      </div>
    );
  }

  return (
    <div className="card stack" style={{ maxWidth: 640, margin: '48px auto' }}>
      <h1 className="mb0">正在加载本地学习数据…</h1>
      {blocked === 'blocked' || slow ? (
        <div className="notice warn">
          <strong>加载时间较长，通常是浏览器在等待另一个标签页释放旧版数据库。</strong>
          <div className="small mt8">
            遇到这种情况，请按顺序尝试：
          </div>
          <ol className="small mt8">
            <li>关闭本应用的所有其它标签页（尤其是升级前就打开的旧标签页），或把它们刷新一次；</li>
            <li>回到本页点击“重新加载”；</li>
            <li>仍然卡住时，关闭整个浏览器窗口再重新打开 https://yiqian-cmd.github.io/shujie-v2/ （数据保存在本机 IndexedDB，不会因为刷新而丢失）。</li>
          </ol>
          <div className="row mt8">
            <button className="btn primary sm" onClick={() => window.location.reload()}>重新加载</button>
            <button className="btn sm" onClick={() => window.open(window.location.href, '_blank', 'noopener')}>在新标签页打开</button>
          </div>
          <div className="tiny muted mt8">
            说明：本版本把数据库从 v1 升级到 v2（新增教材索引与教材定位对话两张表）。浏览器不允许在两个已打开的标签页之间自动关闭旧连接，
            所以旧标签页还开着时，新标签页会一直等待。关闭旧标签页即可完成升级，原有学习数据会保留。
          </div>
        </div>
      ) : (
        <p className="muted mb0">正在加载本地学习数据…</p>
      )}
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <RouterProvider>
        <Shell />
      </RouterProvider>
    </AppProvider>
  );
}
