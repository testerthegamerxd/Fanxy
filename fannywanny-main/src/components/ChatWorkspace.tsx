import { FormEvent, useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  ArrowUp,
  AudioLines,
  Camera,
  Check,
  Hash,
  LogOut,
  Mic,
  MicOff,
  Plus,
  Shield,
  ShieldAlert,
  Users,
  Video,
  VideoOff,
  Volume2,
  X,
} from 'lucide-react';
import { supabase, supabaseConfigured } from '@/lib/supabase';

type AccountStatus = {
  id: string;
  username: string;
  display_name: string;
  role: 'member' | 'admin';
  site_banned: boolean;
  ban_reason: string | null;
};

type Server = {
  id: string;
  name: string;
  description: string;
  owner_id: string;
};

type Membership = { server_id: string; role: string };
type ChatMessage = { id: string; server_id: string; author_id: string; body: string; created_at: string };
type PublicProfile = { id: string; username: string; display_name: string };
type ModerationUser = AccountStatus & { created_at: string };
type CallSignal =
  | { kind: 'offer' | 'answer'; description: RTCSessionDescriptionInit }
  | { kind: 'candidate'; candidate: RTCIceCandidateInit };

type Props = {
  user: User | null;
  onSignOut: () => Promise<void>;
};

const usernamePattern = /^[a-zA-Z0-9_]{3,32}$/;
const accountEmail = (username: string) => `${username.trim().toLowerCase()}@members.fanny.chat`;

