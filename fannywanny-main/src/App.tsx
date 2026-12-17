import { FormEvent, useEffect, useMemo, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  Chrome,
  CircleHelp,
  Copy,
  Cpu,
  Download,
  Gamepad2,
  Globe2,
  Grid2X2,
  Home,
  Link2,
  LockKeyhole,
  Menu,
  MessageSquare,
  Monitor,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Puzzle,
  RotateCw,
  Search,
  Settings,
  ShieldCheck,

  Sparkles,
  Star,
  Terminal,
  Trash2,
  UserCircle2,
  X,
  Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import ChatWorkspace from '@/components/ChatWorkspace';
import { supabase } from '@/lib/supabase';

type Engine = 'scramjet' | 'ultraviolet';
type Panel = 'home' | 'browse' | 'chat' | 'extensions' | 'settings';

type NavItem = {
  label: string;
  icon: LucideIcon;
  panel: Panel;
};

type Extension = {
  id: number;
  name: string;
  description: string;
  color: string;
  initials: string;
};

const navItems: NavItem[] = [
  { label: 'Home', icon: Home, panel: 'home' },
  { label: 'Chat', icon: MessageSquare, panel: 'chat' },
  { label: 'Games', icon: Gamepad2, panel: 'browse' },
  { label: 'Extensions', icon: Puzzle, panel: 'extensions' },
];

const quickLinks: { label: string; detail: string; icon: LucideIcon; tint: string; url?: string; panel?: Panel }[] = [
  { label: 'YouTube', detail: 'Watch something new', icon: Monitor, tint: 'red', url: 'https://youtube.com' },
  { label: 'Google', detail: 'Search the web', icon: Globe2, tint: 'blue', url: 'https://google.com' },
  { label: 'Discord', detail: 'Catch up with friends', icon: MessageSquare, tint: 'violet', panel: 'chat' },
  { label: 'GitHub', detail: 'Open your projects', icon: Terminal, tint: 'slate', url: 'https://github.com' },
];

const initialExtensions: Extension[] = [
  { id: 1, name: 'Fanny Shield', description: 'Private browsing controls', color: '#2f7df6', initials: 'FS' },
  { id: 2, name: 'Tab Tidy', description: 'Keep your workspace clear', color: '#22c7a5', initials: 'TT' },
];

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [activePanel, setActivePanel] = useState<Panel>('home');
  const [engine, setEngine] = useState<Engine>('scramjet');
  const [address, setAddress] = useState<string>('');
  const [activeUrl, setActiveUrl] = useState<string>('');
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [showExtensionStore, setShowExtensionStore] = useState<boolean>(false);
  const [showDeployGuide, setShowDeployGuide] = useState<boolean>(false);
  const [extensions, setExtensions] = useState<Extension[]>(initialExtensions);
  const [extensionUrl, setExtensionUrl] = useState<string>('');
  const [notice, setNotice] = useState<string>('');

  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getSession().then(({ data, error }) => {
      if (error) showNotice(`Could not restore sign-in: ${error.message}`);
      setUser(data.session?.user ?? null);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);

  const engineLabel = engine === 'scramjet' ? 'Scramjet' : 'Ultraviolet';
  const engineDescription = engine === 'scramjet'
    ? 'Fast, interception-based browsing'
    : 'Classic service-worker browsing';

  const currentLocation = useMemo<string>(() => {
    if (!activeUrl) return 'fanny://home';
    return `${engine === 'scramjet' ? 'scram' : 'uv'}://session/${activeUrl.replace(/^https?:\/\//, '')}`;
  }, [activeUrl, engine]);

  function showNotice(message: string): void {
    setNotice(message);
    window.setTimeout(() => setNotice(''), 2800);
  }

  function normalizeUrl(value: string): string {
    const trimmed = value.trim();
    if (!trimmed) return '';
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    if (trimmed.includes('.') && !trimmed.includes(' ')) return `https://${trimmed}`;
    return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
  }

  function navigate(value: string): void {
    const nextUrl = normalizeUrl(value);
    if (!nextUrl) return;
    setAddress(nextUrl);
    setActiveUrl(nextUrl);
    setActivePanel('browse');
    showNotice(`Opening with ${engineLabel}`);
  }

  function handleAddressSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    navigate(address);
  }


  function handleInstallExtension(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!extensionUrl.trim()) return;
    const id = Date.now();
    const host = extensionUrl.replace(/^https?:\/\//, '').split('/')[0] || 'Custom extension';
    const initials = host.slice(0, 2).toUpperCase();
    setExtensions((current) => [
      ...current,
      {
        id,
        name: host.replace(/^www\./, '').split('.')[0],
        description: 'Added to this Fanny workspace',
        color: '#3d8bff',
        initials,
      },
    ]);
    setExtensionUrl('');
    setShowExtensionStore(false);
    showNotice('Extension added to Fanny');
  }

  function removeExtension(id: number): void {
    setExtensions((current) => current.filter((extension) => extension.id !== id));
    showNotice('Extension removed');
  }

  function selectPanel(panel: Panel): void {
    setActivePanel(panel);
    if (panel === 'extensions') setShowExtensionStore(false);
    if (panel === 'settings') setShowSettings(true);
  }

  async function signOut(): Promise<void> {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) showNotice(`Could not sign out: ${error.message}`);
  }

  return (
    <div className="fanny-app">
      <div className="ambient ambient-one" />
      <div className="ambient ambient-two" />

      <header className="browser-bar">
        <div className="browser-controls">
          <button className="chrome-icon-button" type="button" onClick={() => setSidebarOpen((open) => !open)} aria-label={sidebarOpen ? 'Close sidebar' : 'Open sidebar'}>
            {sidebarOpen ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
          </button>
          <button className="chrome-icon-button disabled" type="button" aria-label="Go back"><ArrowLeft size={17} /></button>
          <button className="chrome-icon-button disabled" type="button" aria-label="Go forward"><ArrowRight size={17} /></button>
          <button className="chrome-icon-button" type="button" onClick={() => setAddress(activeUrl || '')} aria-label="Refresh"><RotateCw size={17} /></button>
        </div>

        <form className="address-bar" onSubmit={handleAddressSubmit}>
          <LockKeyhole size={14} />
          <input aria-label="Address" value={address || currentLocation} onChange={(event) => setAddress(event.target.value)} onFocus={(event) => event.currentTarget.select()} />
          <button type="button" className="address-star" aria-label="Save page" onClick={() => showNotice('Saved to quick access')}><Star size={16} /></button>
        </form>

        <div className="browser-actions">
          <button className="store-button" type="button" onClick={() => setShowExtensionStore(true)}><Chrome size={16} /><span>Chrome Web Store</span></button>
          <button className="chrome-icon-button" type="button" onClick={() => showNotice('No updates right now')} aria-label="Apps"><Grid2X2 size={17} /></button>
          <button className="chrome-icon-button" type="button" onClick={() => setShowDeployGuide(true)} aria-label="Menu"><Menu size={18} /></button>
          <button className="profile-button" type="button" onClick={() => setActivePanel('chat')}><UserCircle2 size={16} /><span>{user?.user_metadata.username ?? 'Sign in'}</span></button>
        </div>
      </header>

      <div className="workspace">
        <aside className={`sidebar ${sidebarOpen ? '' : 'sidebar-collapsed'}`}>
          <div className="brand-lockup">
            <div className="brand-mark"><Sparkles size={16} /></div>
            {sidebarOpen && <><div className="brand-wordmark">fanny</div><img className="brand-character" src="/Tpot_renders0004.webp" alt="Fanny character" /></>}
          </div>

          {sidebarOpen && <button className="new-tab-button" type="button" onClick={() => { setActivePanel('home'); setActiveUrl(''); setAddress(''); }}><Plus size={17} /><span>New tab</span><span className="new-tab-key">⌘ T</span></button>}

          <nav className="sidebar-nav" aria-label="Primary navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activePanel === item.panel && !(item.panel === 'browse' && !activeUrl);
              return (
                <button className={`nav-item ${active ? 'active' : ''}`} type="button" key={item.label} onClick={() => selectPanel(item.panel)} title={item.label}>
                  <Icon size={18} />
                  {sidebarOpen && <span>{item.label}</span>}
                  {item.label === 'Extensions' && sidebarOpen && <span className="nav-badge">{extensions.length}</span>}
                </button>
              );
            })}
          </nav>

          {sidebarOpen && <div className="sidebar-lower">
            <div className="sidebar-divider" />
            <button className="nav-item settings-item" type="button" onClick={() => selectPanel('settings')}><Settings size={18} /><span>Settings</span></button>
            <button className="help-card" type="button" onClick={() => showNotice('Fanny is ready for your next tab')}><CircleHelp size={17} /><span><strong>Need a hand?</strong><small>Open Fanny help</small></span><ChevronRight size={15} /></button>
            <div className="sidebar-footer"><span className="status-dot" />{engineLabel} connected</div>
          </div>}
        </aside>

        <main className="main-stage">
          {!sidebarOpen && <button className="floating-sidebar-button" type="button" onClick={() => setSidebarOpen(true)} aria-label="Open sidebar"><PanelLeftOpen size={18} /></button>}
          <div className="stage-grid" />

          {activePanel === 'home' && <HomePanel engineLabel={engineLabel} engineDescription={engineDescription} extensionsCount={extensions.length} onNavigate={navigate} onOpenPanel={setActivePanel} onOpenStore={() => setShowExtensionStore(true)} onOpenSettings={() => setShowSettings(true)} />}
          {activePanel === 'browse' && <BrowsePanel url={activeUrl} engineLabel={engineLabel} engine={engine} onBack={() => setActivePanel('home')} />}
          {activePanel === 'chat' && <ChatWorkspace user={user} onSignOut={signOut} />}
          {activePanel === 'extensions' && <ExtensionsPanel extensions={extensions} onOpenStore={() => setShowExtensionStore(true)} onRemove={removeExtension} />}
          {activePanel === 'settings' && <SettingsPanel engine={engine} onEngineChange={setEngine} onOpenDeploy={() => setShowDeployGuide(true)} />}
        </main>
      </div>

      {showSettings && <SettingsDrawer engine={engine} onEngineChange={setEngine} onClose={() => setShowSettings(false)} onOpenDeploy={() => { setShowSettings(false); setShowDeployGuide(true); }} />}
      {showExtensionStore && <ExtensionStore extensions={extensions} extensionUrl={extensionUrl} onExtensionUrlChange={setExtensionUrl} onInstall={handleInstallExtension} onClose={() => setShowExtensionStore(false)} />}
      {showDeployGuide && <DeployGuide onClose={() => setShowDeployGuide(false)} />}
      {notice && <div className="toast"><Check size={16} />{notice}</div>}
    </div>
  );
}

