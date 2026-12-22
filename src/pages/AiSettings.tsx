import React, { useState } from 'react';
import { useApp } from '../state/store';
import { testConnection, testVisionConnection, callChat, AiError } from '../ai/client';
import { formatDateTime } from '../lib/date';

export function AiSettings() {
  const { data, apiKey, savedKey, setApiKey, saveKeyPersistently, updateSettings, toast } = useApp();
  const ai = data.settings.ai;
  const [baseUrl, setBaseUrl] = useState(ai.baseUrl);
  const [model, setModel] = useState(ai.model);
  const [rememberKey, setRememberKey] = useState(ai.rememberKey);
  const [timeoutSec, setTimeoutSec] = useState(Math.round(ai.timeoutMs / 1000));
  const [maxRetries, setMaxRetries] = useState(ai.maxRetries);
  const [supportsVision, setSupportsVision] = useState(ai.supportsVision);
  const [keyInput, setKeyInput] = useState(apiKey);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string; latencyMs?: number } | null>(null);
  const [visionTesting, setVisionTesting] = useState(false);
  const [visionResult, setVisionResult] = useState<{ ok: boolean; message: string; latencyMs?: number } | null>(null);
  const [saved, setSaved] = useState(false);

  const persist = async () => {
    await updateSettings((s) => ({
      ...s,
      ai: {
        baseUrl: baseUrl.trim(),
        model: model.trim(),
        rememberKey,
        timeoutMs: Math.max(5, Math.min(300, timeoutSec)) * 1000,
        maxRetries: Math.max(0, Math.min(3, maxRetries)),
        supportsVision,
      },
    }));
    // 只有用户明确勾选“保存 Key”时才写入 localStorage；否则 Key 仅保存在本次页面内存
    saveKeyPersistently(keyInput.trim(), rememberKey && !!keyInput.trim());
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
    toast('ok', rememberKey && keyInput.trim() ? '已保存设置。API Key 已按你的选择保存在本机浏览器（localStorage），请注意共享设备风险。' : '已保存设置。API Key 未持久化保存，刷新页面后需要重新填写。');
  };

  const runTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await testConnection(
        { baseUrl: baseUrl.trim(), model: model.trim(), rememberKey, timeoutMs: Math.max(5, Math.min(300, timeoutSec)) * 1000, maxRetries: 0, supportsVision },
        keyInput.trim(),
      );
      setTestResult(result);
      if (result.ok) toast('ok', '连接测试成功。');
      else toast('danger', '连接测试失败，请查看下方原因。');
    } finally {
      setTesting(false);
    }
  };

  const stopKey = () => {
    saveKeyPersistently('', false);
    setKeyInput('');
    setRememberKey(false);
    toast('ok', '已清除本机保存的 API Key（内存中的 Key 也已清空）。');
  };

  const runVisionTest = async () => {
    setVisionTesting(true);
    setVisionResult(null);
    try {
      const result = await testVisionConnection(
        { baseUrl: baseUrl.trim(), model: model.trim(), rememberKey, timeoutMs: Math.max(5, Math.min(300, timeoutSec)) * 1000, maxRetries: 0, supportsVision },
        keyInput.trim(),
      );
      setVisionResult(result);
      if (result.ok) toast('ok', '图片输入测试成功，可以勾选“模型支持图片输入”。');
      else toast('danger', '图片输入测试失败，请查看下方原因。');
    } finally {
      setVisionTesting(false);
    }
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>AI 设置</h1>
          <p>
            配置兼容 OpenAI 格式的服务（POST /chat/completions）。AI 是增强功能，不是应用能否使用的前提；不配置 API 也可以完成全部核心学习流程，并通过“复制提示词 → 粘贴 JSON”使用其他 AI。
          </p>
        </div>
      </div>

      <div className="stack">
        <div className="notice info small">
          <strong>API Key 处理方式：</strong>默认只保存在当前页面的内存中，刷新后需重新填写。只有你主动勾选“在本机浏览器保存 API Key”时才会写入 localStorage；
          浏览器存储有被同一设备其他使用者或恶意脚本读取的风险。Key 不会写入日志、导出文件、学习数据或本项目的公开源码。
        </div>

        <div className="card stack">
          <div className="form-grid">
            <div className="field">
              <label htmlFor="ai-base">Base URL</label>
              <input id="ai-base" className="input mono" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="例如：https://api.deepseek.com 或 https://你的服务/v1" />
              <span className="field-hint">应用会在末尾补 /v1/chat/completions（若已以 /v1 或 /chat/completions 结尾则不重复添加）。</span>
            </div>
            <div className="field">
              <label htmlFor="ai-model">模型名</label>
              <input id="ai-model" className="input mono" value={model} onChange={(e) => setModel(e.target.value)} placeholder="例如：deepseek-chat / gpt-4o-mini" />
            </div>
            <div className="field">
              <label htmlFor="ai-key">API Key（默认不持久保存）</label>
              <input id="ai-key" className="input mono" type="password" autoComplete="off" value={keyInput} onChange={(e) => setKeyInput(e.target.value)} placeholder="sk-…" />
              <span className="field-hint">
                {savedKey ? `本机已保存的 Key：${savedKey.slice(0, 4)}…${savedKey.slice(-4)}（可在下方清除）` : '当前未在本机保存 Key'}
              </span>
            </div>
            <div className="field">
              <label htmlFor="ai-timeout">超时（秒）</label>
              <input id="ai-timeout" type="number" min={5} max={300} className="input" value={timeoutSec} onChange={(e) => setTimeoutSec(Number(e.target.value))} />
            </div>
            <div className="field">
              <label htmlFor="ai-retry">失败重试次数（0–3）</label>
              <input id="ai-retry" type="number" min={0} max={3} className="input" value={maxRetries} onChange={(e) => setMaxRetries(Number(e.target.value))} />
              <span className="field-hint">仅对超时、网络/CORS 和 5xx/429 重试；401/403/404 不重试。</span>
            </div>
          </div>
          <label className="check">
            <input type="checkbox" checked={supportsVision} onChange={(e) => setSupportsVision(e.target.checked)} />
            该模型支持图片输入（勾选后才能使用“拍照解析”的直接请求；不勾选则不会发送图片）
          </label>
          <div className="field-hint">
            勾选只是“告诉应用可以把图片发给这个模型”，并不代表上游真的支持。请以你的服务商的模型列表/文档为准，或先点“测试图片输入”验证。
            如果解析时服务返回 HTTP 400 <code>unsupported_input_modality</code>（例如 DeepSeek 文本聊天模型一般不支持图片输入），应用会自动取消这个勾选并提示你换视觉模型或改用“无 API：复制提示词 → 粘贴 JSON”。
          </div>
          <label className="check">
            <input type="checkbox" checked={rememberKey} onChange={(e) => setRememberKey(e.target.checked)} />
            在本机浏览器保存 API Key（localStorage，存在被同设备其他使用者读取的风险；不推荐在公共电脑使用）
          </label>
          <div className="row">
            <button className="btn primary" onClick={persist}>{saved ? '已保存' : '保存设置'}</button>
            <button className="btn" onClick={runTest} disabled={testing || !baseUrl.trim() || !model.trim()}>{testing ? '正在测试连接…' : '测试连接'}</button>
            <button className="btn" onClick={runVisionTest} disabled={visionTesting || !baseUrl.trim() || !model.trim() || !keyInput.trim()} title="发送一张 128×96 测试图 + “请只回复 OK”，验证当前服务是否接受图片输入">
              {visionTesting ? '正在测试图片输入…' : '测试图片输入'}
            </button>
            {savedKey ? <button className="btn danger" onClick={stopKey}>清除本机保存的 Key</button> : null}
          </div>
          {testResult ? (
            <div className={`notice ${testResult.ok ? 'ok' : 'danger'} small`}>
              {testResult.ok ? '连接成功' : '连接失败'}：{testResult.message}
              {testResult.latencyMs ? `（耗时 ${testResult.latencyMs} ms）` : ''}
            </div>
          ) : null}
          {visionResult ? (
            <div className={`notice ${visionResult.ok ? 'ok' : 'danger'} small`}>
              {visionResult.ok ? '图片输入测试成功' : '图片输入测试失败'}：{visionResult.message}
              {visionResult.latencyMs ? `（耗时 ${visionResult.latencyMs} ms）` : ''}
            </div>
          ) : null}
        </div>

        <div className="card stack-sm">
          <h2>浏览器直连与 CORS 说明</h2>
          <p className="small">
            本应用是纯静态网页，会从浏览器直接向你在上方填写的 Base URL 发送请求。很多模型服务默认不允许来自其他域的浏览器请求（CORS），这时“测试连接”会失败并提示网络请求失败——这不是 Key 错误，也不代表应用无法本地使用。
          </p>
          <ul className="small">
            <li>如果服务支持 CORS（或你配置的是本地/自建且允许跨域的服务），浏览器直连即可使用；</li>
            <li>如果遇到 CORS 限制：可以在本机或自己的服务器运行一个转发代理（项目提供 <code>server/proxy.mjs</code> 示例），把 Base URL 填为代理地址；代理自己读取 Key 或转发你提供的 Authorization 头，不要把 Key 写进公开仓库；</li>
            <li>无论直连是否可用，都可以使用无 API 流程：复制提示词到其他 AI，再把返回 JSON 粘贴回来；</li>
            <li>应用不会假装所有 API 都能在浏览器直接调用。</li>
          </ul>
          <details>
            <summary className="small" style={{ cursor: 'pointer' }}>自部署代理方案（示例）</summary>
            <div className="small stack-sm mt8">
              <p className="mb0">项目内的 <code>server/proxy.mjs</code> 是一个不保存任何 Key 的最小转发代理：浏览器把 Authorization 头一起发给代理，代理转发到你配置的上游 Base URL。运行：</p>
              <pre className="scroll-x" style={{ background: 'var(--surface-2)', padding: 10, borderRadius: 8, border: '1px solid var(--border)' }}>UPSTREAM=https://api.example.com node server/proxy.mjs</pre>
              <p className="mb0">然后把 Base URL 填成 <code>http://127.0.0.1:8787/v1</code>（代理会转发到 <code>UPSTREAM + 请求路径</code>）。代理只在你的电脑上监听，Key 仍然只由浏览器在请求头中提供，不写入源码。</p>
              <p className="mb0">注意：如果部署到公网 HTTPS 页面，页面无法请求本机 http 代理（混合内容限制），需要把代理部署到 HTTPS 地址或使用支持 CORS 的服务。</p>
            </div>
          </details>
        </div>

        <div className="card stack-sm">
          <h2>已配置状态</h2>
          <div className="row">
            <span className={`badge ${ai.baseUrl && ai.model ? 'ok' : 'warn'}`}>{ai.baseUrl && ai.model ? '文本模型已配置' : '文本模型未配置'}</span>
            <span className={`badge ${ai.supportsVision ? 'info' : ''}`}>{ai.supportsVision ? '支持图片输入（已声明）' : '未声明支持图片输入'}</span>
            <span className="badge">{apiKey ? 'Key 已在内存中' : 'Key 未填写'}</span>
            <span className="badge outline">超时 {Math.round(ai.timeoutMs / 1000)} 秒</span>
            <span className="badge outline">重试 {ai.maxRetries} 次</span>
          </div>
          <p className="small muted mb0">
            模型返回的内容一律视为不可信数据：不执行其中的代码、不渲染不安全 HTML、不自动打开链接。AI 生成题与 AI 批改都会明确标注，并可被标记为有问题。
          </p>
        </div>
      </div>
    </div>
  );
}
