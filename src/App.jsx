import { useEffect, useMemo, useState } from "react";
import { matchPath, useLocation, useNavigate } from "react-router-dom";
import * as api from "./api.js";
import * as gemini from "./gemini.js";

const VALUES = [100, 200, 300, 400, 500];
const blankGame = () => ({
  id: crypto.randomUUID(), title: "Untitled game", subtitle: "", isPublic: true,
  createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  categories: Array.from({ length: 5 }, (_, category) => ({
    name: `Category ${category + 1}`,
    clues: VALUES.map((value) => ({ clue: "", response: "", notes: "", used: false, value })),
  })),
});

function normalize(game) {
  const base = blankGame();
  const source = structuredClone(game || {});
  return {
    ...base, ...source, id: source.id || base.id, isPublic: source.isPublic ?? true,
    categories: Array.from({ length: 5 }, (_, categoryIndex) => ({
      name: source.categories?.[categoryIndex]?.name || `Category ${categoryIndex + 1}`,
      clues: VALUES.map((value, clueIndex) => ({
        clue: source.categories?.[categoryIndex]?.clues?.[clueIndex]?.clue || "",
        response: source.categories?.[categoryIndex]?.clues?.[clueIndex]?.response || "",
        notes: source.categories?.[categoryIndex]?.clues?.[clueIndex]?.notes || "",
        value, used: false,
      })),
    })),
  };
}

function Login({ onLogin, onRegister, onGuest }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [registering, setRegistering] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError("");
    try { await (registering ? onRegister : onLogin)(username, password); }
    catch (e) { setError(e.message || `Could not ${registering ? "create the account" : "sign in"}.`); }
    finally { setBusy(false); }
  }
  return <main className="login-page">
    <section className="login-brand">
      <div className="brand-mark large">J!</div>
      <p className="eyebrow">CLASSROOM GAME STUDIO</p>
      <h1>Every lesson deserves a game board.</h1>
      <p>Build, edit, publish, and play polished classroom review games from one secure library.</p>
      <div className="login-board" aria-hidden="true">
        {Array.from({ length: 20 }, (_, i) => <span key={i}>{i < 5 ? ["LAW", "SCI", "HIST", "WORDS", "WORLD"][i] : `$${VALUES[(i - 5) % 5]}`}</span>)}
      </div>
    </section>
    <section className="login-panel">
      <form className="login-card" onSubmit={submit}>
        <p className="eyebrow">{registering ? "CREATE YOUR STUDIO" : "WELCOME BACK"}</p><h2>{registering ? "Create your account" : "Sign in to your studio"}</h2>
        <p className="muted">{registering ? "Use a password of at least 12 characters." : "Your browser will remember you for 30 days."}</p>
        <label>Username<input autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} /></label>
        <label>Password<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="primary wide" disabled={busy || !username || (registering ? password.length < 12 : !password)}>{busy ? (registering ? "Creating account…" : "Signing in…") : (registering ? "Create account" : "Sign in")}</button>
        <button type="button" className="text-button wide" onClick={() => { setRegistering(!registering); setError(""); }}>{registering ? "Already have an account? Sign in" : "New here? Create an account"}</button>
        <div className="divider"><span>or</span></div>
        <button type="button" className="secondary wide" onClick={onGuest}>Browse public games</button>
      </form>
    </section>
  </main>;
}

function Header({ user, guest, onHome, onNew, onSettings, onLogout }) {
  return <header className="topbar">
    <button className="brand" onClick={onHome}><span className="brand-mark">J!</span><span><strong>Classroom Jeopardy</strong><small>Build • Publish • Play</small></span></button>
    <nav>
      <button onClick={onHome}>{guest ? "Public games" : "My games"}</button>
      {!guest && <button onClick={onNew}>New blank game</button>}
      {!guest && <button onClick={onSettings}>Settings</button>}
      <span className="account-chip">{guest ? "Guest" : user?.username}</span>
      <button onClick={onLogout}>{guest ? "Sign in" : "Sign out"}</button>
    </nav>
  </header>;
}