export default function ChatWorkspace({ user, onSignOut }: Props) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [profile, setProfile] = useState<AccountStatus | null>(null);
  const [servers, setServers] = useState<Server[]>([]);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [activeServerId, setActiveServerId] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [profiles, setProfiles] = useState<Record<string, PublicProfile>>({});
  const [draft, setDraft] = useState('');
  const [serverName, setServerName] = useState('');
  const [showCreateServer, setShowCreateServer] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  const [moderationUsers, setModerationUsers] = useState<ModerationUser[]>([]);
  const [banReason, setBanReason] = useState('');
  const [callActive, setCallActive] = useState(false);
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [microphoneEnabled, setMicrophoneEnabled] = useState(true);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const localStream = useRef<MediaStream | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const activeServer = servers.find((server) => server.id === activeServerId);
  const joinedIds = new Set(memberships.map((membership) => membership.server_id));
  const joinedServers = servers.filter((server) => joinedIds.has(server.id));
  const discoverableServers = servers.filter((server) => !joinedIds.has(server.id));

  useEffect(() => {
    if (!user || !supabase) {
      setProfile(null);
      return;
    }

    let active = true;
    void supabase.rpc('get_my_account_status').then(({ data, error: requestError }) => {
      if (!active) return;
      if (requestError) {
        setError(requestError.message);
        return;
      }
      const status = (Array.isArray(data) ? data[0] : data) as AccountStatus | null;
      setProfile(status);
    });

    return () => { active = false; };
  }, [user]);

  useEffect(() => {
    if (!user || !supabase || profile?.site_banned) {
      setServers([]);
      setMemberships([]);
      return;
    }

    let active = true;
    const accountId = user.id;
    const client = supabase;
    async function loadServers() {
      const [{ data: serverData, error: serverError }, { data: membershipData, error: membershipError }] = await Promise.all([
        client.from('servers').select('id,name,description,owner_id').order('created_at', { ascending: true }),
        client.from('server_members').select('server_id,role').eq('user_id', accountId),
      ]);
      if (!active) return;
      if (serverError || membershipError) {
        setError(serverError?.message ?? membershipError?.message ?? 'Could not load servers.');
        return;
      }
      const nextServers = (serverData ?? []) as Server[];
      const nextMemberships = (membershipData ?? []) as Membership[];
      setServers(nextServers);
      setMemberships(nextMemberships);
      setActiveServerId((current) => current && nextMemberships.some((membership) => membership.server_id === current)
        ? current
        : nextMemberships[0]?.server_id ?? '');
    }
    void loadServers();
    return () => { active = false; };
  }, [user, profile?.site_banned]);

  useEffect(() => {
    if (!supabase || !user || !activeServerId) {
      setMessages([]);
      return;
    }

    let active = true;
    const client = supabase;
    const channel = client.channel(`messages:${activeServerId}`);
    async function loadMessages() {
      const { data, error: requestError } = await client
        .from('messages')
        .select('id,server_id,author_id,body,created_at')
        .eq('server_id', activeServerId)
        .order('created_at', { ascending: true })
        .limit(100);
      if (!active) return;
      if (requestError) {
        setError(requestError.message);
        return;
      }
      const nextMessages = (data ?? []) as ChatMessage[];
      setMessages(nextMessages);
      setProfiles({});
      const authorIds = [...new Set(nextMessages.map((message) => message.author_id))];
      if (authorIds.length) {
        const { data: profileData, error: profileError } = await client
          .from('profiles')
          .select('id,username,display_name')
          .in('id', authorIds);
        if (!active) return;
        if (profileError) {
          setError(profileError.message);
          return;
        }
        setProfiles(Object.fromEntries(((profileData ?? []) as PublicProfile[]).map((item) => [item.id, item])));
      }
    }

    void loadMessages();
    channel
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `server_id=eq.${activeServerId}` }, (event) => {
        const newMessage = event.new as ChatMessage;
        setMessages((current) => current.some((message) => message.id === newMessage.id) ? current : [...current, newMessage]);
        void client.from('profiles').select('id,username,display_name').eq('id', newMessage.author_id).maybeSingle().then(({ data, error: profileError }) => {
          if (profileError) {
            setError(profileError.message);
            return;
          }
          if (data) setProfiles((current) => ({ ...current, [data.id]: data as PublicProfile }));
        });
      })
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') setError('Live chat connection failed. Check your Supabase Realtime settings.');
      });

    return () => {
      active = false;
      void client.removeChannel(channel);
    };
  }, [activeServerId, user]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (!callActive || !supabase || !user || !activeServerId || !localStream.current) return;

    const client = supabase;
    const accountId = user.id;
    const channel = client.channel(`voice:${activeServerId}`, {
      config: { broadcast: { self: false }, presence: { key: accountId }, private: true },
    });
    const peers = new Map<string, RTCPeerConnection>();
    const pendingCandidates = new Map<string, RTCIceCandidateInit[]>();

    async function sendSignal(peerId: string, signal: CallSignal) {
      const result = await channel.send({
        type: 'broadcast',
        event: 'signal',
        payload: { from: accountId, to: peerId, signal },
      });
      if (result !== 'ok') setError('Could not send call setup data. Check your Supabase Realtime settings.');
    }

    function makePeer(peerId: string) {
      const peer = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
      peers.set(peerId, peer);
      localStream.current?.getTracks().forEach((track) => peer.addTrack(track, localStream.current!));
      peer.onicecandidate = (event) => {
        if (event.candidate) void sendSignal(peerId, { kind: 'candidate', candidate: event.candidate.toJSON() });
      };
      peer.ontrack = (event) => {
        if (event.streams[0]) setRemoteStreams((current) => ({ ...current, [peerId]: event.streams[0] }));
      };
      peer.onconnectionstatechange = () => {
        if (peer.connectionState === 'failed' || peer.connectionState === 'closed') {
          peer.close();
          peers.delete(peerId);
          setRemoteStreams((current) => {
            const next = { ...current };
            delete next[peerId];
            return next;
          });
        }
      };
      return peer;
    }

    async function createOffer(peerId: string) {
      const peer = makePeer(peerId);
      try {
        const offer = await peer.createOffer();
        await peer.setLocalDescription(offer);
        await sendSignal(peerId, { kind: 'offer', description: offer });
      } catch (callError) {
        peer.close();
        peers.delete(peerId);
        setError(callError instanceof Error ? `Could not start call: ${callError.message}` : 'Could not start call.');
      }
    }

    channel.on('presence', { event: 'sync' }, () => {
      const activePeers = Object.keys(channel.presenceState());
      for (const peerId of activePeers) {
        if (accountId < peerId && !peers.has(peerId)) void createOffer(peerId);
      }
    });
    channel.on('broadcast', { event: 'signal' }, async ({ payload }) => {
      const message = payload as { from?: string; to?: string; signal?: CallSignal };
      if (!message.from || message.to !== accountId || !message.signal) return;
      const peerId = message.from;
      let peer = peers.get(peerId);
      try {
        if (message.signal.kind === 'offer') {
          peer ??= makePeer(peerId);
          await peer.setRemoteDescription(message.signal.description);
          for (const candidate of pendingCandidates.get(peerId) ?? []) await peer.addIceCandidate(candidate);
          pendingCandidates.delete(peerId);
          const answer = await peer.createAnswer();
          await peer.setLocalDescription(answer);
          await sendSignal(peerId, { kind: 'answer', description: answer });
        } else if (message.signal.kind === 'answer' && peer) {
          await peer.setRemoteDescription(message.signal.description);
          for (const candidate of pendingCandidates.get(peerId) ?? []) await peer.addIceCandidate(candidate);
          pendingCandidates.delete(peerId);
        } else if (message.signal.kind === 'candidate') {
          if (peer?.remoteDescription) {
            await peer.addIceCandidate(message.signal.candidate);
          } else {
            pendingCandidates.set(peerId, [...(pendingCandidates.get(peerId) ?? []), message.signal.candidate]);
          }
        }
      } catch (callError) {
        setError(callError instanceof Error ? `Could not connect call participant: ${callError.message}` : 'Could not connect call participant.');
      }
    });
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        void channel.track({ userId: accountId });
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        setError('Could not join the voice room. Check your Supabase Realtime settings.');
      }
    });

    return () => {
      peers.forEach((peer) => peer.close());
      peers.clear();
      setRemoteStreams({});
      void client.removeChannel(channel);
    };
  }, [activeServerId, callActive, user]);

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    const cleanUsername = username.trim();
    if (!usernamePattern.test(cleanUsername)) {
      setError('Use a 3–32 character username with letters, numbers, or underscores.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (!supabase) return;

    setSubmitting(true);
    const result = isRegistering
      ? await supabase.auth.signUp({
          email: accountEmail(cleanUsername),
          password,
          options: { data: { username: cleanUsername, display_name: displayName.trim() || cleanUsername } },
        })
      : await supabase.auth.signInWithPassword({ email: accountEmail(cleanUsername), password });
    setSubmitting(false);
    if (result.error) {
      setError(result.error.message);
      return;
    }
    if (isRegistering && !result.data.session) {
      setNotice('Account created. Supabase email confirmation is enabled; disable it for username-only accounts, or configure a real email login flow.');
    }
  }

  async function refreshServers() {
    if (!supabase || !user) return;
    const [{ data: serverData, error: serverError }, { data: membershipData, error: membershipError }] = await Promise.all([
      supabase.from('servers').select('id,name,description,owner_id').order('created_at', { ascending: true }),
      supabase.from('server_members').select('server_id,role').eq('user_id', user.id),
    ]);
    if (serverError || membershipError) {
      setError(serverError?.message ?? membershipError?.message ?? 'Could not refresh servers.');
      return;
    }
    const nextServers = (serverData ?? []) as Server[];
    const nextMemberships = (membershipData ?? []) as Membership[];
    setServers(nextServers);
    setMemberships(nextMemberships);
    if (!activeServerId && nextMemberships.length) setActiveServerId(nextMemberships[0].server_id);
  }

  async function createServer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setError('');
    const { data, error: requestError } = await supabase.rpc('create_server', { p_name: serverName.trim(), p_description: '' });
    if (requestError) {
      setError(requestError.message);
      return;
    }
    setServerName('');
    setShowCreateServer(false);
    await refreshServers();
    setActiveServerId(data as string);
  }

  async function joinServer(serverId: string) {
    if (!supabase) return;
    setError('');
    const { error: requestError } = await supabase.rpc('join_server', { p_server_id: serverId });
    if (requestError) {
      setError(requestError.message);
      return;
    }
    await refreshServers();
    setActiveServerId(serverId);
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !activeServerId || !draft.trim()) return;
    const body = draft.trim();
    setDraft('');
    const { error: requestError } = await supabase.from('messages').insert({ server_id: activeServerId, body });
    if (requestError) {
      setDraft(body);
      setError(requestError.message);
    }
  }

  async function openAdmin() {
    if (!supabase) return;
    setError('');
    const { data, error: requestError } = await supabase.rpc('get_moderation_users');
    if (requestError) {
      setError(requestError.message);
      return;
    }
    setModerationUsers((data ?? []) as ModerationUser[]);
    setShowAdmin(true);
  }

  async function toggleBan(target: ModerationUser) {
    if (!supabase) return;
    const reason = target.site_banned ? null : (banReason.trim() || 'No reason provided');
    const { error: requestError } = await supabase.rpc('set_site_ban', {
      p_user_id: target.id,
      p_banned: !target.site_banned,
      p_reason: reason,
    });
    if (requestError) {
      setError(requestError.message);
      return;
    }
    setModerationUsers((current) => current.map((item) => item.id === target.id
      ? { ...item, site_banned: !target.site_banned, ban_reason: reason }
      : item));
    setBanReason('');
  }

  async function startCall(withVideo: boolean) {
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('This browser does not support microphone or camera access.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: withVideo });
      localStream.current = stream;
      setCameraEnabled(withVideo);
      setMicrophoneEnabled(true);
      setCallActive(true);
      setError('');
    } catch (mediaError) {
      setError(mediaError instanceof Error ? mediaError.message : 'Could not access your microphone or camera.');
    }
  }

  function leaveCall() {
    localStream.current?.getTracks().forEach((track) => track.stop());
    localStream.current = null;
    setCallActive(false);
    setCameraEnabled(false);
    setRemoteStreams({});
  }

  function toggleMicrophone() {
    const next = !microphoneEnabled;
    localStream.current?.getAudioTracks().forEach((track) => { track.enabled = next; });
    setMicrophoneEnabled(next);
  }

  function toggleCamera() {
    const track = localStream.current?.getVideoTracks()[0];
    if (!track) {
      setError('Leave and rejoin using the video button to turn on your camera.');
      return;
    }
    const next = !track.enabled;
    track.enabled = next;
    setCameraEnabled(next);
  }

  if (!supabaseConfigured || !supabase) {
    return <section className="chat-setup">
      <div className="chat-setup-card">
        <div className="chat-brand-mark"><AudioLines size={22} /></div>
        <span className="eyebrow"><span className="eyebrow-dot" />Fanny community</span>
        <h1>Connect your chat backend</h1>
        <p>Chat, accounts, servers, moderation, and call signaling are powered by Supabase. For local development, set these values in the .env file and restart Vite. For a deployed site, add them in the hosting provider’s environment settings and redeploy; connecting a Supabase project alone does not add them to the website.</p>
        <code>VITE_SUPABASE_URL<br />VITE_SUPABASE_ANON_KEY</code>
      </div>
    </section>;
  }

  if (!user) {
    return <section className="chat-setup">
      <form className="auth-card" onSubmit={(event) => void handleAuth(event)}>
        <div className="chat-brand-mark"><AudioLines size={22} /></div>
        <span className="eyebrow"><span className="eyebrow-dot" />Fanny community</span>
        <h1>{isRegistering ? 'Make yourself at home.' : 'Welcome back.'}</h1>
        <p>{isRegistering ? 'Create a username and join a server.' : 'Sign in to pick up where you left off.'}</p>
        {isRegistering && <label className="chat-field">Display name<input value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="How people see you" maxLength={40} /></label>}
        <label className="chat-field">Username<input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" placeholder="letters, numbers, underscores" maxLength={32} required /></label>
        <label className="chat-field">Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={isRegistering ? 'new-password' : 'current-password'} minLength={8} required /></label>
        {error && <p className="chat-error" role="alert">{error}</p>}
        {notice && <p className="chat-notice" role="status">{notice}</p>}
        <button className="chat-primary-button" type="submit" disabled={submitting}>{submitting ? 'One moment…' : isRegistering ? 'Create account' : 'Sign in'}</button>
        <button className="auth-switch" type="button" onClick={() => { setIsRegistering((current) => !current); setError(''); setNotice(''); }}>
          {isRegistering ? 'Already have an account? Sign in' : 'New around here? Create an account'}
        </button>
        <small className="auth-disclaimer">Username accounts use Supabase Auth. Email confirmation must be disabled for the built-in username-only sign-up flow.</small>
      </form>
    </section>;
  }

  if (!profile) {
    return <section className="chat-setup"><div className="chat-setup-card"><div className="chat-brand-mark"><AudioLines size={22} /></div><h1>Loading your account…</h1>{error && <p className="chat-error">{error}</p>}</div></section>;
  }

  if (profile.site_banned) {
    return <section className="chat-setup"><div className="chat-setup-card"><div className="chat-brand-mark ban-mark"><ShieldAlert size={22} /></div><span className="eyebrow">Account restricted</span><h1>You can’t join Fanny right now.</h1><p>{profile.ban_reason || 'Your account has been banned by a moderator.'}</p><button className="chat-primary-button" type="button" onClick={() => void onSignOut()}>Sign out</button></div></section>;
  }

  const activeMembership = memberships.find((membership) => membership.server_id === activeServerId);
  const canModerate = profile.role === 'admin' || activeMembership?.role === 'owner' || activeMembership?.role === 'admin';

  return <section className="chat-workspace">
    <aside className="server-rail" aria-label="Servers">
      <button className="server-rail-home" type="button" title="Fanny community"><AudioLines size={21} /></button>
      <div className="server-rail-divider" />
      {joinedServers.map((server) => <button key={server.id} className={`server-icon ${server.id === activeServerId ? 'selected' : ''}`} title={server.name} onClick={() => setActiveServerId(server.id)}>{server.name.slice(0, 2).toUpperCase()}</button>)}
      <button className="server-icon server-add" title="Create a server" onClick={() => setShowCreateServer(true)}><Plus size={19} /></button>
    </aside>

    <aside className="chat-channel-sidebar">
      <div className="chat-server-heading"><div><strong>{activeServer?.name ?? 'Your servers'}</strong><small>Fanny community</small></div><button className="quiet-icon-button" type="button" title="Create server" onClick={() => setShowCreateServer(true)}><Plus size={17} /></button></div>
      <div className="channel-section-label"><span>TEXT CHANNELS</span>{canModerate && <button className="quiet-icon-button" type="button" aria-label="Moderate members" onClick={() => void openAdmin()}><Shield size={15} /></button>}</div>
      {activeServer && <button className="channel-link active"><Hash size={16} /><span>general</span></button>}
      {!activeServer && <p className="channel-empty">Create a server or join one below to start chatting.</p>}
      <div className="channel-section-label channel-section-spaced"><span>VOICE CHANNELS</span></div>
      {activeServer && <div className="voice-channel">
        <div className="voice-name"><Volume2 size={15} /><span>Lobby</span></div>
        {callActive ? <div className="call-joined"><span className="status-dot" />Connected</div> : <div className="voice-actions"><button title="Join voice" onClick={() => void startCall(false)}><Mic size={15} /></button><button title="Join video" onClick={() => void startCall(true)}><Video size={15} /></button></div>}
      </div>}
      {discoverableServers.length > 0 && <div className="discover-servers">
        <div className="channel-section-label"><span>EXPLORE</span><Users size={14} /></div>
        {discoverableServers.map((server) => <div className="discover-server" key={server.id}><span>{server.name}</span><button type="button" onClick={() => void joinServer(server.id)}>Join</button></div>)}
      </div>}
      <div className="chat-user-card"><span className="user-avatar">{profile.username.slice(0, 1).toUpperCase()}</span><span className="user-card-copy"><strong>{profile.display_name}</strong><small>@{profile.username}</small></span><button className="quiet-icon-button" type="button" title="Sign out" onClick={() => void onSignOut()}><LogOut size={15} /></button></div>
    </aside>

    <div className="chat-main">
      <header className="chat-topbar"><div className="chat-room-title"><Hash size={18} /><strong>general</strong><span>{activeServer?.description || 'A place for everyone to hang out.'}</span></div><div className="chat-topbar-actions"><span className="member-count"><Users size={15} />{memberships.length}</span>{profile.role === 'admin' && <button className="admin-pill" type="button" onClick={() => void openAdmin()}><Shield size={14} />Admin panel</button>}</div></header>
      {error && <div className="chat-inline-alert" role="alert"><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError('')}><X size={15} /></button></div>}
      {!activeServer ? <div className="chat-empty-state"><div className="chat-empty-icon"><Hash size={25} /></div><h2>Your corner of the internet.</h2><p>Create a server or join a public one from the sidebar to get the conversation started.</p><button className="chat-primary-button" type="button" onClick={() => setShowCreateServer(true)}><Plus size={16} />Create a server</button></div> : <>
        <div className="message-list">
          <div className="welcome-divider"><span>WELCOME TO #{activeServer.name.toUpperCase()}</span></div>
          {messages.map((message) => {
            const author = profiles[message.author_id];
            return <article className="chat-message" key={message.id}><span className="message-avatar">{(author?.display_name || author?.username || 'U').slice(0, 1).toUpperCase()}</span><div className="message-content"><div className="message-meta"><strong>{author?.display_name || author?.username || 'Member'}</strong><small>{new Date(message.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small></div><p>{message.body}</p></div></article>;
          })}
          {messages.length === 0 && <p className="first-message">No messages yet. Say hello and make this place yours.</p>}
          <div ref={messagesEndRef} />
        </div>
        <form className="message-composer" onSubmit={(event) => void sendMessage(event)}>
          <button type="button" className="composer-add" title="Create another server" onClick={() => setShowCreateServer(true)}><Plus size={19} /></button>
          <input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={`Message #general`} maxLength={2000} aria-label="Write a message" />
          <button className="composer-send" type="submit" disabled={!draft.trim()} aria-label="Send message"><ArrowUp size={18} /></button>
        </form>
      </>}
    </div>

    {showCreateServer && <div className="chat-modal-backdrop" onMouseDown={() => setShowCreateServer(false)}><form className="chat-modal" onSubmit={(event) => void createServer(event)} onMouseDown={(event) => event.stopPropagation()}><button className="chat-modal-close" type="button" onClick={() => setShowCreateServer(false)} aria-label="Close"><X size={18} /></button><span className="eyebrow">Make it yours</span><h2>Create a server</h2><p>Give your community a name. You can invite people by sharing its name while it’s public.</p><label className="chat-field">Server name<input autoFocus value={serverName} onChange={(event) => setServerName(event.target.value)} minLength={2} maxLength={60} placeholder="e.g. The Hangout" required /></label><button className="chat-primary-button" type="submit"><Plus size={16} />Create server</button></form></div>}

    {showAdmin && <div className="chat-modal-backdrop" onMouseDown={() => setShowAdmin(false)}><section className="chat-modal admin-modal" onMouseDown={(event) => event.stopPropagation()}><button className="chat-modal-close" type="button" onClick={() => setShowAdmin(false)} aria-label="Close"><X size={18} /></button><span className="eyebrow"><Shield size={13} />Moderation</span><h2>Member directory</h2><p>Review accounts and manage access to the community.</p><label className="chat-field">Ban reason<input value={banReason} onChange={(event) => setBanReason(event.target.value)} maxLength={200} placeholder="Optional reason for a new ban" /></label><div className="moderation-list">{moderationUsers.map((target) => <div className="moderation-row" key={target.id}><span className="user-avatar">{target.username.slice(0, 1).toUpperCase()}</span><span className="moderation-user"><strong>{target.display_name}</strong><small>@{target.username} · {target.role}</small>{target.ban_reason && <small className="ban-reason">{target.ban_reason}</small>}</span><button type="button" className={target.site_banned ? 'unban-button' : 'ban-button'} disabled={target.id === user.id} onClick={() => void toggleBan(target)}>{target.site_banned ? <><Check size={14} />Unban</> : <><ShieldAlert size={14} />Ban</>}</button></div>)}</div></section></div>}

    {callActive && <div className="call-dock"><div className="call-dock-heading"><span className="status-dot" />Voice connected <small>{activeServer?.name} · Lobby</small></div><div className={`call-video-grid ${cameraEnabled || Object.keys(remoteStreams).length ? '' : 'audio-only'}`}>{cameraEnabled && localStream.current && <CallTile label="You" stream={localStream.current} muted />}{Object.entries(remoteStreams).map(([peerId, stream]) => <CallTile key={peerId} label={`Member ${peerId.slice(0, 5)}`} stream={stream} />)}{!cameraEnabled && !Object.keys(remoteStreams).length && <div className="audio-call-avatar"><AudioLines size={28} /><span>Waiting for others to join…</span></div>}</div><div className="call-controls"><button className={!microphoneEnabled ? 'call-control muted' : 'call-control'} title={microphoneEnabled ? 'Mute microphone' : 'Unmute microphone'} onClick={toggleMicrophone}>{microphoneEnabled ? <Mic size={17} /> : <MicOff size={17} />}</button><button className={!cameraEnabled ? 'call-control' : 'call-control active'} title={cameraEnabled ? 'Turn camera off' : 'Turn camera on'} onClick={toggleCamera}>{cameraEnabled ? <Camera size={17} /> : <VideoOff size={17} />}</button><button className="call-leave" onClick={leaveCall}><X size={17} />Leave</button></div></div>}
  </section>;
}

function CallTile({ label, stream, muted = false }: { label: string; stream: MediaStream; muted?: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = stream;
  }, [stream]);
  return <div className="call-tile"><video ref={videoRef} autoPlay playsInline muted={muted} /><span>{label}</span></div>;
}