type HomePanelProps = {
  engineLabel: string;
  engineDescription: string;
  extensionsCount: number;
  onNavigate: (value: string) => void;
  onOpenPanel: (panel: Panel) => void;
  onOpenStore: () => void;
  onOpenSettings: () => void;
};

function HomePanel({ engineLabel, engineDescription, extensionsCount, onNavigate, onOpenPanel, onOpenStore, onOpenSettings }: HomePanelProps) {
  const [search, setSearch] = useState<string>('');

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    onNavigate(search);
  }

  return (
    <section className="home-panel page-enter">
      <div className="hero-copy">
        <div className="hero-brand-lockup"><span>fanny</span><img src="/Tpot_renders0004.webp" alt="Fanny character" /></div>
        <p>Your private little corner of the internet, built for focus and fun.</p>
      </div>

      <form className="hero-search" onSubmit={handleSubmit}>
        <Search size={20} />
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search or enter a web address" aria-label="Search or enter a web address" />
        <button type="submit" aria-label="Search"><ArrowUpRight size={20} /></button>
      </form>

      <div className="quick-launch-grid">
        {quickLinks.map((link) => {
          const Icon = link.icon;
          return <button className="quick-card" type="button" key={link.label} title={link.label} aria-label={`Open ${link.label}`} onClick={() => link.panel ? onOpenPanel(link.panel) : onNavigate(link.url ?? '')}><span className={`quick-icon ${link.tint}`}><Icon size={19} /></span><span className="quick-card-copy"><strong>{link.label}</strong><small>{link.detail}</small></span><ArrowUpRight className="quick-arrow" size={16} /></button>;
        })}
      </div>

      <div className="home-bottom-grid">
        <div className="feature-card engine-card">
          <div className="feature-card-top"><span className="mini-icon blue"><Zap size={17} /></span><span className="live-pill"><span />Live</span></div>
          <div><span className="card-kicker">Browsing engine</span><h2>{engineLabel}</h2><p>{engineDescription}</p></div>
          <button className="text-button" type="button" onClick={onOpenSettings}>Change engine <ChevronRight size={15} /></button>
        </div>
        <div className="feature-card extension-card">
          <div className="feature-card-top"><span className="mini-icon aqua"><Puzzle size={17} /></span><span className="card-count">{extensionsCount} installed</span></div>
          <div><span className="card-kicker">Your workspace</span><h2>Make it yours</h2><p>Add tools from the Chrome Web Store.</p></div>
          <button className="text-button" type="button" onClick={onOpenStore}>Open extensions <ChevronRight size={15} /></button>
        </div>
      </div>

      <div className="privacy-note"><ShieldCheck size={16} /><span><strong>Fanny privacy layer</strong> keeps each session isolated from your regular browser.</span><button type="button" onClick={onOpenSettings}>Review settings</button></div>
    </section>
  );
}