function Library({ games, guest, loading, generating, onGenerate, onEdit, onPlay, onDelete, onNew, onCopy }) {
  const [query, setQuery] = useState("");
  const [prompt, setPrompt] = useState("");
  const filtered = useMemo(() => games.filter((g) => JSON.stringify(g).toLowerCase().includes(query.toLowerCase())), [games, query]);
  return <>
    <section className="hero">
      <div><p className="eyebrow">{guest ? "PUBLIC GAME LIBRARY" : "YOUR CLASSROOM GAME STUDIO"}</p>
      <h1>{guest ? "Pick a board and start playing." : "Turn any lesson into a game board."}</h1>
      <p>{guest ? "Public games are read-only. Sign in to build and publish your own." : "Describe the lesson and Gemini will draft all 25 clues. Review every square before publishing."}</p>
      {!guest && <div className="prompt-card"><label htmlFor="game-prompt">What should this game cover?</label><textarea id="game-prompt" rows="3" value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="For example: civil procedure for first-year paralegal students" /><div className="prompt-actions"><span>5 categories • 25 clues</span><button className="primary" disabled={generating || !prompt.trim()} onClick={() => onGenerate(prompt)}>{generating ? "Building…" : "Build with AI"}</button></div><button className="text-button" onClick={onNew}>Or start with a blank game →</button></div>}</div>
      <div className="mini-board" aria-hidden="true">{["ANIMALS", "WORLD", "SCIENCE", "BOOKS", "FOOD", ...VALUES.flatMap((v) => Array(5).fill(`$${v}`))].map((v, i) => <span key={i}>{v}</span>)}</div>
    </section>
    <section className="library-section">
      <div className="section-heading"><div><p className="eyebrow">GAME LIBRARY</p><h2>{guest ? "Public games" : "Your saved games"}</h2></div>
      <label className="search"><span>⌕</span><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search games" /></label></div>
      {loading ? <div className="empty-state"><p>Loading games…</p></div> : filtered.length ? <div className="game-grid">{filtered.map((game) => <article className="game-card" key={game.id}>
        <div className="card-board">{game.categories.map((c, i) => <span key={i}>{c.name.slice(0, 2)}</span>)}</div>
        <div className="card-meta"><span>{game.isPublic ? "PUBLIC" : "PRIVATE"}</span><time>{new Date(game.updatedAt).toLocaleDateString()}</time></div>
        <h3>{game.title}</h3><p>{game.subtitle || "Ready for class"}</p>
        <div className="card-actions"><button className="primary" onClick={() => onPlay(game)}>Play</button>
        {!guest && <><button className="secondary" onClick={() => onEdit(game)}>Edit</button>{game.isPublic && <button className="secondary" onClick={() => onCopy(game)}>Share</button>}<button className="danger" onClick={() => onDelete(game)}>Delete</button></>}</div>
      </article>)}</div> : <div className="empty-state"><div className="empty-icon">✦</div><h3>{query ? "No matching games" : "No games yet"}</h3><p>{guest ? "No public games are available." : "Create your first board to get started."}</p></div>}
    </section>
  </>;
}

