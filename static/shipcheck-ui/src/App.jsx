// ShipCheck — Custom UI dashboard (React).
// One screen, one verdict: score a Jira version 0–100 with every point
// explained and linked to the exact issue or page behind it.
import React, { useCallback, useEffect, useState } from 'react';
import { view } from '@forge/bridge';
import { getVersions, scoreVersion, getConfig, saveConfig, getHistory } from './api.js';

const SIGNAL_META = {
  blockers: {
    name: 'Open blockers',
    hint: 'Resolve, reassign, or unblock these issues — each open blocker costs 10 points.',
  },
  assignment: {
    name: 'Unassigned / unestimated',
    hint: 'Give every open issue an owner and an estimate before shipping.',
  },
  review: {
    name: 'Stale code reviews',
    hint: 'Review or reassign issues sitting in a review status — untouched ones cost extra.',
  },
  overdue: {
    name: 'Overdue issues',
    hint: 'Re-plan or close issues past their due date.',
  },
  stalePages: {
    name: 'Stale decision pages',
    hint: 'Refresh the linked Confluence decision pages — anything untouched for 90+ days costs 5 points.',
  },
};

const STATUS_LABEL = { ok: 'On track', warn: 'Needs attention', fail: 'Blocking', nodata: 'No data' };

function verdictClass(verdict) {
  if (verdict === 'GO') return 'verdict-go';
  if (verdict === 'CAUTION') return 'verdict-caution';
  if (verdict === 'NO-GO') return 'verdict-nogo';
  return 'verdict-nodata';
}

function formatDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  } catch {
    return String(iso).slice(0, 10);
  }
}

function VerdictBadge({ verdict }) {
  return <span className={`badge ${verdictClass(verdict)}`}>{verdict}</span>;
}

function SignalCard({ entry }) {
  const meta = SIGNAL_META[entry.signal] || { name: entry.signal, hint: '' };
  return (
    <div className="signal-card">
      <div className="signal-head">
        <div>
          <div className="signal-name">{meta.name}</div>
          <div className="signal-weight">Weight {entry.weight} pts</div>
        </div>
        <div className="signal-right">
          <span className={`chip chip-${entry.status}`}>{STATUS_LABEL[entry.status] || entry.status}</span>
          <span className="deduction">{entry.deduction === 0 ? '−0' : `−${entry.deduction}`}</span>
        </div>
      </div>
      {entry.status === 'nodata' && (
        <p className="nodata-note">
          No data for this signal — it is excluded from the verdict instead of being faked.
          {entry.signal === 'stalePages'
            ? ' Install ShipCheck on Confluence too, or link decision pages to issues, to unlock it.'
            : ''}
        </p>
      )}
      {entry.items.length > 0 && (
        <ul className="evidence">
          {entry.items.map((item, i) => (
            <li key={`${item.label}-${i}`}>
              {item.url ? (
                <a href={item.url} target="_blank" rel="noreferrer">{item.label}</a>
              ) : (
                <span className="evidence-label">{item.label}</span>
              )}
              <span className="evidence-detail"> — {item.detail}</span>
            </li>
          ))}
        </ul>
      )}
      {entry.deduction > 0 && <p className="hint">{meta.hint}</p>}
    </div>
  );
}

