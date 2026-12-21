import React from 'react';
import {
  ATTEMPT_STATUS_LABEL,
  KNOWLEDGE_STATUS_LABEL,
  QUESTION_SOURCE_LABEL,
  VERIFY_STATUS_LABEL,
  AI_FLAG_LABEL,
  type AttemptStatus,
  type KnowledgeStatus,
  type Question,
  type QuestionSourceKind,
  type VerifyStatus,
  type AiFlag,
} from '../types';

export function KnowledgeStatusBadge({ status }: { status: KnowledgeStatus }) {
  const cls =
    status === 'can_comprehensive' ? 'ok' :
    status === 'can_basic' ? 'accent' :
    status === 'needs_review' ? 'warn' :
    status === 'learned_unfamiliar' ? 'info' : '';
  return <span className={`badge ${cls}`}>{KNOWLEDGE_STATUS_LABEL[status] ?? status}</span>;
}

export function AttemptStatusBadge({ status }: { status: AttemptStatus }) {
  const cls = status === 'independent' ? 'ok' : status === 'hint_assisted' ? 'info' : status === 'after_solution' ? 'warn' : status === 'incomplete' ? 'danger' : 'warn';
  return <span className={`badge ${cls}`}>{ATTEMPT_STATUS_LABEL[status] ?? status}</span>;
}

export function SourceBadge({ kind }: { kind: QuestionSourceKind }) {
  const cls = kind === 'demo' ? 'accent' : kind === 'ai' ? 'warn' : kind === 'exam' ? 'info' : '';
  return <span className={`badge ${cls}`}>{QUESTION_SOURCE_LABEL[kind] ?? kind}</span>;
}

export function VerifyBadge({ status }: { status: VerifyStatus }) {
  const cls = status === 'verified' ? 'ok' : status === 'pending' ? 'warn' : '';
  return <span className={`badge ${cls}`}>{VERIFY_STATUS_LABEL[status] ?? status}</span>;
}

export function QuestionBadges({ q }: { q: Question }) {
  return (
    <span className="row" style={{ gap: 6 }}>
      <SourceBadge kind={q.sourceKind} />
      {q.sourceKind !== 'demo' ? <VerifyBadge status={q.verifyStatus} /> : null}
      {q.aiGenerated ? <span className="badge warn">AI 生成，未人工核验</span> : null}
      {q.aiFlag ? <span className="badge danger">已标记：{AI_FLAG_LABEL[q.aiFlag as AiFlag]}</span> : null}
      {q.favorite ? <span className="badge">已收藏</span> : null}
    </span>
  );
}