type BrowsePanelProps = { url: string; engineLabel: string; engine: Engine; onBack: () => void };

function BrowsePanel({ url, engineLabel, engine, onBack }: BrowsePanelProps) {
  const displayUrl = url || 'your next destination';
  const scramjetEndpoint = import.meta.env.VITE_SCRAMJET_URL;
  const frameUrl = scramjetEndpoint && engine === 'scramjet'
    ? `${scramjetEndpoint.replace(/\/+$/, '')}/?url=${encodeURIComponent(url)}`
    : '';
  return <section className="browse-panel page-enter">
    <div className="browse-header"><div><span className="eyebrow"><span className="eyebrow-dot" />{engineLabel} session</span><h1>Ready when you are.</h1></div><button className="secondary-button" type="button" onClick={onBack}><Home size={16} />Back home</button></div>
    <div className="session-card">
      <div className="session-top"><div className="session-window-controls"><span /><span /><span /></div><span className="session-address"><LockKeyhole size={13} />{displayUrl}</span><span className="session-signal"><span />{frameUrl ? 'In-app' : 'Not connected'}</span></div>
      {frameUrl
        ? <iframe className="proxy-frame" title={`${engineLabel} browsing session`} src={frameUrl} referrerPolicy="no-referrer" allow="autoplay; fullscreen; picture-in-picture" />
        : <div className="session-content"><div className="session-orbit"><div className="orbit-dot" /><Globe2 size={34} /></div><h2>{engine === 'scramjet' ? 'Connect your Scramjet backend' : 'Ultraviolet is not configured'}</h2><p>{engine === 'scramjet' ? 'Set VITE_SCRAMJET_URL to an HTTPS Scramjet frontend that accepts the target page in its url query parameter. Once configured, pages load in this isolated browser frame.' : 'The Ultraviolet transport has not been configured for this app. Switch to Scramjet or connect its frontend endpoint.'}</p><div className="session-actions"><span className="session-note"><ShieldCheck size={15} />Pages are framed inside Fanny</span></div></div>}
    </div>
  </section>;
}

