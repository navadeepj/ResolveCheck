import { useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  AlertTriangle,
  CircleHelp,
  FileSearch,
  Plus,
  Trash2,
  ArrowRight,
  LogOut,
  ClipboardCheck,
  Copy,
  MapPin,
  Clock,
  ShieldCheck,
  Search,
  Paperclip,
  Camera,
  Check,
  XCircle,
  Lock
} from 'lucide-react';
import api, { fileToDataUrl, resolveMediaUrl } from './lib/api.js';

const DEFAULT_DEPARTMENTS = [
  'Roads & Potholes',
  'Drainage & Sewerage',
  'Streetlights & Public Lighting',
  'Sanitation & Waste Management',
  'Water Supply',
  'Electricity & Power',
  'Public Health & Toilets',
  'Municipal Corporation',
  'Social Welfare & Certificates',
  'General Public Works'
];

const WORKFLOW_STEPS = [
  { key: 'SUBMITTED', label: 'Submitted', desc: 'Request & photos received' },
  { key: 'UNDER_REVIEW', label: 'Under Review', desc: 'Official fact-checking' },
  { key: 'UNDER_PROCESS', label: 'Under Process', desc: 'Field work underway' },
  { key: 'COMPLETED', label: 'Completed', desc: 'Completed track posted' }
];

const ISSUE_STATUS_FILTERS = [
  ['ALL', 'All issues'],
  ['RESOLVED', 'Resolved'],
  ['PARTIALLY_RESOLVED', 'Partially resolved'],
  ['UNRESOLVED', 'Unresolved'],
  ['INSUFFICIENT_INFORMATION', 'Insufficient information']
];

const statusMeta = {
  SUBMITTED: ['Submitted', 'warn', Clock],
  ACKNOWLEDGED: ['Under review', 'warn', Clock],
  UNDER_REVIEW: ['Under review', 'warn', Clock],
  IN_PROGRESS: ['Under process', 'warn', Clock],
  UNDER_PROCESS: ['Under process', 'warn', Clock],
  ACTION_TAKEN: ['Under process', 'warn', Clock],
  RESPONSE_SUBMITTED: ['Completed', 'good', CheckCircle2],
  CLOSED: ['Completed', 'good', CheckCircle2],
  COMPLETED: ['Completed', 'good', CheckCircle2],
  RESOLVED: ['Resolved', 'good', CheckCircle2],
  PARTIALLY_RESOLVED: ['Partially resolved', 'warn', AlertTriangle],
  UNRESOLVED: ['Unresolved', 'bad', AlertTriangle],
  INSUFFICIENT_INFORMATION: ['Insufficient information', 'muted', CircleHelp],
  VERIFIED: ['Fact verified', 'good', CheckCircle2],
  PENDING: ['Fact-check pending', 'muted', Clock],
  NEEDS_CLARIFICATION: ['Needs clarification', 'warn', AlertTriangle],
  REJECTED: ['Invalid / Rejected', 'bad', XCircle],
  CONFIRMED_COMPLETED: ['Citizen confirmed', 'good', CheckCircle2],
  DISPUTED: ['Citizen disputed', 'bad', AlertTriangle]
};

const classificationLabels = {
  BEFORE: 'Before evidence',
  AFTER: 'After completion photo',
  COMPLETION_EVIDENCE: 'Completion evidence',
  INSPECTION_REPORT: 'Inspection report',
  OFFICIAL_DOCUMENT: 'Official document',
  OTHER: 'Other',
  UNKNOWN: 'Unclassified'
};

function normalizeLevel(value) {
  switch (value) {
    case 'ACKNOWLEDGED':
    case 'UNDER_REVIEW':
      return 'UNDER_REVIEW';
    case 'IN_PROGRESS':
    case 'ACTION_TAKEN':
    case 'UNDER_PROCESS':
      return 'UNDER_PROCESS';
    case 'RESPONSE_SUBMITTED':
    case 'CLOSED':
    case 'COMPLETED':
      return 'COMPLETED';
    case 'SUBMITTED':
    default:
      return 'SUBMITTED';
  }
}

function Status({ value }) {
  const [label, tone, Icon] = statusMeta[value] || ['Submitted', 'warn', Clock];
  return (
    <span className={`status ${tone}`}>
      <Icon size={15} aria-hidden="true" />
      {label}
    </span>
  );
}