function HistoryTab({ projectKey, version }) {
  const [snapshots, setSnapshots] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setSnapshots(null);
    setError('');
    getHistory(projectKey, version.id)
      .then((res) => { if (!cancelled) setSnapshots(res.snapshots || []); })
      .catch((e) => { if (!cancelled) setError(e.message || 'Could not load history.'); });
    return () => { cancelled = true; };
  }, [projectKey, version.id]);

  if (error) return <p className="error">{error}</p>;
  if (snapshots === null) return <p className="muted">Loading history…</p>;
  if (snapshots.length === 0) {
    return <p className="muted">No scores recorded for {version.name} yet. Score the version and the snapshot will appear here.</p>;
  }
  const ordered = [...snapshots].reverse();
  return (
    <div>
      <p className="muted">
        {snapshots.length} snapshot{snapshots.length > 1 ? 's' : ''} for {version.name} — newest first.
        Watch the score climb as blockers close.
      </p>
      <ul className="history-list">
        {ordered.map((s, i) => (
          <li key={`${s.scoredAt}-${i}`} className="history-row">
            <span className="history-score" data-verdict={s.verdict}>{s.score === null ? '—' : s.score}</span>
            <VerdictBadge verdict={s.verdict} />
            <span className="history-meta">
              {formatDate(s.scoredAt)}
              {s.partialData ? ' · partial data' : ''}
              {s.counts ? ` · ${s.counts.openIssues} open issues` : ''}
            </span>
            <span className="history-bar" aria-hidden="true">
              <span style={{ width: `${s.score === null ? 0 : s.score}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SettingsTab({ projectKey, config, onSaved }) {
  const [draft, setDraft] = useState(config);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => { setDraft(config); }, [config]);

  function setWeight(key, value) {
    setDraft((d) => ({ ...d, weights: { ...d.weights, [key]: Number(value) } }));
  }
  function setField(key, value) {
    setDraft((d) => ({ ...d, [key]: value === '' ? null : Number(value) }));
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const res = await saveConfig(projectKey, {
        ...draft,
        reviewStatusNames:
          typeof draft.reviewStatusNames === 'string'
            ? draft.reviewStatusNames.split(',').map((s) => s.trim()).filter(Boolean)
            : draft.reviewStatusNames,
      });
      onSaved(res.config);
      setMessage('Settings saved — the next score uses them.');
    } catch (err) {
      setError(err.message || 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  }

  if (!draft) return <p className="muted">Loading settings…</p>;
  return (
    <form onSubmit={handleSave} className="settings">
      <h3>Signal weights <span className="muted">(points each signal can deduct, 0–100)</span></h3>
      <div className="settings-grid">
        {Object.entries(SIGNAL_META).map(([key, meta]) => (
          <label key={key} className="field">
            <span>{meta.name}</span>
            <input
              type="number" min="0" max="100" step="1"
              value={draft.weights[key]}
              onChange={(e) => setWeight(key, e.target.value)}
            />
          </label>
        ))}
      </div>
      <h3>Thresholds</h3>
      <div className="settings-grid">
        <label className="field">
          <span>Review stale after (days)</span>
          <input type="number" min="1" max="90" value={draft.reviewStaleDays} onChange={(e) => setField('reviewStaleDays', e.target.value)} />
        </label>
        <label className="field">
          <span>Page stale after (days)</span>
          <input type="number" min="1" max="365" value={draft.staleDays} onChange={(e) => setField('staleDays', e.target.value)} />
        </label>
        <label className="field">
          <span>GO at score ≥</span>
          <input type="number" min="1" max="100" value={draft.bands.go} onChange={(e) => setDraft((d) => ({ ...d, bands: { ...d.bands, go: Number(e.target.value) } }))} />
        </label>
        <label className="field">
          <span>CAUTION at score ≥</span>
          <input type="number" min="0" max="100" value={draft.bands.caution} onChange={(e) => setDraft((d) => ({ ...d, bands: { ...d.bands, caution: Number(e.target.value) } }))} />
        </label>
      </div>
      <h3>Review detection</h3>
      <label className="field field-wide">
        <span>Review status names (comma-separated). Leave blank to auto-detect any status with “review” in the name.</span>
        <input
          type="text"
          value={Array.isArray(draft.reviewStatusNames) ? draft.reviewStatusNames.join(', ') : ''}
          onChange={(e) => setDraft((d) => ({ ...d, reviewStatusNames: e.target.value }))}
          placeholder="In Review, Code Review"
        />
      </label>
      <label className="field field-wide">
        <span>Story points custom field id (optional — e.g. customfield_10016). Blank means the Jira time estimate is used.</span>
        <input
          type="text"
          value={draft.storyPointsFieldId || ''}
          onChange={(e) => setDraft((d) => ({ ...d, storyPointsFieldId: e.target.value || null }))}
          placeholder="customfield_10016"
        />
      </label>
      {error && <p className="error">{error}</p>}
      {message && <p className="success">{message}</p>}
      <div className="settings-actions">
        <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save settings'}</button>
        <button
          type="button" className="btn-secondary"
          onClick={() => { setDraft(config); setMessage(''); }}
        >
          Discard changes
        </button>
      </div>
    </form>
  );
}

export default function App() {
  const [context, setContext] = useState(null);
  const [contextError, setContextError] = useState('');
  const [versions, setVersions] = useState([]);
  const [selectedVersionId, setSelectedVersionId] = useState('');
  const [result, setResult] = useState(null);
  const [scoring, setScoring] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('dashboard');
  const [config, setConfig] = useState(null);
  const [historyTick, setHistoryTick] = useState(0);

  const projectKey = context?.extension?.project?.key || context?.project?.key || '';
  const selectedVersion = versions.find((v) => v.id === selectedVersionId) || null;

  useEffect(() => {
    let cancelled = false;
    view.getContext()
      .then((ctx) => { if (!cancelled) setContext(ctx); })
      .catch((e) => { if (!cancelled) setContextError(e.message || 'Could not read the page context.'); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!projectKey) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    Promise.all([getVersions(projectKey), getConfig(projectKey)])
      .then(([vRes, cRes]) => {
        if (cancelled) return;
        setVersions(vRes.versions || []);
        setConfig(cRes.config);
        const first = (vRes.versions || []).find((v) => !v.released) || (vRes.versions || [])[0];
        if (first) setSelectedVersionId(first.id);
      })
      .catch((e) => { if (!cancelled) setError(e.message || 'Could not load versions.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [projectKey]);

  const handleScore = useCallback(async () => {
    if (!selectedVersion) return;
    setScoring(true);
    setError('');
    try {
      const res = await scoreVersion(projectKey, selectedVersion.id, selectedVersion.name);
      setResult(res);
      setHistoryTick((t) => t + 1);
    } catch (e) {
      setError(e.message || 'Scoring failed.');
    } finally {
      setScoring(false);
    }
  }, [projectKey, selectedVersion]);

  if (contextError) return <div className="page"><p className="error">{contextError}</p></div>;
  if (!context || loading) return <div className="page"><p className="muted">Loading ShipCheck…</p></div>;
  if (!projectKey) {
    return (
      <div className="page">
        <p className="error">ShipCheck needs a Jira project to score. Open it from a project page.</p>
      </div>
    );
  }

  return (
    <div className="page">
      <header className="header">
        <div>
          <h1>ShipCheck</h1>
          <p className="subtitle">Should we ship this version? One verdict, every point explained.</p>
        </div>
        <span className="project-chip">{projectKey}</span>
      </header>

      <nav className="tabs" aria-label="ShipCheck sections">
        {['dashboard', 'history', 'settings'].map((t) => (
          <button
            key={t}
            type="button"
            className={tab === t ? 'tab active' : 'tab'}
            onClick={() => setTab(t)}
          >
            {t === 'dashboard' ? 'Dashboard' : t === 'history' ? 'History' : 'Settings'}
          </button>
        ))}
      </nav>

      {tab === 'dashboard' && (
        <section>
          <div className="controls">
            <label className="field">
              <span>Version</span>
              <select
                value={selectedVersionId}
                onChange={(e) => { setSelectedVersionId(e.target.value); setResult(null); }}
              >
                {versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}{v.released ? ' (released)' : ''}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className="btn-primary" onClick={handleScore} disabled={scoring || !selectedVersion}>
              {scoring ? 'Scoring…' : result ? 'Re-score' : 'Score this version'}
            </button>
          </div>
          {versions.length === 0 && (
            <p className="muted">This project has no versions yet. Create one in Project settings → Versions, add issues to it, then score it here.</p>
          )}
          {error && <p className="error">{error}</p>}

          {result && (
            <div>
              {result.verdict === 'NO_DATA' ? (
                <div className="verdict-card">
                  <p className="summary-line">{result.summary}</p>
                  <p className="muted">Add issues to {result.version.name} and score again.</p>
                </div>
              ) : (
                <div>
                  <div className="verdict-card">
                    <div className="score-block">
                      <span className="score">{result.score}</span>
                      <span className="score-max">/ 100</span>
                    </div>
                    <div className="verdict-block">
                      <VerdictBadge verdict={result.verdict} />
                      <p className="summary-line">{result.summary}</p>
                      <p className="muted">
                        Scored {formatDate(result.scoredAt)} · {result.counts.openIssues} open of {result.counts.issues} issues in {result.version.name}
                      </p>
                    </div>
                  </div>
                  {result.partialData && (
                    <p className="partial-banner">
                      Partial data — {result.missingSignals.join(', ')} unavailable, so the verdict is capped at CAUTION.
                      Missing signals are excluded, never faked.
                    </p>
                  )}
                  <div className="signals">
                    {result.breakdown.map((entry) => (
                      <SignalCard key={entry.signal} entry={entry} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
          {!result && !error && versions.length > 0 && (
            <p className="muted">Pick a version and press “Score this version”. ShipCheck reads live Jira and Confluence data — nothing is demo data.</p>
          )}
        </section>
      )}

      {tab === 'history' && selectedVersion && (
        <section key={`${selectedVersion.id}-${historyTick}`}>
          <HistoryTab projectKey={projectKey} version={selectedVersion} />
        </section>
      )}
      {tab === 'history' && !selectedVersion && <p className="muted">No version selected.</p>}

      {tab === 'settings' && (
        <section>
          <SettingsTab projectKey={projectKey} config={config} onSaved={setConfig} />
        </section>
      )}

      <footer className="footer">
        ShipCheck scores live data on this site. Missing data is labelled, never invented.
      </footer>
    </div>
  );
}