type ExtensionsPanelProps = { extensions: Extension[]; onOpenStore: () => void; onRemove: (id: number) => void };

function ExtensionsPanel({ extensions, onOpenStore, onRemove }: ExtensionsPanelProps) {
  return <section className="extensions-panel page-enter"><div className="section-heading"><div><span className="eyebrow"><span className="eyebrow-dot" />Personalize your session</span><h1>Extensions</h1><p>Keep your favorite tools close without leaving your Fanny workspace.</p></div><button className="primary-button" type="button" onClick={onOpenStore}><Chrome size={17} />Chrome Web Store</button></div><div className="extension-list">{extensions.map((extension) => <div className="extension-row" key={extension.id}><span className="extension-logo" style={{ background: extension.color }}>{extension.initials}</span><span className="extension-row-copy"><strong>{extension.name}</strong><small>{extension.description}</small></span><span className="extension-ready"><Check size={14} />Ready</span><button className="icon-danger" type="button" onClick={() => onRemove(extension.id)} aria-label={`Remove ${extension.name}`}><Trash2 size={16} /></button></div>)}</div><div className="extension-disclaimer"><ShieldCheck size={18} /><div><strong>Sandboxed by design</strong><p>Fanny stores extension shortcuts in this workspace. Full Chrome extension execution still requires a browser-side extension bridge and permissions review.</p></div></div></section>;
}