function WorkflowStepper({ currentStatus, citizenVerification }) {
  const level = normalizeLevel(currentStatus);
  const currentIdx = WORKFLOW_STEPS.findIndex((step) => step.key === level);

  return (
    <section className="card stepper-card" aria-label="Request tracking stages">
      <div className="stepper-head">
        <div>
          <p className="eyebrow">4-Level Tracking Status</p>
          <h2>Request Progress</h2>
        </div>
        <div className="stepper-badges">
          <Status value={level} />
          {citizenVerification?.status && citizenVerification.status !== 'PENDING' && (
            <Status value={citizenVerification.status} />
          )}
        </div>
      </div>
      <ol className="stepper">
        {WORKFLOW_STEPS.map((step, index) => {
          const isDone = index < currentIdx || (level === 'COMPLETED' && index === currentIdx);
          const isActive = index === currentIdx && level !== 'COMPLETED';
          return (
            <li
              key={step.key}
              className={`step-item ${isDone ? 'done' : ''} ${isActive ? 'active' : ''}`}
            >
              <span className="step-node" aria-hidden="true">
                {isDone ? <Check size={14} /> : index + 1}
              </span>
              <div>
                <strong>{step.label}</strong>
                <small>{step.desc}</small>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Location({ item }) {
  const loc = item?.location || item?.address;
  const lat = item?.latitude ?? (typeof loc === 'object' ? loc?.latitude : undefined);
  const lng = item?.longitude ?? (typeof loc === 'object' ? loc?.longitude : undefined);
  if (!loc && lat == null) return null;
  const text = typeof loc === 'string' ? loc : loc?.address || loc?.name;
  return (
    <p className="location">
      <MapPin size={15} aria-hidden="true" />
      {text || 'Location provided'}
      {lat != null && lng != null && (
        <a
          href={`https://maps.google.com/?q=${encodeURIComponent(`${lat},${lng}`)}`}
          target="_blank"
          rel="noreferrer"
        >
          View map
        </a>
      )}
    </p>
  );
}

function Timeline({ history = [] }) {
  if (!history.length) return null;
  return (
    <section className="card timeline">
      <h2>
        <Clock size={18} aria-hidden="true" /> Case timeline
      </h2>
      {history.map((event, index) => (
        <div className="timeline-item" key={`${event.createdAt || index}-${event.action || event.eventType}`}>
          <span className="timeline-dot" aria-hidden="true" />
          <div>
            <b>{(event.action || event.eventType || '').replace(/_/g, ' ')}</b>
            <p>{event.detail}</p>
            <small>{event.createdAt ? new Date(event.createdAt).toLocaleString() : 'Recorded recently'}</small>
          </div>
        </div>
      ))}
    </section>
  );
}

function PhotoGallery({ title, items = [], empty, isOfficial = false }) {
  const list = Array.isArray(items) ? items : [];
  return (
    <section className="card evidence-panel">
      <h2>
        <Camera size={18} aria-hidden="true" /> {title}
      </h2>
      {list.length ? (
        <div className="photo-grid">
          {list.map((file, index) => {
            const safeUrl = resolveMediaUrl(file.url || file.path);
            const name = file.fileName || file.title || file.name || `Attachment ${index + 1}`;
            const isImage = (file.fileType || '').startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(name);
            const badge = file.humanClassification || file.aiClassification?.classification || file.evidenceType;
            return (
              <article className="photo-card" key={file._id || file.documentId || `${name}-${index}`}>
                {safeUrl && isImage ? (
                  <a href={safeUrl} target="_blank" rel="noreferrer" className="photo-thumb-wrap">
                    <img src={safeUrl} alt={name} className="photo-thumb" loading="lazy" />
                  </a>
                ) : (
                  <div className="photo-file-fallback">
                    <Paperclip size={22} aria-hidden="true" />
                    <span>{file.fileType || 'Document'}</span>
                  </div>
                )}
                <div className="photo-meta">
                  <strong title={name}>{name}</strong>
                  {badge && (
                    <span className="badge-chip">
                      {classificationLabels[badge] || badge}
                    </span>
                  )}
                  {isOfficial && file.aiClassification?.reason && (
                    <small>{file.aiClassification.reason}</small>
                  )}
                  {safeUrl && (
                    <a href={safeUrl} target="_blank" rel="noreferrer" className="photo-link">
                      Open full file
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <p className="hint">{empty}</p>
      )}
    </section>
  );
}

function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: () => api.get('/auth/me').then((d) => d.user),
    retry: false,
    staleTime: 300000
  });
}

function useDepartments() {
  const { data } = useQuery({
    queryKey: ['meta'],
    queryFn: () => api.get('/meta'),
    staleTime: 600000
  });
  return data?.departments?.length ? data.departments : DEFAULT_DEPARTMENTS;
}

function Layout({ children }) {
  const { data: user } = useMe();
  const logout = useMutation({
    mutationFn: () => api.post('/auth/logout'),
    onSuccess: () => {
      window.location.href = '/';
    }
  });
  const admin = user?.role === 'AUTHORITY_ADMIN';

  return (
    <>
      <header>
        <Link className="brand" to={admin ? '/admin' : '/dashboard'}>
          <ClipboardCheck aria-hidden="true" /> ResolveCheck
        </Link>
        <nav aria-label="Primary navigation">
          <Link to={admin ? '/admin' : '/dashboard'}>{admin ? 'Admin dashboard' : 'Dashboard'}</Link>
          {!admin && <Link to="/cases">My requests</Link>}
          {!admin && <Link to="/cases/new">Report issue</Link>}
          {admin && <Link to="/admin/cases">Case queue</Link>}
        </nav>
        <span className="user">
          {user?.name}
          {user?.isVerified && <span className="verified-pill">Verified</span>}
        </span>
        <button className="text-button" onClick={() => logout.mutate()} aria-label="Sign out">
          <LogOut size={16} aria-hidden="true" /> Sign out
        </button>
      </header>
      <main className="shell" id="main-content">
        {children}
      </main>
    </>
  );
}

function Protected({ children }) {
  const { data, isLoading } = useMe();
  if (isLoading) return <div className="center">Loading your secure session…</div>;
  return data ? <Layout>{children}</Layout> : <Navigate to="/login" replace />;
}

function AdminOnly({ children }) {
  const { data, isLoading } = useMe();
  if (isLoading) return <div className="center">Loading your secure session…</div>;
  if (!data) return <Navigate to="/login" replace />;
  return data.role === 'AUTHORITY_ADMIN' ? <Layout>{children}</Layout> : <Navigate to="/dashboard" replace />;
}

function Landing() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['overview'],
    queryFn: () => api.get('/analytics/overview'),
    staleTime: 60000
  });
  const metrics = data && [
    ['Requests received', data.totalCases],
    ['Under review', data.underReview ?? 0],
    ['Under process', data.underProcess],
    ['Completed', data.completed ?? data.actionTaken ?? 0],
    ['Verified resolved', data.resolved],
    ['Partially resolved', data.partiallyResolved]
  ];

  return (
    <div>
      <section className="hero">
        <p className="eyebrow">Civic grievance & resolution tracker</p>
        <h1>Report local problems. Verify real completion.</h1>
        <p>
          Verify your email or phone with OTP, upload problem photographs and department details,
          and track official fact-checks through four clear stages until verified completion.
        </p>
        <div className="actions">
          <Link className="button" to="/cases/new">
            Report a problem <ArrowRight size={17} />
          </Link>
          <Link className="button secondary" to="/login">
            Sign in / Track requests
          </Link>
          <a className="button secondary" href="#how">
            How it works
          </a>
        </div>
      </section>

      <section className="impact" aria-labelledby="impact-title">
        <div className="impact-heading">
          <p className="eyebrow">Real-time civic impact</p>
          <h2 id="impact-title">A clearer view of public follow-through</h2>
          <p>Live aggregate metrics from civic requests tracked through ResolveCheck.</p>
        </div>
        {isLoading ? (
          <div className="impact-metrics" aria-label="Loading civic impact metrics" aria-busy="true">
            {[1, 2, 3, 4, 5, 6].map((item) => (
              <div className="impact-metric skeleton" key={item}>
                <span />
                <span />
              </div>
            ))}
          </div>
        ) : error ? (
          <p className="error impact-error" role="alert">
            Case statistics are temporarily unavailable.
          </p>
        ) : (
          <div className="impact-metrics">
            {metrics.map(([label, value]) => (
              <div className="impact-metric" key={label}>
                <b>{value}</b>
                <span>{label}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section id="how" className="steps steps-four">
        <article>
          <span>1</span>
          <h2>OTP & Post</h2>
          <p>Verify via email or phone OTP, pick the department, and upload valid problem photos.</p>
        </article>
        <article>
          <span>2</span>
          <h2>Under Review</h2>
          <p>Government officials inspect submitted photos and record a transparent fact-check.</p>
        </article>
        <article>
          <span>3</span>
          <h2>Under Process</h2>
          <p>Department teams act on verified issues and post real-time progress updates.</p>
        </article>
        <article>
          <span>4</span>
          <h2>Completed Track</h2>
          <p>Officials publish after-photos and action logs so citizens confirm true resolution.</p>
        </article>
      </section>
    </div>
  );
}

function Auth({ register = false }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [mode, setMode] = useState('OTP');
  const [step, setStep] = useState('REQUEST');
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [challengeInfo, setChallengeInfo] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setStep('REQUEST');
    setCode('');
    setChallengeInfo(null);
    setError('');
    if (register) setMode('OTP');
  }, [register]);

  const finishAuth = (res) => {
    qc.invalidateQueries({ queryKey: ['me'] });
    const destination = res?.user?.role === 'AUTHORITY_ADMIN' ? '/admin' : '/dashboard';
    nav(destination);
  };

  const requestOtp = useMutation({
    mutationFn: () => api.post('/auth/otp/request', {
      identifier,
      purpose: register ? 'REGISTER' : 'LOGIN',
      ...(register ? { name } : {})
    }),
    onSuccess: (data) => {
      setError('');
      setChallengeInfo(data);
      setStep('VERIFY');
    },
    onError: (e) => setError(e.message)
  });

  const verifyOtp = useMutation({
    mutationFn: () => api.post('/auth/otp/verify', {
      identifier,
      code,
      purpose: register ? 'REGISTER' : 'LOGIN',
      ...(register ? { name } : {}),
      ...(register && password ? { password } : {})
    }),
    onSuccess: finishAuth,
    onError: (e) => setError(e.message)
  });

  const passwordLogin = useMutation({
    mutationFn: () => api.post('/auth/login', { identifier, password }),
    onSuccess: finishAuth,
    onError: (e) => setError(e.message)
  });

  return (
    <div className="auth">
      <Link className="brand" to="/">
        <ClipboardCheck /> ResolveCheck
      </Link>
      <div className="card form">
        <p className="eyebrow">Verified citizen & official portal</p>
        <h1>{register ? 'Verify & register account' : 'Sign in to ResolveCheck'}</h1>

        {!register && (
          <div className="auth-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'OTP'}
              className={mode === 'OTP' ? 'filter active' : 'filter'}
              onClick={() => { setMode('OTP'); setError(''); }}
            >
              Email / Phone OTP
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'PASSWORD'}
              className={mode === 'PASSWORD' ? 'filter active' : 'filter'}
              onClick={() => { setMode('PASSWORD'); setError(''); }}
            >
              Official / Password Login
            </button>
          </div>
        )}

        {mode === 'OTP' ? (
          step === 'REQUEST' ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                requestOtp.mutate();
              }}
            >
              {register && (
                <label>
                  Full name
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    minLength={2}
                    placeholder="Your full name"
                  />
                </label>
              )}
              <label>
                Email address or phone number
                <input
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  required
                  placeholder="you@example.com or 9876543210"
                />
              </label>
              {error && <p className="error">{error}</p>}
              <button className="button" disabled={requestOtp.isPending}>
                {requestOtp.isPending ? 'Sending OTP…' : 'Send verification OTP'}
              </button>
            </form>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                verifyOtp.mutate();
              }}
            >
              <p className="hint">
                Enter the 6-digit OTP sent via {challengeInfo?.channel} to{' '}
                <strong>{challengeInfo?.maskedIdentifier}</strong>.
              </p>
              {challengeInfo?.devOtpPreview && (
                <div className="dev-otp-box" role="status">
                  Development OTP code: <strong>{challengeInfo.devOtpPreview}</strong>
                </div>
              )}
              <label>
                6-digit OTP code
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  required
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  placeholder="123456"
                />
              </label>
              {register && (
                <label>
                  Optional password (for password login later)
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    minLength={8}
                    placeholder="Leave blank for OTP-only login"
                  />
                </label>
              )}
              {error && <p className="error">{error}</p>}
              <button className="button" disabled={verifyOtp.isPending}>
                {verifyOtp.isPending ? 'Verifying…' : register ? 'Verify & create account' : 'Verify & sign in'}
              </button>
              <button
                type="button"
                className="button secondary"
                onClick={() => {
                  setStep('REQUEST');
                  setCode('');
                  setError('');
                }}
              >
                Change email / phone or resend OTP
              </button>
            </form>
          )
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              passwordLogin.mutate();
            }}
          >
            <label>
              Email or phone number
              <input
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                required
                placeholder="official@example.gov or phone"
              />
            </label>
            <label>
              Password
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                placeholder="At least 8 characters"
              />
            </label>
            {error && <p className="error">{error}</p>}
            <button className="button" disabled={passwordLogin.isPending}>
              {passwordLogin.isPending ? 'Please wait…' : 'Sign in'}
            </button>
          </form>
        )}

        <p className="auth-footer">
          {register ? 'Already registered?' : 'New to ResolveCheck?'}{' '}
          <Link to={register ? '/login' : '/register'}>
            {register ? 'Sign in with OTP' : 'Register with OTP'}
          </Link>
        </p>
      </div>
    </div>
  );
}

function Dashboard() {
  const { data, isLoading, error } = useQuery({ queryKey: ['cases'], queryFn: () => api.get('/cases') });
  if (isLoading) return <p>Loading your requests…</p>;
  if (error) return <p className="error">{error.message}</p>;

  const cases = data.cases || [];
  const inProgress = cases.filter((c) => ['UNDER_REVIEW', 'UNDER_PROCESS'].includes(normalizeLevel(c.administrativeStatus)));
  const completed = cases.filter((c) => normalizeLevel(c.administrativeStatus) === 'COMPLETED');

  return (
    <>
      <div className="page-title">
        <div>
          <p className="eyebrow">Citizen workspace</p>
          <h1>Your civic requests</h1>
          <p>Submit problems with photos and track official verification across all 4 stages.</p>
        </div>
        <Link className="button" to="/cases/new">
          <Plus size={17} /> Report issue
        </Link>
      </div>
      <div className="metrics">
        <div>
          <b>{cases.length}</b>
          <span>Total requests</span>
        </div>
        <div>
          <b>{inProgress.length}</b>
          <span>Under review / process</span>
        </div>
        <div>
          <b>{completed.length}</b>
          <span>Completed track posted</span>
        </div>
      </div>
      <CaseList cases={cases.slice(0, 6)} />
    </>
  );
}

function CaseList({ cases }) {
  if (!cases.length) {
    return (
      <div className="empty">
        <FileSearch size={30} />
        <h2>No requests yet</h2>
        <p>Start by posting a civic issue with valid photographs and department details.</p>
        <Link className="button" to="/cases/new">
          Submit your first request
        </Link>
      </div>
    );
  }

  return (
    <div className="list card">
      {cases.map((item) => {
        const level = normalizeLevel(item.administrativeStatus);
        return (
          <Link key={item._id} to={`/cases/${item._id}`} className="case-row">
            <div>
              <b>{item.title}</b>
              <small>
                {item.department || 'Department not specified'} · Updated{' '}
                {new Date(item.updatedAt).toLocaleDateString()}
              </small>
            </div>
            <div className="case-row-right">
              <Status value={level} />
              {item.status === 'ANALYZED' && item.resolutionCoverage != null && (
                <strong>{item.resolutionCoverage}% resolved</strong>
              )}
            </div>
          </Link>
        );
      })}
    </div>
  );
}

function Cases() {
  const { data, isLoading } = useQuery({ queryKey: ['cases'], queryFn: () => api.get('/cases') });
  return (
    <>
      <div className="page-title">
        <div>
          <p className="eyebrow">Request tracking</p>
          <h1>My requests</h1>
        </div>
        <Link className="button" to="/cases/new">
          <Plus size={17} /> Report issue
        </Link>
      </div>
      {isLoading ? <p>Loading…</p> : <CaseList cases={data.cases} />}
    </>
  );
}

function CaseForm() {
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const departments = useDepartments();
  const existing = useQuery({
    queryKey: ['case', id],
    queryFn: () => api.get(`/cases/${id}`).then((d) => d.case),
    enabled: !!id
  });

  const [saved, setSaved] = useState(false);
  const [geoError, setGeoError] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [coords, setCoords] = useState({ latitude: '', longitude: '' });
  const [evidence, setEvidence] = useState([]);

  const mutation = useMutation({
    mutationFn: (payload) => (id ? api.patch(`/cases/${id}`, payload) : api.post('/cases', payload)),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['cases'] });
      qc.invalidateQueries({ queryKey: ['case', id] });
      setSaved(true);
      if (!id) nav(`/cases/${data.case._id}`);
    }
  });

  useEffect(() => {
    setSaved(false);
    setUploadError('');
    const l = existing.data?.location;
    setCoords({
      latitude: existing.data?.latitude ?? (typeof l === 'object' ? l?.latitude ?? '' : ''),
      longitude: existing.data?.longitude ?? (typeof l === 'object' ? l?.longitude ?? '' : '')
    });
    setEvidence(existing.data?.citizenEvidence || []);
  }, [id, existing.data]);

  if (existing.isLoading) return <p>Loading request…</p>;
  const c = existing.data;
  const locked = Boolean(id && normalizeLevel(c?.administrativeStatus) !== 'SUBMITTED');

  const locate = () => {
    setGeoError('');
    if (!navigator.geolocation) return setGeoError('Browser location is unavailable. Enter an address manually.');
    navigator.geolocation.getCurrentPosition(
      ({ coords: point }) =>
        setCoords({ latitude: point.latitude.toFixed(6), longitude: point.longitude.toFixed(6) }),
      () => setGeoError('Location permission was not granted. Manual entry still works.')
    );
  };

  const handlePhotoUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    setUploadError('');
    setUploading(true);
    try {
      const uploaded = [];
      for (const file of files) {
        const content = await fileToDataUrl(file);
        const result = await api.post('/uploads', {
          fileName: file.name,
          fileType: file.type || 'image/jpeg',
          content,
          purpose: 'CITIZEN_PHOTO',
          ...(id ? { caseId: id } : {})
        });
        uploaded.push({
          documentId: result.file.documentId,
          url: result.file.url,
          title: result.file.fileName,
          fileName: result.file.fileName,
          fileType: result.file.fileType,
          fileSize: result.file.fileSize,
          evidenceType: 'BEFORE',
          validated: true
        });
      }
      setEvidence((current) => [...current, ...uploaded]);
    } catch (err) {
      setUploadError(err.message || 'Could not validate or upload selected photograph.');
    } finally {
      setUploading(false);
    }
  };

  const removePhoto = (idx) => {
    setEvidence((current) => current.filter((_, index) => index !== idx));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setUploadError('');
    if (!evidence.length) {
      setUploadError('Please upload at least one valid photograph showing the problem.');
      return;
    }
    const v = Object.fromEntries(new FormData(e.currentTarget));
    const { latitude, longitude, location: addressText, ...fields } = v;
    const payload = {
      ...fields,
      complaintText: v.complaintText,
      location: {
        address: addressText,
        ...(latitude !== '' ? { latitude: Number(latitude) } : {}),
        ...(longitude !== '' ? { longitude: Number(longitude) } : {})
      },
      citizenEvidence: evidence.map((entry) => ({
        ...(entry.documentId ? { documentId: entry.documentId } : {}),
        url: entry.url,
        title: entry.title || entry.fileName || 'Citizen photo',
        description: entry.description || '',
        fileName: entry.fileName,
        fileType: entry.fileType,
        fileSize: entry.fileSize,
        evidenceType: 'BEFORE',
        validated: true
      }))
    };
    mutation.mutate(payload);
  };

  return (
    <>
      <div className="page-title">
        <div>
          <p className="eyebrow">{id ? 'Edit request' : 'New civic request'}</p>
          <h1>{id ? c?.title : 'Report a civic problem'}</h1>
          <p>Select the responsible department, describe the issue, and attach valid photographs.</p>
        </div>
      </div>

      {locked && (
        <div className="awaiting-banner card">
          <Lock size={19} />
          <div>
            <b>Request locked for editing</b>
            <p>An official has already started reviewing this request, so original details cannot be changed.</p>
          </div>
        </div>
      )}

      <form className="card case-form" key={id || 'new'} onSubmit={handleSubmit}>
        <div className="grid">
          <label>
            Problem title
            <input
              name="title"
              defaultValue={c?.title}
              required
              minLength={3}
              disabled={locked}
              placeholder="e.g. Dirty road and overflowing drain near school"
            />
          </label>
          <label>
            Department
            <select name="department" defaultValue={c?.department || ''} required disabled={locked}>
              <option value="" disabled>
                Select department
              </option>
              {departments.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          </label>
          <label>
            Grievance reference ID (optional)
            <input
              name="grievanceId"
              defaultValue={c?.grievanceId}
              disabled={locked}
              placeholder="Optional local ward or portal ID"
            />
          </label>
          <label>
            Observed date
            <input
              name="submittedAt"
              type="date"
              disabled={locked}
              defaultValue={c?.submittedAt?.slice(0, 10)}
            />
          </label>
        </div>

        <fieldset className="location-fields" disabled={locked}>
          <legend>
            <MapPin size={16} aria-hidden="true" /> Problem location <span>(address or GPS)</span>
          </legend>
          <label>
            Address, street, ward, or landmark
            <input
              name="location"
              defaultValue={typeof c?.location === 'string' ? c.location : c?.location?.address}
              placeholder="Street name, ward number, or nearby landmark"
            />
          </label>
          <div className="grid">
            <label>
              Latitude
              <input
                name="latitude"
                value={coords.latitude}
                onChange={(e) => setCoords({ ...coords, latitude: e.target.value })}
                inputMode="decimal"
                placeholder="e.g. 17.3850"
              />
            </label>
            <label>
              Longitude
              <input
                name="longitude"
                value={coords.longitude}
                onChange={(e) => setCoords({ ...coords, longitude: e.target.value })}
                inputMode="decimal"
                placeholder="e.g. 78.4867"
              />
            </label>
          </div>
          <button type="button" className="button secondary locate-button" onClick={locate}>
            <MapPin size={16} /> Use my current location
          </button>
          {geoError && <p className="hint">{geoError}</p>}
        </fieldset>

        <label>
          Actual problem description
          <textarea
            name="complaintText"
            defaultValue={c?.complaintText}
            required
            minLength={5}
            rows={7}
            disabled={locked}
            placeholder="Describe each issue clearly (e.g. dirty road, blocked drainage, broken streetlight) and how long it has persisted."
          />
        </label>

        <section className="evidence-upload">
          <h2>
            <Camera size={18} /> Problem photographs (Required)
          </h2>
          <p className="hint">
            Upload valid JPEG, PNG, or WebP photos (minimum 32×32 px, up to 10 MB each). Each image is validated on the server before attaching.
          </p>
          {!locked && (
            <label className="dropzone">
              <input
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                onChange={handlePhotoUpload}
                disabled={uploading}
              />
              <span className="dropzone-title">
                {uploading ? 'Validating & uploading photograph…' : '+ Upload problem photographs'}
              </span>
              <span>JPEG, PNG, or WebP photos</span>
            </label>
          )}
          {uploadError && <p className="error">{uploadError}</p>}
          {evidence.length > 0 && (
            <div className="photo-grid" style={{ marginTop: 14 }}>
              {evidence.map((file, index) => {
                const thumbUrl = resolveMediaUrl(file.url);
                return (
                  <article className="photo-card" key={file.documentId || file.url || index}>
                    {thumbUrl && (
                      <img
                        src={thumbUrl}
                        alt={file.fileName || file.title}
                        className="photo-thumb"
                      />
                    )}
                    <div className="photo-meta">
                      <strong>{file.fileName || file.title}</strong>
                      <span className="badge-chip">Validated photo</span>
                      {!locked && (
                        <button
                          type="button"
                          className="text-button danger-link"
                          onClick={() => removePhoto(index)}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {mutation.error && <p className="error">{mutation.error.message}</p>}
        {!locked && (
          <div className="actions">
            <button className="button" disabled={mutation.isPending || uploading}>
              {mutation.isPending ? 'Submitting…' : id ? 'Save changes' : 'Submit request to officials'}
            </button>
            {saved && <span className="saved">Saved securely.</span>}
          </div>
        )}
      </form>
    </>
  );
}

function CaseDetails() {
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [verifyComment, setVerifyComment] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['case', id],
    queryFn: () => api.get(`/cases/${id}`)
  });

  const remove = useMutation({
    mutationFn: () => api.delete(`/cases/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cases'] });
      nav('/cases');
    }
  });

  const verifyCompletion = useMutation({
    mutationFn: (decision) => api.post(`/cases/${id}/verify-completion`, { decision, comment: verifyComment }),
    onSuccess: () => {
      setVerifyComment('');
      qc.invalidateQueries({ queryKey: ['case', id] });
      qc.invalidateQueries({ queryKey: ['cases'] });
    }
  });

  if (isLoading) return <p>Loading request…</p>;
  if (error) return <p className="error">{error.message}</p>;

  const { case: item, analysis, timeline = [] } = data;
  const level = normalizeLevel(item.administrativeStatus);
  const official = item.officialResponse || {};
  const factCheck = item.factCheck || {};
  const citizenEvidence = item.citizenEvidence || [];
  const officialEvidence = item.officialEvidence || [];
  const officialUpdates = item.officialUpdates || [];
  const canEditOrDelete = level === 'SUBMITTED';

  return (
    <>
      <div className="page-title">
        <div>
          <p className="eyebrow">{item.department || 'Department not specified'}</p>
          <h1>{item.title}</h1>
          <p>{item.grievanceId ? `Reference: ${item.grievanceId}` : `Request ID: ${item._id}`}</p>
          <Location item={item} />
        </div>
        <div className="actions">
          {canEditOrDelete && (
            <>
              <Link className="button secondary" to={`/cases/${id}/edit`}>
                Edit request
              </Link>
              <button
                className="danger"
                onClick={() => window.confirm('Delete this request and its uploaded photos?') && remove.mutate()}
              >
                <Trash2 size={16} /> Delete
              </button>
            </>
          )}
        </div>
      </div>

      <WorkflowStepper
        currentStatus={item.administrativeStatus}
        citizenVerification={item.citizenVerification}
      />

      <section className="card text-content fact-check-card">
        <div className="stepper-head">
          <h2>Official Fact-Check</h2>
          <Status value={factCheck.verdict || 'PENDING'} />
        </div>
        <p>
          {factCheck.summary || 'Officials have not recorded a field fact-check summary yet.'}
        </p>
        {factCheck.checkedAt && (
          <small className="hint">Checked on {new Date(factCheck.checkedAt).toLocaleString()}</small>
        )}
      </section>

      <div className="two-col" style={{ marginTop: 16 }}>
        <section className="card text-content">
          <h2>Original Problem Description</h2>
          <p>{item.complaintText || 'Not added yet.'}</p>
        </section>

        <section className="card text-content readonly-response">
          <h2>
            Completed Track <span>Official Record</span>
          </h2>
          <dl className="resolution-details">
            <div>
              <dt>Action taken</dt>
              <dd>{official.actionTaken || 'Pending official completion'}</dd>
            </div>
            <div>
              <dt>Official response</dt>
              <dd>{official.text || 'Awaiting official response'}</dd>
            </div>
            <div>
              <dt>Completion date</dt>
              <dd>
                {official.completionDate
                  ? new Date(official.completionDate).toLocaleDateString()
                  : 'Not completed yet'}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      <div className="two-col" style={{ marginTop: 16 }}>
        <PhotoGallery
          title="Citizen Submitted Photos (Before)"
          items={citizenEvidence}
          empty="No citizen photos attached."
        />
        <PhotoGallery
          title="Completed Track Proof (After / Documents)"
          items={officialEvidence}
          empty="Officials have not uploaded completion photos yet."
          isOfficial
        />
      </div>

      {officialUpdates.length > 0 && (
        <section className="card text-content" style={{ marginTop: 16 }}>
          <h2>Official Progress Updates</h2>
          <ul className="updates-list">
            {officialUpdates.map((upd, idx) => (
              <li key={upd._id || idx}>
                <div>
                  <strong>{upd.level ? upd.level.replace(/_/g, ' ') : 'Update'}</strong>
                  <p>{upd.text}</p>
                </div>
                <small>{upd.at ? new Date(upd.at).toLocaleString() : ''}</small>
              </li>
            ))}
          </ul>
        </section>
      )}

      {level === 'COMPLETED' && (
        <section className="card verification-panel">
          <h2>Verify Completion Outcome</h2>
          <p className="hint">
            Compare the Completed Track action and after-photos above against the real-world site.
            Conclude whether your issue is truly completed or still unresolved.
          </p>
          <label>
            Verification note (optional, required if disputing)
            <textarea
              rows={3}
              value={verifyComment}
              onChange={(e) => setVerifyComment(e.target.value)}
              placeholder="Share whether the work is satisfactory or what remains unfinished…"
            />
          </label>
          <div className="actions">
            <button
              type="button"
              className="button"
              disabled={verifyCompletion.isPending}
              onClick={() => verifyCompletion.mutate('CONFIRMED_COMPLETED')}
            >
              <CheckCircle2 size={16} /> Confirm Completed
            </button>
            <button
              type="button"
              className="danger"
              disabled={verifyCompletion.isPending}
              onClick={() => verifyCompletion.mutate('DISPUTED')}
            >
              <AlertTriangle size={16} /> Not Completed — Reopen for Review
            </button>
          </div>
          {verifyCompletion.error && <p className="error">{verifyCompletion.error.message}</p>}
        </section>
      )}

      <Timeline history={timeline} />

      {analysis ? (
        <Report analysis={analysis} id={id} />
      ) : (
        <section className="card analyze">
          <FileSearch size={28} />
          <div>
            <h2>Resolution analysis starts when the Completed Track is posted</h2>
            <p>
              ResolveCheck compares every reported issue in your complaint with the official completion
              track and calculates deterministic coverage.
            </p>
          </div>
        </section>
      )}
    </>
  );
}

function Report({ analysis, id, isAdmin = false }) {
  const [filter, setFilter] = useState('ALL');
  const [draft, setDraft] = useState('');
  const followup = useMutation({
    mutationFn: () => api.post(`/cases/${id}/followup`),
    onSuccess: (data) => setDraft(data.followup)
  });

  const visibleIssues = (analysis.issues || []).filter(
    (issue) => filter === 'ALL' || issue.status === filter
  );
  const copyDraft = async () => {
    if (draft) await navigator.clipboard?.writeText(draft);
  };

  return (
    <section className="report">
      <div className="report-hero">
        <div>
          <p className="eyebrow">Deterministic resolution assessment</p>
          <h2>{analysis.coverageScore}% resolution coverage</h2>
          <p>{analysis.summary}</p>
        </div>
        <div className="score" aria-label={`${analysis.coverageScore}% resolution coverage`}>
          {analysis.coverageScore}%
        </div>
      </div>

      <div className="report-controls" aria-label="Filter report issues">
        <span>Show:</span>
        {ISSUE_STATUS_FILTERS.map(([key, label]) => (
          <button
            key={key}
            className={filter === key ? 'filter active' : 'filter'}
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="issues" aria-live="polite">
        {visibleIssues.map((issue) => (
          <article className="card" key={issue.issueId}>
            <div className="issue-head">
              <div>
                <p className="eyebrow">{issue.category}</p>
                <h3>{issue.description}</h3>
              </div>
              <Status value={issue.status} />
            </div>
            <dl>
              <div>
                <dt>Response evidence</dt>
                <dd>{issue.responseEvidence}</dd>
              </div>
              <div>
                <dt>Why this result</dt>
                <dd>{issue.reason}</dd>
              </div>
              <div>
                <dt>Suggested next step</dt>
                <dd>{issue.recommendedAction}</dd>
              </div>
            </dl>
          </article>
        ))}
        {!visibleIssues.length && <p className="empty">No issues match this filter.</p>}
      </div>

      {!isAdmin && (
        <div className="card followup">
          <h2>Prepare a follow-up</h2>
          <p>Generate a neutral, editable draft based on any issues that still need attention.</p>
          <button className="button" onClick={() => followup.mutate()} disabled={followup.isPending}>
            {followup.isPending ? 'Preparing draft…' : 'Generate follow-up'}
          </button>
          {draft && (
            <>
              <button className="text-button copy-button" onClick={copyDraft}>
                <Copy size={15} aria-hidden="true" /> Copy draft
              </button>
              <textarea
                aria-label="Editable follow-up draft"
                rows={14}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
            </>
          )}
        </div>
      )}
    </section>
  );
}

function AdminDashboard() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: () => api.get('/admin/dashboard')
  });
  if (isLoading) return <p>Loading dashboard…</p>;
  if (error) return <p className="error">{error.message}</p>;

  const stats = data || {};
  return (
    <>
      <div className="page-title">
        <div>
          <p className="eyebrow">Official workspace</p>
          <h1>Authority Dashboard</h1>
          <p>Inspect citizen photos, verify facts, and advance cases through the 4-level pipeline.</p>
        </div>
        <Link className="button" to="/admin/cases">
          Open case queue <ArrowRight size={17} />
        </Link>
      </div>
      <div className="metrics metrics-four">
        <div>
          <b>{stats.submitted ?? 0}</b>
          <span>1. Submitted</span>
        </div>
        <div>
          <b>{stats.underReview ?? 0}</b>
          <span>2. Under review</span>
        </div>
        <div>
          <b>{stats.underProcess ?? 0}</b>
          <span>3. Under process</span>
        </div>
        <div>
          <b>{stats.completed ?? 0}</b>
          <span>4. Completed</span>
        </div>
      </div>
      <section className="card admin-callout">
        <ShieldCheck size={24} />
        <div>
          <h2>Fact-checked civic administration ({stats.total ?? 0} total cases, {stats.disputed ?? 0} disputed)</h2>
          <p>
            Review submitted citizen photographs, record your fact-check verdict, post process updates,
            and publish the Completed Track with photographic proof.
          </p>
        </div>
      </section>
    </>
  );
}

function AdminCases() {
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [levelFilter, setLevelFilter] = useState('');
  const departments = useDepartments();

  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-cases'],
    queryFn: () => api.get('/admin/cases')
  });
  if (isLoading) return <p>Loading case queue…</p>;
  if (error) return <p className="error">{error.message}</p>;

  const cases = (data?.cases || []).filter((item) => {
    const matchesSearch = `${item.title} ${item.department || ''} ${item.grievanceId || ''}`
      .toLowerCase()
      .includes(search.toLowerCase());
    const matchesDept = !departmentFilter || item.department === departmentFilter;
    const matchesLevel = !levelFilter || normalizeLevel(item.administrativeStatus) === levelFilter;
    return matchesSearch && matchesDept && matchesLevel;
  });

  return (
    <>
      <div className="page-title">
        <div>
          <p className="eyebrow">Official workspace</p>
          <h1>Case queue</h1>
          <p>Filter by department or review stage, inspect facts, and publish completed tracks.</p>
        </div>
      </div>

      <div className="filter-bar">
        <label className="search">
          <Search size={17} aria-hidden="true" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title, department, or ID"
            aria-label="Search cases"
          />
        </label>
        <select
          value={departmentFilter}
          onChange={(e) => setDepartmentFilter(e.target.value)}
          aria-label="Filter by department"
        >
          <option value="">All departments</option>
          {departments.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
        <select
          value={levelFilter}
          onChange={(e) => setLevelFilter(e.target.value)}
          aria-label="Filter by tracking level"
        >
          <option value="">All 4 stages</option>
          {WORKFLOW_STEPS.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      <div className="list card">
        {cases.length ? (
          cases.map((item) => (
            <Link key={item._id} to={`/admin/cases/${item._id}`} className="case-row">
              <div>
                <b>{item.title}</b>
                <small>
                  {item.department || 'Department not specified'} · {item.grievanceId || item._id}
                  {item.userId?.name ? ` · Citizen: ${item.userId.name}` : ''}
                </small>
                <Location item={item} />
              </div>
              <div className="case-row-right">
                <Status value={normalizeLevel(item.administrativeStatus)} />
                {item.citizenVerification?.status === 'DISPUTED' && <Status value="DISPUTED" />}
              </div>
            </Link>
          ))
        ) : (
          <p className="empty">No matching cases.</p>
        )}
      </div>
    </>
  );
}

function formatBytes(bytes) {
  return bytes ? (bytes < 1048576 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1048576).toFixed(1)} MB`) : '';
}

function CompletionEvidence({ files, assessments, onFiles, onCorrect, uploading }) {
  return (
    <section className="card completion-evidence">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Completed track proof</p>
          <h2>Official Completion Photos & Documents</h2>
          <p className="hint">
            Upload after-repair photographs, field inspection reports, or official documents. Images are stored and classified locally.
          </p>
        </div>
        <Paperclip size={21} />
      </div>
      <label className="dropzone">
        <input
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,application/pdf,text/plain"
          onChange={onFiles}
          disabled={uploading}
        />
        <span className="dropzone-title">
          {uploading ? 'Uploading and classifying…' : '+ Upload Completion Proof'}
        </span>
        <span>JPEG, PNG, WebP photos or PDF/Text reports up to 10 MB</span>
      </label>

      {files.length ? (
        <div className="evidence-cards">
          {files.map((file, index) => {
            const assessment =
              file.aiClassification ||
              assessments.find((entry) => entry.fileId === file._id || entry.fileId === file.fileName);
            const name = file.fileName || file.title || `Evidence ${index + 1}`;
            const classification = file.humanClassification || assessment?.classification || '';
            const safeUrl = resolveMediaUrl(file.url);
            const isImage = (file.fileType || '').startsWith('image/');

            return (
              <article className="evidence-card" key={file._id || name + index}>
                <div className="file-icon">
                  {safeUrl && isImage ? (
                    <img src={safeUrl} alt={name} className="evidence-mini-thumb" />
                  ) : (
                    <Paperclip size={18} />
                  )}
                </div>
                <div className="file-main">
                  <div className="file-title">
                    <strong>{name}</strong>
                    <span>{formatBytes(file.fileSize)}</span>
                  </div>
                  {safeUrl && (
                    <a href={safeUrl} target="_blank" rel="noreferrer" className="photo-link">
                      View stored file
                    </a>
                  )}
                  {assessment && (
                    <div className="suggestion">
                      <b>Detected type: {classificationLabels[assessment.classification] || assessment.classification}</b>
                      <span className="confidence">
                        {assessment.confidence != null ? `${Math.round(assessment.confidence * 100)}% confidence` : 'Classified'}
                      </span>
                      <p>{assessment.reason}</p>
                    </div>
                  )}
                  <label className="correction">
                    Classification
                    <select value={classification} onChange={(e) => onCorrect(file, e.target.value)}>
                      <option value="">Choose classification</option>
                      {Object.entries(classificationLabels).map(([value, label]) => (
                        <option value={value} key={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <p className="empty evidence-empty">No completion proof uploaded yet.</p>
      )}
    </section>
  );
}

function AdminCaseDetails() {
  const { id } = useParams();
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-case', id],
    queryFn: () => api.get(`/admin/cases/${id}`)
  });

  const [factVerdict, setFactVerdict] = useState('VERIFIED');
  const [factSummary, setFactSummary] = useState('');
  const [nextStage, setNextStage] = useState('UNDER_REVIEW');
  const [progressText, setProgressText] = useState('');
  const [progressLevel, setProgressLevel] = useState('UNDER_PROCESS');
  const [response, setResponse] = useState('');
  const [actionTaken, setActionTaken] = useState('');
  const [completionDate, setCompletionDate] = useState('');
  const [review, setReview] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const c = data?.case;
    if (!c) return;
    setNextStage(normalizeLevel(c.administrativeStatus));
    if (c.factCheck?.verdict && c.factCheck.verdict !== 'PENDING') {
      setFactVerdict(c.factCheck.verdict);
    }
    if (c.factCheck?.summary && !factSummary) {
      setFactSummary(c.factCheck.summary);
    }
  }, [data?.case]);

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ['admin-case', id] });
    qc.invalidateQueries({ queryKey: ['admin-cases'] });
    qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
    qc.invalidateQueries({ queryKey: ['cases'] });
  };

  const factCheckMutation = useMutation({
    mutationFn: () => api.patch(`/admin/cases/${id}/fact-check`, {
      verdict: factVerdict,
      summary: factSummary,
      nextStatus: nextStage === 'UNDER_PROCESS' ? 'UNDER_PROCESS' : 'UNDER_REVIEW'
    }),
    onSuccess: () => {
      setNotice('Fact-check saved and status updated.');
      invalidateAll();
    }
  });

  const statusMutation = useMutation({
    mutationFn: () => api.patch(`/admin/cases/${id}/status`, { administrativeStatus: nextStage }),
    onSuccess: () => {
      setNotice(`Stage updated to ${nextStage.replace(/_/g, ' ')}.`);
      invalidateAll();
    }
  });

  const updateMutation = useMutation({
    mutationFn: () => api.post(`/admin/cases/${id}/update`, { text: progressText, level: progressLevel }),
    onSuccess: () => {
      setProgressText('');
      setNotice('Progress update posted to citizen timeline.');
      invalidateAll();
    }
  });

  const publishCompleted = useMutation({
    mutationFn: (payload) => api.post(`/admin/cases/${id}/response`, payload),
    onSuccess: (result) => {
      qc.setQueryData(['admin-case', id], (prev) => ({ ...(prev || {}), ...result }));
      invalidateAll();
      setReview(false);
      setResponse('');
      setActionTaken('');
      setCompletionDate('');
      setNotice('Completed track published and analyzed.');
    }
  });

  if (isLoading) return <p>Loading case…</p>;
  if (error) return <p className="error">{error.message}</p>;

  const item = data?.case || data;
  const analysis = data?.analysis;
  const citizenEvidence = item.citizenEvidence || [];
  const official = item.officialResponse || {};
  const allEvidence = item.officialEvidence || [];
  const history = data?.history || [];

  const addFiles = async (e) => {
    const selected = Array.from(e.target.files || []);
    e.target.value = '';
    if (!selected.length) return;
    setUploadError('');
    setUploading(true);
    try {
      for (const file of selected) {
        const content = await fileToDataUrl(file);
        await api.post(`/admin/cases/${id}/evidence`, {
          fileName: file.name,
          fileType: file.type || 'application/octet-stream',
          fileSize: file.size,
          content
        });
      }
      invalidateAll();
    } catch (uploadErr) {
      setUploadError(uploadErr.message || 'Could not upload evidence file.');
    } finally {
      setUploading(false);
    }
  };

  const correct = (file, value) => {
    if (!file._id || !value) return;
    api.patch(`/admin/cases/${id}/evidence/${file._id}/classification`, { humanClassification: value })
      .then(invalidateAll);
  };

  const canPublishCompleted = response.trim() && actionTaken.trim() && completionDate;

  return (
    <>
      <div className="page-title">
        <div>
          <p className="eyebrow">{item.department || 'Official case review'}</p>
          <h1>{item.title}</h1>
          <Location item={item} />
          <div className="stepper-badges">
            <Status value={normalizeLevel(item.administrativeStatus)} />
            {item.factCheck?.verdict && <Status value={item.factCheck.verdict} />}
            {item.citizenVerification?.status && item.citizenVerification.status !== 'PENDING' && (
              <Status value={item.citizenVerification.status} />
            )}
          </div>
        </div>
        <Link className="button secondary" to="/admin/cases">
          Back to queue
        </Link>
      </div>

      {notice && (
        <div className="awaiting-banner card" role="status">
          <CheckCircle2 size={18} />
          <div>
            <b>{notice}</b>
          </div>
        </div>
      )}

      <WorkflowStepper
        currentStatus={item.administrativeStatus}
        citizenVerification={item.citizenVerification}
      />

      <div className="two-col" style={{ marginTop: 16 }}>
        <section className="card text-content">
          <h2>Citizen Problem Description</h2>
          <p>{item.complaintText || 'Not provided.'}</p>
        </section>
        <section className="card text-content">
          <h2>Current Completed Track</h2>
          <p>{official.text || 'No completed track published yet.'}</p>
          <p>
            <b>Action taken:</b> {official.actionTaken || 'Not provided'}
          </p>
        </section>
      </div>

      <div className="two-col" style={{ marginTop: 16 }}>
        <PhotoGallery
          title="Citizen Problem Photos (Inspect Facts)"
          items={citizenEvidence}
          empty="No citizen photos attached."
        />
        <section className="card text-content">
          <h2>Stage & Progress Controls</h2>
          <label className="stack-label">
            4-Level Tracking Stage
            <select value={nextStage} onChange={(e) => setNextStage(e.target.value)}>
              {WORKFLOW_STEPS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="button secondary"
            disabled={statusMutation.isPending}
            onClick={() => statusMutation.mutate()}
          >
            {statusMutation.isPending ? 'Updating…' : 'Update stage'}
          </button>

          <hr className="divider" />

          <label className="stack-label">
            Post Official Update (visible to citizen)
            <select value={progressLevel} onChange={(e) => setProgressLevel(e.target.value)}>
              <option value="UNDER_REVIEW">Under Review</option>
              <option value="UNDER_PROCESS">Under Process</option>
            </select>
            <textarea
              rows={3}
              value={progressText}
              onChange={(e) => setProgressText(e.target.value)}
              placeholder="e.g. Field crew dispatched to clear drainage blockages."
            />
          </label>
          <button
            type="button"
            className="button"
            disabled={!progressText.trim() || updateMutation.isPending}
            onClick={() => updateMutation.mutate()}
          >
            {updateMutation.isPending ? 'Posting…' : 'Post progress update'}
          </button>
          {(statusMutation.error || updateMutation.error) && (
            <p className="error">{(statusMutation.error || updateMutation.error).message}</p>
          )}
        </section>
      </div>

      <section className="card official-response">
        <h2>Step 1 — Fact-Check Verification</h2>
        <p>Inspect citizen photos and problem details, record whether the claim is accurate, and move to Under Review or Under Process.</p>
        <div className="grid">
          <label>
            Fact-check verdict
            <select value={factVerdict} onChange={(e) => setFactVerdict(e.target.value)}>
              <option value="VERIFIED">Verified — Issue Confirmed</option>
              <option value="NEEDS_CLARIFICATION">Needs Clarification</option>
              <option value="REJECTED">Invalid / Unsubstantiated</option>
            </select>
          </label>
        </div>
        <label>
          Fact-check findings
          <textarea
            rows={3}
            value={factSummary}
            onChange={(e) => setFactSummary(e.target.value)}
            placeholder="Summarize site verification / photographic fact-check findings…"
          />
        </label>
        <button
          type="button"
          className="button"
          disabled={factSummary.trim().length < 3 || factCheckMutation.isPending}
          onClick={() => factCheckMutation.mutate()}
        >
          {factCheckMutation.isPending ? 'Saving fact-check…' : 'Save fact-check'}
        </button>
        {factCheckMutation.error && <p className="error">{factCheckMutation.error.message}</p>}
      </section>

      <form
        className="card official-response"
        onSubmit={(e) => {
          e.preventDefault();
          setReview(true);
        }}
      >
        <h2>Step 2 — Publish Completed Track</h2>
        <p>Record the completed action, completion date, and after-photos. Publishing sets the case to Completed and runs deterministic coverage analysis.</p>
        <label>
          Action taken
          <textarea rows={3} required value={actionTaken} onChange={(e) => setActionTaken(e.target.value)} />
        </label>
        <label>
          Official completion response
          <textarea rows={4} required value={response} onChange={(e) => setResponse(e.target.value)} />
        </label>
        <label>
          Completion date
          <input type="date" required value={completionDate} onChange={(e) => setCompletionDate(e.target.value)} />
        </label>

        <CompletionEvidence
          files={allEvidence}
          assessments={analysis?.evidenceAssessments || []}
          onFiles={addFiles}
          onCorrect={correct}
          uploading={uploading}
        />
        {uploadError && <p className="error">{uploadError}</p>}

        {review ? (
          <div className="review-warning">
            <AlertTriangle size={19} />
            <div>
              <b>Confirm Completed Track submission</b>
              <p>This publishes the completed record to the citizen so they can verify completion.</p>
              <div className="actions">
                <button type="button" className="button secondary" onClick={() => setReview(false)}>
                  Keep editing
                </button>
                <button
                  type="button"
                  className="button"
                  onClick={() => publishCompleted.mutate({ text: response, actionTaken, completionDate })}
                  disabled={!canPublishCompleted || publishCompleted.isPending}
                >
                  {publishCompleted.isPending ? 'Publishing…' : 'Confirm & publish completed track'}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="actions">
            <button type="submit" className="button" disabled={!canPublishCompleted}>
              Review & publish completed track
            </button>
          </div>
        )}
        {publishCompleted.error && <p className="error">{publishCompleted.error.message}</p>}
      </form>

      {analysis && <Report analysis={analysis} id={id} isAdmin />}
      <Timeline history={history} />
    </>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Auth />} />
      <Route path="/register" element={<Auth register />} />
      <Route path="/dashboard" element={<Protected><Dashboard /></Protected>} />
      <Route path="/cases" element={<Protected><Cases /></Protected>} />
      <Route path="/cases/new" element={<Protected><CaseForm /></Protected>} />
      <Route path="/cases/:id" element={<Protected><CaseDetails /></Protected>} />
      <Route path="/cases/:id/edit" element={<Protected><CaseForm /></Protected>} />
      <Route path="/admin" element={<AdminOnly><AdminDashboard /></AdminOnly>} />
      <Route path="/admin/cases" element={<AdminOnly><AdminCases /></AdminOnly>} />
      <Route path="/admin/cases/:id" element={<AdminOnly><AdminCaseDetails /></AdminOnly>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