function Editor({ game, setGame, onBack, onSave, onPreview, onAiEdit, saving }) {
  const [categoryIndex, setCategoryIndex] = useState(0);
  const [instruction, setInstruction] = useState("");
  const [assistantMessage, setAssistantMessage] = useState("Ask for a targeted change, such as “Make the $400 and $500 clues harder.”");
  const [assistantBusy, setAssistantBusy] = useState(false);
  const category = game.categories[categoryIndex];
  function updateCategory(field, value) {
    const next = structuredClone(game); next.categories[categoryIndex][field] = value; setGame(next);
  }
  function updateClue(index, field, value) {
    const next = structuredClone(game); next.categories[categoryIndex].clues[index][field] = value; setGame(next);
  }
  async function applyAiEdit(event) {
    event.preventDefault();
    if (!instruction.trim()) return;
    setAssistantBusy(true); setAssistantMessage("Updating the complete draft…");
    try { await onAiEdit(instruction, categoryIndex); setInstruction(""); setAssistantMessage("Done. Review the revised clues before saving."); }
    catch (error) { setAssistantMessage(error.message); }
    finally { setAssistantBusy(false); }
  }
  return <section className="editor-page">
    <button className="editor-back" onClick={onBack}>← My games</button>
    <div className="editor-heading"><div><p className="eyebrow">GAME EDITOR</p><input className="title-input" value={game.title} onChange={(e) => setGame({ ...game, title: e.target.value })} /><input className="subtitle-input" value={game.subtitle} onChange={(e) => setGame({ ...game, subtitle: e.target.value })} placeholder="Optional subtitle" /></div>
    <div className="editor-actions"><label className="visibility"><input type="checkbox" checked={game.isPublic} onChange={(e) => setGame({ ...game, isPublic: e.target.checked })} /><span><strong>Public game</strong><small>Anyone with the link can play</small></span></label><button className="secondary" onClick={onPreview}>Preview</button><button className="primary" onClick={onSave} disabled={saving}>{saving ? "Saving…" : game.isPublic ? "Save & publish" : "Save privately"}</button></div></div>
    <div className="editor-workspace"><aside className="category-nav"><p>Categories</p>{game.categories.map((c, i) => <button className={i === categoryIndex ? "active" : ""} key={i} onClick={() => setCategoryIndex(i)}><span>{i + 1}</span><strong>{c.name || `Category ${i + 1}`}</strong></button>)}</aside>
    <section className="category-panel"><div className="category-heading"><span>CATEGORY {categoryIndex + 1}</span><input value={category.name} onChange={(e) => updateCategory("name", e.target.value)} /><small>Difficulty increases from $100 to $500.</small></div>
    <div className="clue-list">{category.clues.map((clue, i) => <article className="clue-editor" key={i}><div className="value-badge">${VALUES[i]}</div><div><label>Clue<textarea rows="2" value={clue.clue} onChange={(e) => updateClue(i, "clue", e.target.value)} /></label><label>Correct response<input value={clue.response} onChange={(e) => updateClue(i, "response", e.target.value)} /></label><details><summary>Instructor note</summary><textarea rows="2" value={clue.notes || ""} onChange={(e) => updateClue(i, "notes", e.target.value)} /></details></div></article>)}</div></section>
    <aside className="editor-help ai-assistant"><div className="assistant-mark">✦</div><h3>Game assistant</h3><strong>Focused: {category.name}</strong><p>{assistantMessage}</p><form onSubmit={applyAiEdit}><textarea rows="4" value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder="Replace this category with famous court cases" /><button className="primary wide" disabled={assistantBusy || !instruction.trim()}>{assistantBusy ? "Working…" : "Apply AI edit"}</button></form><small>Gemini receives the current draft and your instruction. Review all changes.</small></aside></div>
  </section>;
}