type SettingsPanelProps = { engine: Engine; onEngineChange: (engine: Engine) => void; onOpenDeploy: () => void };

function SettingsPanel({ engine, onEngineChange, onOpenDeploy }: SettingsPanelProps) {
  return <section className="settings-panel page-enter"><div className="section-heading"><div><span className="eyebrow"><span className="eyebrow-dot" />Tune your workspace</span><h1>Settings</h1><p>Choose the browsing layer that powers your Fanny session.</p></div><button className="secondary-button" type="button" onClick={onOpenDeploy}><Terminal size={16} />Deployment notes</button></div><div className="settings-grid"><div className="settings-card"><div className="settings-card-heading"><span className="mini-icon blue"><Cpu size={17} /></span><div><strong>Proxy engine</strong><small>Switch the client-side rewriting layer</small></div></div><EngineChoice engine="scramjet" activeEngine={engine} onSelect={onEngineChange} /><EngineChoice engine="ultraviolet" activeEngine={engine} onSelect={onEngineChange} /></div><div className="settings-card"><div className="settings-card-heading"><span className="mini-icon aqua"><ShieldCheck size={17} /></span><div><strong>Session safety</strong><small>Recommended defaults for shared devices</small></div></div><ToggleRow label="Isolated session" detail="Keep proxy tabs separate" enabled /><ToggleRow label="Block popups" detail="Quiet noisy pages" enabled /><ToggleRow label="Remember history" detail="Keep this workspace temporary" enabled={false} /></div></div></section>;
}

type EngineChoiceProps = { engine: Engine; activeEngine: Engine; onSelect: (engine: Engine) => void };

function EngineChoice({ engine, activeEngine, onSelect }: EngineChoiceProps) {
  const active = engine === activeEngine;
  const isScramjet = engine === 'scramjet';
  return <button className={`engine-choice ${active ? 'selected' : ''}`} type="button" onClick={() => onSelect(engine)}><span className={`engine-logo ${isScramjet ? 'scramjet-logo' : 'uv-logo'}`}>{isScramjet ? 'S' : 'U'}</span><span><strong>{isScramjet ? 'Scramjet' : 'Ultraviolet'}</strong><small>{isScramjet ? 'Modern interception-based proxy' : 'Classic service-worker proxy'}</small></span><span className="engine-check">{active && <Check size={15} />}</span></button>;
}

type ToggleRowProps = { label: string; detail: string; enabled: boolean };

function ToggleRow({ label, detail, enabled }: ToggleRowProps) {
  return <div className="toggle-row"><span><strong>{label}</strong><small>{detail}</small></span><span className={`toggle ${enabled ? 'on' : ''}`}><span /></span></div>;
}

type SettingsDrawerProps = { engine: Engine; onEngineChange: (engine: Engine) => void; onClose: () => void; onOpenDeploy: () => void };

