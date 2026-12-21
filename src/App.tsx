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
  { route: 'home', label: '今日', ico: '◎', title: '今日学习工作台' },
  { route: 'knowledge', label: '知识树', ico: '⌘', title: '知识树' },
  { route: 'practice', label: '做题', ico: '✎', title: '做题工作台' },
  { route: 'review', label: '复习', ico: '↻', title: '复习队列' },
  { route: 'photos', label: '拍照解析', ico: '▣', title: '拍照解析：卡点·知识点·题目归纳' },
  { route: 'stats', label: '统计', ico: '▤', title: '统计与周复盘' },
];

const SECONDARY_NAV: NavItem[] = [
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
  { route: 'home', label: '今日', ico: '◎', title: '今日' },
  { route: 'knowledge', label: '知识树', ico: '⌘', title: '知识树' },
  { route: 'practice', label: '做题', ico: '✎', title: '做题' },
  { route: 'review', label: '复习', ico: '↻', title: '复习' },
  { route: 'photos', label: '拍照', ico: '▣', title: '拍照解析' },
  { route: 'stats', label: '统计', ico: '▤', title: '统计' },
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
  const { ready, error, data, storageWarning } = useApp();
  const { route, navigate } = useRouter();
  const [theme, setTheme] = useState<'light' | 'dark'>(() => currentTheme());
  const [mobileMore, setMobileMore] = useState(false);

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
    return (
      <div className="card" style={{ maxWidth: 520, margin: '48px auto' }}>
        <h1>数阶 · 数学一备考工作台</h1>
        <p className="muted mb0">正在加载本地学习数据…</p>
      </div>
    );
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
      case 'knowledge': return <Knowledge />;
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
    setMobileMore(false);
  };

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
        <nav aria-label="工具导航" style={{ marginTop: 6 }}>
          <div className="tiny muted" style={{ padding: '4px 10px' }}>工具与数据</div>
          <ul className="nav-list">
            {SECONDARY_NAV.map((item) => (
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
        <button className="nav-item" onClick={() => setMobileMore(true)} aria-label="更多功能">
          <span className="nav-ico" aria-hidden="true">⋯</span>
          <span>更多</span>
        </button>
      </nav>

      {mobileMore ? (
        <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setMobileMore(false); }}>
          <div className="modal" role="dialog" aria-modal="true" aria-label="更多功能">
            <div className="modal-head">
              <h2>更多功能</h2>
              <button className="btn sm ghost" onClick={() => setMobileMore(false)}>关闭</button>
            </div>
            <div className="stack-sm">
              {SECONDARY_NAV.map((item) => (
                <a
                  key={item.route}
                  className="nav-item"
                  href={`#/${item.route}`}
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

export default function App() {
  return (
    <AppProvider>
      <RouterProvider>
        <Shell />
      </RouterProvider>
    </AppProvider>
  );
}