function Play({ game: initial, onBack, guest }) {
  const [game, setGame] = useState(() => normalize(initial));
  const [teams, setTeams] = useState([{ id: crypto.randomUUID(), name: "Team 1", score: 0 }, { id: crypto.randomUUID(), name: "Team 2", score: 0 }]);
  const [selected, setSelected] = useState(null); const [revealed, setRevealed] = useState(false);
  function finish(teamId) {
    const value = VALUES[selected.q];
    if (teamId) setTeams(teams.map((t) => t.id === teamId ? { ...t, score: t.score + value } : t));
    const next = structuredClone(game); next.categories[selected.c].clues[selected.q].used = true; setGame(next); setSelected(null); setRevealed(false);
  }
  return <section className="play-page"><div className="play-heading"><button className="back" onClick={onBack}>← {guest ? "Public games" : "Library"}</button><div><h1>{game.title}</h1><p>{game.subtitle}</p></div><button onClick={() => setGame(normalize(initial))}>Reset board</button></div>
    <div className="scorebar">{teams.map((team) => <div className="team" key={team.id}><input value={team.name} onChange={(e) => setTeams(teams.map((t) => t.id === team.id ? { ...t, name: e.target.value } : t))} /><div><button onClick={() => setTeams(teams.map((t) => t.id === team.id ? { ...t, score: t.score - 100 } : t))}>−</button><strong>{team.score < 0 ? "−" : ""}${Math.abs(team.score)}</strong><button onClick={() => setTeams(teams.map((t) => t.id === team.id ? { ...t, score: t.score + 100 } : t))}>+</button></div></div>)}{teams.length < 4 && <button className="add-team" onClick={() => setTeams([...teams, { id: crypto.randomUUID(), name: `Team ${teams.length + 1}`, score: 0 }])}>+ Add team</button>}</div>
    <div className="game-board">{game.categories.map((c, i) => <div className="board-category" key={`h${i}`}>{c.name}</div>)}{VALUES.flatMap((value, q) => game.categories.map((c, i) => <button className={`board-clue ${c.clues[q].used ? "used" : ""}`} key={`${i}-${q}`} disabled={c.clues[q].used} onClick={() => setSelected({ c: i, q })}>{c.clues[q].used ? "" : `$${value}`}</button>))}</div>
    {selected && <div className="modal" onMouseDown={(e) => e.target === e.currentTarget && setSelected(null)}><div className="clue-modal"><button className="close" onClick={() => setSelected(null)}>×</button><p className="modal-category">{game.categories[selected.c].name} · ${VALUES[selected.q]}</p><h2>{game.categories[selected.c].clues[selected.q].clue}</h2>{!revealed ? <button className="primary reveal" onClick={() => setRevealed(true)}>Reveal response</button> : <><div className="response"><span>CORRECT RESPONSE</span><strong>{game.categories[selected.c].clues[selected.q].response}</strong>{game.categories[selected.c].clues[selected.q].notes && <p>{game.categories[selected.c].clues[selected.q].notes}</p>}</div><div className="award"><span>Award to:</span>{teams.map((t) => <button key={t.id} onClick={() => finish(t.id)}>{t.name}</button>)}<button onClick={() => finish(null)}>No award</button></div></>}</div></div>}
  </section>;
}

function Settings({ onClose }) {
  const [apiKey, setApiKey] = useState(() => localStorage.getItem("jeopardy-gemini-key") || "");
  const [keyMessage, setKeyMessage] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function updatePassword(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (newPassword.length < 12) { setError("Your new password must be at least 12 characters."); return; }
    if (newPassword !== confirmPassword) { setError("The new passwords do not match."); return; }
    setBusy(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      setCurrentPassword(""); setNewPassword(""); setConfirmPassword(""); setMessage("Password updated successfully. Use it the next time you sign in.");
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }
  return <div className="modal"><div className="settings"><button className="close" onClick={onClose}>×</button>
    <p className="eyebrow">ACCOUNT SETTINGS</p><h2>Security & AI</h2>
    <form onSubmit={updatePassword}><h3>Change password</h3><label>Current password<input type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} /></label>
    <label>New password<input type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} /></label>
    <p className="muted password-help">Use at least 12 characters. Avoid common passwords and passwords similar to your username.</p>
    <label>Confirm new password<input type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} /></label>
    <button className="primary wide" disabled={busy || !currentPassword || !newPassword || !confirmPassword}>{busy ? "Updating…" : "Update password"}</button>
    {error && <p className="form-error" role="alert">{error}</p>}
    {message && <p className="settings-message" role="status">{message}</p>}</form>
    <hr /><h3>AI game builder</h3><label>Gemini API key<input type="password" value={apiKey} onChange={(e) => { setApiKey(e.target.value); setKeyMessage(""); }} placeholder="Paste your Gemini API key" /></label><p className="muted password-help">Saved only in this browser. It is sent directly to Google when you build or revise a game; it never passes through this server.</p><button className="secondary wide" onClick={() => { localStorage.setItem("jeopardy-gemini-key", apiKey.trim()); setKeyMessage("Gemini API key saved in this browser."); }}>Save API key</button>{keyMessage && <p className="settings-message" role="status">{keyMessage}</p>}
  </div></div>;
}