function SettingsDrawer({ engine, onEngineChange, onClose, onOpenDeploy }: SettingsDrawerProps) {
  return <div className="modal-backdrop" onMouseDown={onClose}><aside className="drawer" onMouseDown={(event) => event.stopPropagation()}><div className="drawer-heading"><div><span className="eyebrow"><span className="eyebrow-dot" />Workspace controls</span><h2>Settings</h2></div><button className="close-button" type="button" onClick={onClose} aria-label="Close settings"><X size={18} /></button></div><div className="drawer-section"><span className="drawer-label">Browsing engine</span><p className="drawer-helper">Choose what Fanny uses to rewrite web pages.</p><EngineChoice engine="scramjet" activeEngine={engine} onSelect={onEngineChange} /><EngineChoice engine="ultraviolet" activeEngine={engine} onSelect={onEngineChange} /></div><div className="drawer-section"><span className="drawer-label">Connection status</span><div className="connection-status"><span className="status-dot" /><span><strong>Client ready</strong><small>Transport server still needs to be connected for live proxied pages.</small></span></div></div><button className="drawer-link" type="button" onClick={onOpenDeploy}><Terminal size={16} />View Netlify setup notes<ChevronRight size={15} /></button></aside></div>;
}

type ExtensionStoreProps = { extensions: Extension[]; extensionUrl: string; onExtensionUrlChange: (value: string) => void; onInstall: (event: FormEvent<HTMLFormElement>) => void; onClose: () => void };

function ExtensionStore({ extensions, extensionUrl, onExtensionUrlChange, onInstall, onClose }: ExtensionStoreProps) {
  return <div className="modal-backdrop" onMouseDown={onClose}><div className="store-modal" onMouseDown={(event) => event.stopPropagation()}><div className="store-heading"><div><span className="eyebrow"><span className="eyebrow-dot" />Personalize Fanny</span><h2>Chrome Web Store</h2><p>Add a trusted extension shortcut to this workspace.</p></div><button className="close-button" type="button" onClick={onClose} aria-label="Close extension store"><X size={18} /></button></div><form className="extension-url-form" onSubmit={onInstall}><Link2 size={17} /><input value={extensionUrl} onChange={(event) => onExtensionUrlChange(event.target.value)} placeholder="Paste a Chrome Web Store link" aria-label="Chrome Web Store link" /><button type="submit"><Download size={16} />Add</button></form><div className="store-section-heading"><span>Installed in this workspace</span><span>{extensions.length} tools</span></div><div className="store-installed">{extensions.slice(-3).map((extension) => <div className="installed-chip" key={extension.id}><span style={{ background: extension.color }}>{extension.initials}</span><strong>{extension.name}</strong><Check size={14} /></div>)}</div><div className="store-note"><ShieldCheck size={16} /><span>Only add extensions you trust. Fanny does not grant website-wide permissions automatically.</span></div></div></div>;
}

function DeployGuide({ onClose }: { onClose: () => void }) {
  return <div className="modal-backdrop" onMouseDown={onClose}><div className="deploy-modal" onMouseDown={(event) => event.stopPropagation()}><div className="store-heading"><div><span className="eyebrow"><span className="eyebrow-dot" />Ready for Netlify</span><h2>Finish the proxy connection</h2><p>Fanny's polished client can live on Netlify. A separate always-on transport server is required for live Scramjet or Ultraviolet browsing.</p></div><button className="close-button" type="button" onClick={onClose} aria-label="Close deployment notes"><X size={18} /></button></div><div className="deploy-steps"><DeployStep number="01" title="Publish the Fanny client" detail="Connect the fanny5566 repository to Netlify and use the default Vite build settings." /><DeployStep number="02" title="Host the transport server" detail="Run the selected engine's Wisp or Bare transport on a Node host with HTTPS. Netlify Functions are not a replacement for this persistent connection." /><DeployStep number="03" title="Point the client at it" detail="Set the transport URL in your proxy configuration, then register the service worker from the same HTTPS domain." /></div><div className="deploy-warning"><Terminal size={17} /><div><strong>About libcurl</strong><p>libcurl is native server software, not a browser package. It cannot be bundled into a static Netlify site; use it in a separate backend if your transport needs it.</p></div></div><button className="copy-button" type="button" onClick={() => { navigator.clipboard?.writeText('Build command: npm run build\nPublish directory: dist'); }}><Copy size={15} />Copy Netlify build settings</button></div></div>;
}

function DeployStep({ number, title, detail }: { number: string; title: string; detail: string }) {
  return <div className="deploy-step"><span>{number}</span><div><strong>{title}</strong><p>{detail}</p></div></div>;
}

export default App;