export default function App() {
  const navigate = useNavigate();
  const route = useLocation();
  const legacySharedId = new URLSearchParams(window.location.search).get("game");
  const publicPlay = matchPath("/public/:id/play", route.pathname);
  const privatePlay = matchPath("/games/:id/play", route.pathname);
  const editorRoute = matchPath("/games/:id/edit", route.pathname);
  const isPublicArea = route.pathname === "/public" || Boolean(publicPlay);
  const isSettings = route.pathname === "/settings";
  const [user, setUser] = useState(undefined);
  const [games, setGames] = useState([]); const [game, setGame] = useState(null);
  const [loading, setLoading] = useState(true); const [saving, setSaving] = useState(false); const [generating, setGenerating] = useState(false); const [notice, setNotice] = useState("");

  useEffect(() => {
    api.me().then((me) => {
      setUser(me);
      if (legacySharedId) navigate(`/public/${legacySharedId}/play`, { replace: true });
      else if (me && route.pathname === "/") navigate("/games", { replace: true });
    }).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (isPublicArea) loadGames(true, publicPlay?.params.id);
    else if (user) loadGames(false);
    else if (user === null) { setGames([]); setLoading(false); }
  }, [user, isPublicArea, publicPlay?.params.id]);

  useEffect(() => {
    if (!editorRoute) return;
    if (editorRoute.params.id === "new") {
      if (!game) setGame(blankGame());
      return;
    }
    const saved = games.find((candidate) => candidate.id === editorRoute.params.id);
    if (saved && game?.id !== saved.id) setGame(normalize(saved));
  }, [editorRoute?.params.id, games]);

  useEffect(() => { window.scrollTo({ top: 0, behavior: "auto" }); }, [route.pathname]);

  async function loadGames(publicMode, gameId) {
    setLoading(true);
    try { const data = publicMode ? await api.listPublic(gameId) : await api.listMine(); setGames(data.games || []); }
    catch (e) { setNotice(e.message); }
    finally { setLoading(false); }
  }
  async function doLogin(username, password) { const me = await api.login(username, password); setUser(me); navigate("/games", { replace: true }); }
  async function doRegister(username, password) { const me = await api.register(username, password); setUser(me); navigate("/games", { replace: true }); }
  async function doLogout() { await api.logout(); setUser(null); setGames([]); setGame(null); navigate("/", { replace: true }); }
  function startEdit(next, isNew = false) { const draft = normalize(next); setGame(draft); navigate(`/games/${isNew ? "new" : next.id}/edit`, { state: { from: route.pathname } }); scrollTo(0, 0); }
  function requireGeminiKey(returnTo) {
    const apiKey = localStorage.getItem("jeopardy-gemini-key")?.trim();
    if (apiKey) return apiKey;
    setNotice("Add your Gemini API key in Settings to use the AI builder.");
    navigate("/settings", { state: { from: returnTo } });
    return null;
  }
  async function generateDraft(prompt) {
    const apiKey = requireGeminiKey("/games"); if (!apiKey) return;
    setGenerating(true); setNotice("");
    try { const generated = await gemini.generateGame(apiKey, prompt); startEdit(normalize(generated), true); }
    catch (error) { setNotice(error.message); }
    finally { setGenerating(false); }
  }
  async function reviseDraft(instruction, categoryIndex) {
    const apiKey = requireGeminiKey(route.pathname); if (!apiKey) throw new Error("Add your Gemini API key in Settings, then return to the editor.");
    const revised = await gemini.reviseGame(apiKey, instruction, game, categoryIndex);
    setGame(normalize({ ...revised, id: game.id, createdAt: game.createdAt, updatedAt: game.updatedAt, isPublic: game.isPublic }));
  }
  async function save() { if (!game.title.trim() || game.categories.some((c) => !c.name.trim() || c.clues.some((q) => !q.clue.trim() || !q.response.trim()))) { setNotice("Complete the title, categories, clues, and responses before saving."); return; } setSaving(true); try { const result = await api.saveGame(game); setNotice(result.publicUrl ? "Published. Share link copied to your clipboard." : "Saved privately."); if (result.publicUrl) await navigator.clipboard.writeText(result.publicUrl).catch(() => {}); await loadGames(false); navigate("/games", { replace: true }); } catch (e) { setNotice(e.message); } finally { setSaving(false); } }
  async function remove(target) { if (!confirm(`Delete “${target.title}”? This cannot be undone.`)) return; try { await api.deleteGame(target.id); await loadGames(false); } catch (e) { setNotice(e.message); } }
  function copy(target) { navigator.clipboard.writeText(target.publicUrl).then(() => setNotice("Share link copied.")).catch(() => setNotice(target.publicUrl)); }

  const guest = isPublicArea;
  const playId = publicPlay?.params.id || privatePlay?.params.id;
  const playGame = game?.id === playId ? game : games.find((candidate) => candidate.id === playId);
  const editorGame = editorRoute && (editorRoute.params.id === "new" ? game : game?.id === editorRoute.params.id ? game : games.find((candidate) => candidate.id === editorRoute.params.id));
  const isPlay = Boolean(publicPlay || privatePlay);

  if (loading && user === undefined) return <div className="splash"><div className="brand-mark large">J!</div><p>Opening your studio…</p></div>;
  if (!user && !guest) return <Login onLogin={doLogin} onRegister={doRegister} onGuest={() => navigate("/public")} />;
  return <main className={isPlay ? "app-shell play-shell" : "app-shell"}>
    <Header user={user} guest={guest} onHome={() => { setGame(null); navigate(guest ? "/public" : "/games"); }} onNew={() => startEdit(blankGame(), true)} onSettings={() => navigate("/settings", { state: { from: route.pathname } })} onLogout={doLogout} />
    {notice && <div className="notice"><span>{notice}</span><button onClick={() => setNotice("")}>×</button></div>}
    {!isPlay && !editorRoute && !isSettings && <Library games={games} guest={guest} loading={loading} generating={generating} onGenerate={generateDraft} onEdit={startEdit} onPlay={(target) => { setGame(target); navigate(`${guest ? "/public" : "/games"}/${target.id}/play`, { state: { from: guest ? "/public" : "/games" } }); }} onDelete={remove} onNew={() => startEdit(blankGame(), true)} onCopy={copy} />}
    {editorRoute && editorGame && <Editor game={editorGame} setGame={setGame} onBack={() => route.state?.from ? navigate(-1) : navigate("/games", { replace: true })} onSave={save} onPreview={() => navigate(`/games/${editorGame.id}/play`, { state: { from: route.pathname } })} onAiEdit={reviseDraft} saving={saving} />}
    {isPlay && playGame && <Play key={`${guest ? "public" : "private"}-${playGame.id}`} game={playGame} guest={guest} onBack={() => route.state?.from ? navigate(-1) : navigate(guest ? "/public" : "/games", { replace: true })} />}
    {(isPlay || editorRoute) && !loading && !(playGame || editorGame) && <section className="route-empty"><h2>Game not found</h2><button className="primary" onClick={() => navigate(guest ? "/public" : "/games")}>Back to games</button></section>}
    {isSettings && <Settings onClose={() => route.state?.from ? navigate(-1) : navigate("/games", { replace: true })} />}
  </main>;
}
