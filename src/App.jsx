import { useEffect, useMemo, useRef, useState } from "react";
import { matchPath, useLocation, useNavigate } from "react-router-dom";
import * as api from "./api.js";
import * as gemini from "./gemini.js";
import { extractFile, FILE_ACCEPT, formatFileSize, MAX_FILES, MAX_TOTAL_CHARACTERS } from "./fileExtract.js";

const VALUES = [100, 200, 300, 400, 500];
const VISIBILITY = {
  private: { label: "Private", description: "Only you can open this game", icon: "lock" },
  unlisted: { label: "Unlisted", description: "Anyone with the link can play; not listed publicly", icon: "link" },
  public: { label: "Public", description: "Listed in Public games; anyone can play", icon: "globe" },
};
const blankGame = () => ({
  id: crypto.randomUUID(), title: "Untitled game", subtitle: "", visibility: "private",
  createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  categories: Array.from({ length: 5 }, (_, category) => ({
    name: `Category ${category + 1}`,
    clues: VALUES.map((value) => ({ clue: "", response: "", notes: "", used: false, value })),
  })),
});

function normalize(game) {
  const base = blankGame();
  const source = structuredClone(game || {});
  const visibility = source.visibility || (source.isPublic ? "public" : "private");
  delete source.isPublic;
  return {
    ...base, ...source, id: source.id || base.id, visibility,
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

function isCompleteGame(game) {
  return Boolean(game?.title.trim()) && game.categories.every((category) => category.name.trim() && category.clues.every((clue) => clue.clue.trim() && clue.response.trim()));
}

function saveSignature(game) {
  if (!game) return "";
  const { updatedAt, publicUrl, ...saveable } = game;
  return JSON.stringify(saveable);
}

function playUrl(game) {
  return game?.publicUrl || `https://jens246.github.io/jeopardy/#/public/${game?.id}/play`;
}

function VisibilityIcon({ type }) {
  if (type === "globe") return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>;
  if (type === "link") return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.1 1.1M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.1-1.1"/></svg>;
  return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>;
}

function TrashIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5"/></svg>;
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

function ShareDialog({ game, complete, saving, onClose, onVisibility, onCopy }) {
  const current = VISIBILITY[game.visibility] || VISIBILITY.private;
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", closeOnEscape);
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener("keydown", closeOnEscape); };
  }, [onClose]);
  return <div className="modal share-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section className="share-dialog" role="dialog" aria-modal="true" aria-labelledby="share-title"><header><div><h2 id="share-title">Share “{game.title || "Untitled game"}”</h2><p>Choose who can find and play this game.</p></div><button className="close" aria-label="Close sharing" onClick={onClose}>×</button></header>
    <div className="general-access"><h3>General access</h3><div className="access-options" role="radiogroup" aria-label="Game visibility">{Object.entries(VISIBILITY).map(([value, option]) => { const disabled = value !== "private" && !complete; return <button key={value} role="radio" aria-checked={game.visibility === value} className={game.visibility === value ? "selected" : ""} disabled={disabled} onClick={() => onVisibility(value)}><span className={`visibility-symbol ${value}`}><VisibilityIcon type={option.icon} /></span><span><strong>{option.label}</strong><small>{disabled ? "Complete all 25 clues and responses first" : option.description}</small></span><i>{game.visibility === value ? "✓" : ""}</i></button>; })}</div></div>
    <div className={`link-access ${game.visibility === "private" ? "private" : ""}`}><span className="visibility-symbol"><VisibilityIcon type={current.icon} /></span><div><strong>{game.visibility === "private" ? "No shareable link" : "Play link"}</strong><small>{game.visibility === "private" ? "This game is visible only in your account." : playUrl(game)}</small></div>{game.visibility !== "private" && <button className="copy-link" onClick={onCopy} disabled={saving}>Copy link</button>}</div>
    <footer><span>{saving ? "Saving access…" : "Changes save automatically"}</span><button className="primary" onClick={onClose}>Done</button></footer>
  </section></div>;
}

function Library({ games, guest, loading, generating, generationError, onGenerate, onEdit, onPlay, onDelete, onNew, onShare }) {
  const [query, setQuery] = useState("");
  const [prompt, setPrompt] = useState("");
  const [sources, setSources] = useState([]);
  const [sourceMode, setSourceMode] = useState("strict");
  const [dropActive, setDropActive] = useState(false);
  const [sourceNotice, setSourceNotice] = useState("");
  const fileInput = useRef(null);
  const filtered = useMemo(() => games.filter((g) => JSON.stringify(g).toLowerCase().includes(query.toLowerCase())), [games, query]);
  const readySources = sources.filter((source) => source.status === "ready");
  const extracting = sources.some((source) => source.status === "extracting");
  const totalCharacters = readySources.reduce((total, source) => total + source.characters, 0);
  async function addFiles(fileList) {
    const incoming = Array.from(fileList || []);
    if (!incoming.length) return;
    setSourceNotice("");
    const existing = new Set(sources.map((source) => `${source.name}:${source.size}`));
    const unique = incoming.filter((file) => !existing.has(`${file.name}:${file.size}`));
    const available = Math.max(0, MAX_FILES - sources.length);
    const accepted = unique.slice(0, available);
    if (unique.length > available) setSourceNotice(`You can attach up to ${MAX_FILES} files. Extra files were not added.`);
    else if (unique.length < incoming.length) setSourceNotice("Duplicate files were skipped.");
    let usedCharacters = totalCharacters;
    for (const file of accepted) {
      const id = crypto.randomUUID();
      setSources((current) => [...current, { id, name: file.name, size: file.size, status: "extracting" }]);
      try {
        const extracted = await extractFile(file);
        if (usedCharacters + extracted.characters > MAX_TOTAL_CHARACTERS) throw new Error("The combined extracted text limit is 400,000 characters. Remove another file or use a shorter document.");
        usedCharacters += extracted.characters;
        setSources((current) => current.map((source) => source.id === id ? { ...extracted, id, status: "ready" } : source));
      } catch (error) {
        setSources((current) => current.map((source) => source.id === id ? { ...source, status: "error", error: error.message || "Text extraction failed." } : source));
      }
    }
  }
  function removeSource(id) { setSources((current) => current.filter((source) => source.id !== id)); }
  function drop(event) { event.preventDefault(); setDropActive(false); addFiles(event.dataTransfer.files); }
  const canGenerate = !generating && !extracting && Boolean(prompt.trim() || readySources.length);
  return <>
    <section className={`hero ${guest ? "" : "studio-hero"}`}>
      <div><p className="eyebrow">{guest ? "PUBLIC GAME LIBRARY" : "YOUR CLASSROOM GAME STUDIO"}</p>
      <h1>{guest ? "Pick a board and start playing." : "Turn any lesson into a game board."}</h1>
      <p>{guest ? "Public games are read-only. Sign in to build and publish your own." : "Describe the lesson and Gemini will draft all 25 clues. Review every square before publishing."}</p>
      {!guest && <div className="prompt-card"><label htmlFor="game-prompt">What should this game cover?</label><textarea id="game-prompt" rows="3" value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="For example: civil procedure for first-year paralegal students" />
      <section className="source-builder" aria-labelledby="source-heading"><div className="source-heading"><div><strong id="source-heading">Source material <span>Optional</span></strong><small>Add files when you want questions grounded in your own material.</small></div>{sources.length > 0 && <span>{readySources.length}/{sources.length} ready</span>}</div>
      <input ref={fileInput} className="visually-hidden" type="file" multiple accept={FILE_ACCEPT} onChange={(event) => { addFiles(event.target.files); event.target.value = ""; }} />
      <div className={`source-dropzone ${dropActive ? "active" : ""}`} role="button" tabIndex="0" onClick={() => fileInput.current?.click()} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); fileInput.current?.click(); } }} onDragEnter={(event) => { event.preventDefault(); setDropActive(true); }} onDragOver={(event) => event.preventDefault()} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDropActive(false); }} onDrop={drop}><span className="upload-icon">↑</span><div><strong>Drop files here or choose files</strong><small>PDF, Word, TXT, Markdown, CSV, or JSON · up to {MAX_FILES} files, 15 MB each</small></div></div>
      {sourceNotice && <p className="source-notice" role="status">{sourceNotice}</p>}
      {sources.length > 0 && <div className="source-list">{sources.map((source) => <article className={`source-file ${source.status}`} key={source.id}><div className="source-file-main"><span className="file-type">{source.name.split(".").pop()?.slice(0, 4).toUpperCase()}</span><div><strong title={source.name}>{source.name}</strong><small>{formatFileSize(source.size)}{source.status === "ready" ? ` · ${source.detail} · ${source.words.toLocaleString()} words` : source.status === "extracting" ? " · Extracting readable text…" : " · Could not extract"}</small></div><button aria-label={`Remove ${source.name}`} onClick={() => removeSource(source.id)}>×</button></div>{source.status === "error" && <p className="source-error" role="alert">{source.error}</p>}{source.status === "ready" && <details className="extraction-review"><summary><span>Review extracted text</span><small>This is exactly what Gemini will read</small></summary><div className="extraction-content"><div><strong>Extracted from {source.name}</strong><span>{source.characters.toLocaleString()} characters</span></div><pre>{source.text}</pre>{source.warnings.length > 0 && <p>{source.warnings.join(" ")}</p>}</div></details>}</article>)}</div>}
      {readySources.length > 0 && <><div className="source-total"><span>✓ {readySources.length} source{readySources.length === 1 ? "" : "s"} ready</span><span>{totalCharacters.toLocaleString()} extracted characters</span></div><div className="source-mode"><span>How should Gemini use these files?</span><div><button className={sourceMode === "strict" ? "active" : ""} onClick={() => setSourceMode("strict")}><strong>Sources only</strong><small>Questions must be supported by the extracted text</small></button><button className={sourceMode === "supplement" ? "active" : ""} onClick={() => setSourceMode("supplement")}><strong>Sources + general knowledge</strong><small>Use the files as a base, then fill gaps</small></button></div></div></>}
      <p className="source-privacy"><span>⌁</span> Files stay in this browser. When you build, only the extracted text shown above is sent directly to Gemini.</p></section>
      <div className="prompt-actions"><span>Gemini Flash • 5 categories • 25 clues</span><button className="primary" disabled={!canGenerate} onClick={() => onGenerate(prompt, readySources, sourceMode)}>{generating ? "Building your board…" : extracting ? "Reading files…" : "Build with AI"}</button></div>{generationError && <div className="builder-error" role="alert"><span>{generationError}</span><button onClick={() => onGenerate(prompt, readySources, sourceMode)} disabled={!canGenerate}>Try again</button></div>}<button className="text-button" onClick={onNew}>Or start with a blank game →</button></div>}</div>
      <div className="mini-board" aria-hidden="true">{["ANIMALS", "WORLD", "SCIENCE", "BOOKS", "FOOD", ...VALUES.flatMap((v) => Array(5).fill(`$${v}`))].map((v, i) => <span key={i}>{v}</span>)}</div>
    </section>
    <section className="library-section">
      <div className="section-heading"><div><p className="eyebrow">{guest ? "GAME LIBRARY" : "RECENT"}</p><h2>{guest ? "Public games" : "Your games"}</h2></div><div className="library-tools">{!guest && <button className="secondary new-game-button" onClick={onNew}>＋ New game</button>}<label className="search"><span>⌕</span><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search games" /></label></div></div>
      {loading ? <div className="empty-state"><p>Loading games…</p></div> : filtered.length && guest ? <div className="game-grid">{filtered.map((game) => <article className="game-card" key={game.id}>
        <div className="card-board">{game.categories.map((c, i) => <span key={i}>{c.name.slice(0, 2)}</span>)}</div>
        <div className="card-meta"><span>PUBLIC</span><time>{new Date(game.updatedAt).toLocaleDateString()}</time></div>
        <h3>{game.title}</h3><p>{game.subtitle || "Ready for class"}</p>
        <div className="card-actions"><button className="primary" onClick={() => onPlay(game)}>Play</button></div>
      </article>)}</div> : filtered.length ? <div className="saved-game-list"><div className="saved-list-labels"><span>Name</span><span>Access</span><span>Last modified</span><span></span></div>{filtered.map((game) => { const access = VISIBILITY[game.visibility] || VISIBILITY.private; return <article className="saved-game-row" key={game.id}><button className="saved-board" aria-label={`Edit ${game.title}`} onClick={() => onEdit(game)}>{game.categories.slice(0, 5).map((category, index) => <i key={index}>{category.name.slice(0, 1)}</i>)}</button><div className="saved-game-title"><button onClick={() => onEdit(game)}>{game.title}</button><p>{game.subtitle || "No description"}</p></div><span className={`access-chip ${game.visibility}`}><VisibilityIcon type={access.icon} />{access.label}</span><time>{new Date(game.updatedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: new Date(game.updatedAt).getFullYear() === new Date().getFullYear() ? undefined : "numeric" })}</time><div className="saved-row-actions"><button onClick={() => onPlay(game)}>Play</button><button onClick={() => onEdit(game)}>Edit</button><button className="share-row-button" onClick={() => onShare(game)}><VisibilityIcon type="link" /> Share</button><button className="row-delete" aria-label={`Delete ${game.title}`} title="Delete game" onClick={() => onDelete(game)}><TrashIcon /></button></div></article>; })}</div> : <div className="empty-state"><div className="empty-icon">✦</div><h3>{query ? "No matching games" : "No games yet"}</h3><p>{guest ? "No public games are available." : "Create your first board to get started."}</p>{!guest && !query && <button className="primary" onClick={onNew}>Create a game</button>}</div>}
    </section>
  </>;
}

function Editor({ game, setGame, onBack, onPreview, onAiEdit, autosaveStatus, onRetrySave, onCopyLink }) {
  const [categoryIndex, setCategoryIndex] = useState(0);
  const [instruction, setInstruction] = useState("");
  const [messages, setMessages] = useState([{ id: crypto.randomUUID(), role: "assistant", text: "Tell me what you want to change. I’ll preserve the rest of the game and return a complete revised draft." }]);
  const [assistantBusy, setAssistantBusy] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const threadRef = useRef(null);
  const category = game.categories[categoryIndex];
  const completedClues = game.categories.flatMap((item) => item.clues).filter((clue) => clue.clue.trim() && clue.response.trim()).length;
  const complete = isCompleteGame(game);
  useEffect(() => { threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: "smooth" }); }, [messages, assistantBusy]);
  function commit(next) {
    setGame(next.visibility !== "private" && !isCompleteGame(next) ? { ...next, visibility: "private" } : next);
  }
  function updateCategory(field, value) {
    const next = structuredClone(game); next.categories[categoryIndex][field] = value; commit(next);
  }
  function updateClue(index, field, value) {
    const next = structuredClone(game); next.categories[categoryIndex].clues[index][field] = value; commit(next);
  }
  async function applyAiEdit(event) {
    event.preventDefault();
    const request = instruction.trim();
    if (!request || assistantBusy) return;
    setMessages((current) => [...current, { id: crypto.randomUUID(), role: "user", text: request }]);
    setInstruction(""); setAssistantBusy(true);
    try {
      const result = await onAiEdit(request, categoryIndex);
      setMessages((current) => [...current, { id: crypto.randomUUID(), role: "assistant", text: result.message }]);
    } catch (error) {
      setMessages((current) => [...current, { id: crypto.randomUUID(), role: "error", text: error.message || "I couldn’t apply that edit. Please try again." }]);
    }
    finally { setAssistantBusy(false); }
  }
  return <section className="editor-page">
    <button className="editor-back" onClick={onBack}>← My games</button>
    <div className="editor-heading"><div className="editor-title-fields"><div className="editor-kicker"><span>GAME EDITOR</span><span className="completion-pill">{completedClues}/25 clues ready</span></div><label>Game title<input className="title-input" value={game.title} onChange={(e) => commit({ ...game, title: e.target.value })} placeholder="Name your game" /></label><label>Description<textarea className="subtitle-input" rows="2" value={game.subtitle} onChange={(e) => commit({ ...game, subtitle: e.target.value })} placeholder="Add a short description for players" /></label></div>
    <div className="editor-actions"><div className={`autosave-status ${autosaveStatus}`} role="status">{autosaveStatus === "saving" ? <><i></i>Saving…</> : autosaveStatus === "error" ? <button onClick={onRetrySave}>Save failed · Retry</button> : <><span>✓</span> All changes saved</>}</div><button className="secondary" onClick={onPreview}>Preview</button><button className="share-button" onClick={() => setShareOpen(true)}><VisibilityIcon type={VISIBILITY[game.visibility]?.icon || "lock"} /><span>Share</span></button></div></div>
    <div className="editor-workspace"><aside className="category-nav"><p>Categories</p>{game.categories.map((c, i) => <button className={i === categoryIndex ? "active" : ""} key={i} onClick={() => setCategoryIndex(i)}><span>{i + 1}</span><strong>{c.name || `Category ${i + 1}`}</strong></button>)}</aside>
    <section className="category-panel"><div className="category-heading"><span>CATEGORY {categoryIndex + 1}</span><input value={category.name} onChange={(e) => updateCategory("name", e.target.value)} /><small>Difficulty increases from $100 to $500.</small></div>
    <div className="clue-list">{category.clues.map((clue, i) => <article className="clue-editor" key={i}><div className="value-badge">${VALUES[i]}</div><div><label>Clue<textarea rows="2" value={clue.clue} onChange={(e) => updateClue(i, "clue", e.target.value)} /></label><label>Correct response<input value={clue.response} onChange={(e) => updateClue(i, "response", e.target.value)} /></label><details><summary>Instructor note</summary><textarea rows="2" value={clue.notes || ""} onChange={(e) => updateClue(i, "notes", e.target.value)} /></details></div></article>)}</div></section>
    <aside className="editor-help ai-assistant"><div className="assistant-header"><div className="assistant-mark">✦</div><div><h3>Game assistant</h3><span>Gemini Flash-Lite</span></div></div><div className="focus-chip">Focused on: {category.name}</div><div className="chat-thread" ref={threadRef} aria-live="polite">{messages.map((message) => <div className={`chat-message ${message.role}`} key={message.id}>{message.text}</div>)}{assistantBusy && <div className="chat-message assistant typing" aria-label="Gemini is working"><i></i><i></i><i></i></div>}</div><div className="suggestion-row"><button onClick={() => setInstruction("Make the $400 and $500 clues harder")}>Make harder</button><button onClick={() => setInstruction("Check this category for accuracy and ambiguity")}>Check accuracy</button></div><form className="chat-composer" onSubmit={applyAiEdit}><textarea rows="2" value={instruction} onChange={(e) => setInstruction(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form.requestSubmit(); } }} placeholder="Ask for a change…" aria-label="Message the game assistant" /><button aria-label="Send message" disabled={assistantBusy || !instruction.trim()}>↑</button></form><small>Enter to send • Shift+Enter for a new line. Always review AI changes.</small></aside></div>
    {shareOpen && <ShareDialog game={game} complete={complete} saving={autosaveStatus === "saving"} onClose={() => setShareOpen(false)} onVisibility={(visibility) => commit({ ...game, visibility })} onCopy={onCopyLink} />}
  </section>;
}

function Play({ game: initial, onBack, backLabel }) {
  const [game, setGame] = useState(() => normalize(initial));
  const [teams, setTeams] = useState([{ id: crypto.randomUUID(), name: "Team 1", score: 0 }, { id: crypto.randomUUID(), name: "Team 2", score: 0 }]);
  const [selected, setSelected] = useState(null); const [revealed, setRevealed] = useState(false);
  function finish(teamId) {
    const value = VALUES[selected.q];
    if (teamId) setTeams(teams.map((t) => t.id === teamId ? { ...t, score: t.score + value } : t));
    const next = structuredClone(game); next.categories[selected.c].clues[selected.q].used = true; setGame(next); setSelected(null); setRevealed(false);
  }
  const remaining = game.categories.flatMap((category) => category.clues).filter((clue) => !clue.used).length;
  return <section className="play-page"><header className="game-masthead"><button className="game-nav-button" onClick={onBack}>{backLabel}</button><div className="game-title-lockup"><span className="game-show-label">CLASSROOM JEOPARDY</span><h1>{game.title}</h1>{game.subtitle && <p>{game.subtitle}</p>}</div><div className="game-status"><span>{remaining} clues left</span><button onClick={() => setGame(normalize(initial))}>Reset board</button></div></header>
    <div className="scorebar">{teams.map((team) => <div className="team" key={team.id}><input aria-label={`${team.name} name`} value={team.name} onChange={(e) => setTeams(teams.map((t) => t.id === team.id ? { ...t, name: e.target.value } : t))} /><div><button aria-label={`Subtract $100 from ${team.name}`} onClick={() => setTeams(teams.map((t) => t.id === team.id ? { ...t, score: t.score - 100 } : t))}>−</button><strong>{team.score < 0 ? "−" : ""}${Math.abs(team.score)}</strong><button aria-label={`Add $100 to ${team.name}`} onClick={() => setTeams(teams.map((t) => t.id === team.id ? { ...t, score: t.score + 100 } : t))}>+</button></div></div>)}{teams.length < 4 && <button className="add-team" onClick={() => setTeams([...teams, { id: crypto.randomUUID(), name: `Team ${teams.length + 1}`, score: 0 }])}>+ Add team</button>}</div>
    <div className="game-board">{game.categories.map((c, i) => <div className="board-category" key={`h${i}`}>{c.name}</div>)}{VALUES.flatMap((value, q) => game.categories.map((c, i) => <button className={`board-clue ${c.clues[q].used ? "used" : ""}`} key={`${i}-${q}`} disabled={c.clues[q].used} onClick={() => setSelected({ c: i, q })}>{c.clues[q].used ? "" : `$${value}`}</button>))}</div>
    {selected && <div className="modal" onMouseDown={(e) => e.target === e.currentTarget && setSelected(null)}><div className="clue-modal"><button className="close" onClick={() => setSelected(null)}>×</button><p className="modal-category">{game.categories[selected.c].name} · ${VALUES[selected.q]}</p><h2>{game.categories[selected.c].clues[selected.q].clue}</h2>{!revealed ? <button className="primary reveal" onClick={() => setRevealed(true)}>Reveal response</button> : <><div className="response"><span>CORRECT RESPONSE</span><strong>{game.categories[selected.c].clues[selected.q].response}</strong>{game.categories[selected.c].clues[selected.q].notes && <p>{game.categories[selected.c].clues[selected.q].notes}</p>}</div><div className="award"><span>Award to:</span>{teams.map((t) => <button key={t.id} onClick={() => finish(t.id)}>{t.name}</button>)}<button onClick={() => finish(null)}>No award</button></div></>}</div></div>}
  </section>;
}

function Settings({ onClose, initialTab = "account" }) {
  const [apiKey, setApiKey] = useState(() => localStorage.getItem("jeopardy-gemini-key") || "");
  const [keyMessage, setKeyMessage] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState(initialTab);
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", closeOnEscape);
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener("keydown", closeOnEscape); };
  }, [onClose]);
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
  return <div className="modal settings-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><div className="settings" role="dialog" aria-modal="true" aria-labelledby="settings-title"><button className="close" aria-label="Close settings" onClick={onClose}>×</button>
    <p className="eyebrow">SETTINGS</p><h2 id="settings-title">Your studio</h2><div className="settings-tabs" role="tablist"><button className={tab === "account" ? "active" : ""} onClick={() => setTab("account")}>Account & security</button><button className={tab === "ai" ? "active" : ""} onClick={() => setTab("ai")}>AI builder</button></div>
    {tab === "account" && <form onSubmit={updatePassword}><h3>Change password</h3><p className="muted settings-intro">Update the password for this account. You’ll stay signed in on this browser.</p><label>Current password<input autoFocus type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} /></label>
    <label>New password<input type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} /></label>
    <p className="muted password-help">Use at least 12 characters. Avoid common passwords and passwords similar to your username.</p>
    <label>Confirm new password<input type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} /></label>
    <button className="primary wide" disabled={busy || !currentPassword || !newPassword || !confirmPassword}>{busy ? "Updating…" : "Update password"}</button>
    {error && <p className="form-error" role="alert">{error}</p>}
    {message && <p className="settings-message" role="status">{message}</p>}</form>}
    {tab === "ai" && <section className="settings-panel"><h3>AI game builder</h3><p className="muted settings-intro">Initial boards use Gemini Flash. Quick edits in the editor use Flash-Lite.</p><label>Gemini API key<input autoFocus type="password" value={apiKey} onChange={(e) => { setApiKey(e.target.value); setKeyMessage(""); }} placeholder="Paste your Gemini API key" /></label><p className="muted password-help">Saved only in this browser and sent directly to Google. It never passes through the game server.</p><button className="primary wide" onClick={() => { localStorage.setItem("jeopardy-gemini-key", apiKey.trim()); setKeyMessage("Gemini API key saved in this browser."); }}>Save API key</button>{keyMessage && <p className="settings-message" role="status">{keyMessage}</p>}</section>}
  </div></div>;
}

function GenerationOverlay({ prompt, sourceNames, onCancel }) {
  const stages = ["Reading your request and sources", "Designing five categories", "Writing 25 clues", "Checking the board"];
  const [stage, setStage] = useState(0);
  useEffect(() => { const timer = setInterval(() => setStage((current) => Math.min(current + 1, stages.length - 1)), 2200); return () => clearInterval(timer); }, []);
  return <div className="modal generation-backdrop"><div className="generation-card" role="status" aria-live="polite"><div className="generation-orbit"><span>✦</span></div><p className="eyebrow">GEMINI FLASH IS BUILDING</p><h2>{stages[stage]}<span className="loading-dots">…</span></h2>{prompt && <p className="generation-prompt">“{prompt}”</p>}{sourceNames.length > 0 && <div className="generation-sources"><strong>Grounded in {sourceNames.length} source{sourceNames.length === 1 ? "" : "s"}</strong><span>{sourceNames.join(" · ")}</span></div>}<div className="generation-progress">{stages.map((label, index) => <div className={index <= stage ? "active" : ""} key={label}><i></i><span>{label}</span></div>)}</div><div className="board-skeleton" aria-hidden="true">{Array.from({ length: 25 }, (_, index) => <i key={index}></i>)}</div><p className="muted">This usually takes under a minute. Keep this tab open.</p><button className="secondary" onClick={onCancel}>Cancel</button></div></div>;
}

function ConfirmDialog({ game, onCancel, onConfirm, busy }) {
  return <div className="modal settings-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onCancel()}><div className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-title"><div className="danger-icon">!</div><h2 id="delete-title">Delete “{game.title}”?</h2><p>This permanently removes the game and any play link.</p><div><button className="secondary" onClick={onCancel}>Keep game</button><button className="danger solid" onClick={onConfirm} disabled={busy}>{busy ? "Deleting…" : "Delete game"}</button></div></div></div>;
}

export default function App() {
  const navigate = useNavigate();
  const route = useLocation();
  const legacySharedId = new URLSearchParams(window.location.search).get("game");
  const publicPlay = matchPath("/public/:id/play", route.pathname);
  const privatePlay = matchPath("/games/:id/play", route.pathname);
  const editorRoute = matchPath("/games/:id/edit", route.pathname);
  const isPublicArea = route.pathname === "/public" || Boolean(publicPlay);
  const [user, setUser] = useState(undefined);
  const [games, setGames] = useState([]); const [game, setGame] = useState(null);
  const [loading, setLoading] = useState(true); const [generating, setGenerating] = useState(false); const [notice, setNotice] = useState("");
  const [autosaveStatus, setAutosaveStatus] = useState("saved");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState("account");
  const [generationPrompt, setGenerationPrompt] = useState("");
  const [generationSourceNames, setGenerationSourceNames] = useState([]);
  const [generationError, setGenerationError] = useState("");
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [sharingGame, setSharingGame] = useState(null);
  const [sharingSaving, setSharingSaving] = useState(false);
  const generationController = useRef(null);
  const autosaveTimer = useRef(null);
  const gameRef = useRef(game);
  const lastSavedSignature = useRef("");
  const saveQueue = useRef(Promise.resolve());
  const inFlightSignature = useRef("");
  const inFlightPromise = useRef(null);

  useEffect(() => { gameRef.current = game; }, [game]);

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
    if (saved && game?.id !== saved.id) {
      const draft = normalize(saved);
      lastSavedSignature.current = saveSignature(draft);
      setAutosaveStatus("saved"); setGame(draft);
    }
  }, [editorRoute?.params.id, games]);

  useEffect(() => { window.scrollTo({ top: 0, behavior: "auto" }); }, [route.pathname]);

  useEffect(() => {
    if (route.pathname === "/settings") {
      setSettingsTab("account");
      setSettingsOpen(true);
      navigate(user ? "/games" : "/", { replace: true });
    }
  }, [route.pathname, user]);

  useEffect(() => {
    if (!editorRoute || !game || game.id !== (editorRoute.params.id === "new" ? game.id : editorRoute.params.id)) return;
    const signature = saveSignature(game);
    if (signature === lastSavedSignature.current) { setAutosaveStatus("saved"); return; }
    clearTimeout(autosaveTimer.current);
    setAutosaveStatus("saving");
    autosaveTimer.current = setTimeout(() => { persistDraft(game).catch(() => {}); }, 700);
    return () => clearTimeout(autosaveTimer.current);
  }, [game, editorRoute?.params.id]);

  async function loadGames(publicMode, gameId) {
    setLoading(true);
    try { const data = publicMode ? await api.listPublic(gameId) : await api.listMine(); setGames(data.games || []); }
    catch (e) { setNotice(e.message); }
    finally { setLoading(false); }
  }
  async function doLogin(username, password) { const me = await api.login(username, password); setUser(me); navigate("/games", { replace: true }); }
  async function doRegister(username, password) { const me = await api.register(username, password); setUser(me); navigate("/games", { replace: true }); }
  async function doLogout() { await api.logout(); setUser(null); setGames([]); setGame(null); navigate("/", { replace: true }); }
  function startEdit(next, isNew = false, alreadySaved = false) {
    const draft = normalize(next);
    lastSavedSignature.current = alreadySaved || !isNew ? saveSignature(draft) : "";
    setAutosaveStatus(alreadySaved || !isNew ? "saved" : "saving");
    setGame(draft); navigate(`/games/${isNew && !alreadySaved ? "new" : draft.id}/edit`, { state: { from: route.pathname } }); scrollTo(0, 0);
  }
  function updateSavedGame(draft, result) {
    const saved = normalize({ ...draft, updatedAt: result.updatedAt, publicUrl: result.publicUrl });
    setGames((current) => [saved, ...current.filter((candidate) => candidate.id !== saved.id)]);
  }
  async function persistDraft(draft) {
    const signature = saveSignature(draft);
    if (signature === lastSavedSignature.current) { setAutosaveStatus("saved"); return null; }
    if (signature === inFlightSignature.current && inFlightPromise.current) return inFlightPromise.current;
    setAutosaveStatus("saving"); inFlightSignature.current = signature;
    const request = saveQueue.current.catch(() => {}).then(() => api.saveGame(draft));
    saveQueue.current = request; inFlightPromise.current = request;
    try {
      const result = await request;
      lastSavedSignature.current = signature; updateSavedGame(draft, result);
      if (editorRoute?.params.id === "new" && gameRef.current?.id === draft.id) navigate(`/games/${draft.id}/edit`, { replace: true, state: route.state });
      if (saveSignature(gameRef.current) === signature) setAutosaveStatus("saved");
      return result;
    } catch (error) {
      if (saveSignature(gameRef.current) === signature) setAutosaveStatus("error");
      throw error;
    } finally {
      if (inFlightSignature.current === signature) { inFlightSignature.current = ""; inFlightPromise.current = null; }
    }
  }
  async function flushAutosave() {
    clearTimeout(autosaveTimer.current);
    const draft = gameRef.current;
    if (!draft || saveSignature(draft) === lastSavedSignature.current) return;
    await persistDraft(draft);
  }
  async function leaveEditor(destination) {
    try {
      await flushAutosave();
      if (destination === "preview") navigate(`/games/${gameRef.current.id}/play`, { state: { from: route.pathname } });
      else if (route.state?.from) navigate(-1);
      else navigate("/games", { replace: true });
    } catch (error) { setNotice(`Your latest changes could not be saved: ${error.message}`); }
  }
  function requireGeminiKey() {
    const apiKey = localStorage.getItem("jeopardy-gemini-key")?.trim();
    if (apiKey) return apiKey;
    setNotice("Add your Gemini API key in Settings to use the AI builder.");
    setSettingsTab("ai");
    setSettingsOpen(true);
    return null;
  }
  async function generateDraft(prompt, sources = [], sourceMode = "strict") {
    const apiKey = requireGeminiKey(); if (!apiKey) return;
    generationController.current?.abort();
    const controller = new AbortController(); generationController.current = controller;
    setGenerationPrompt(prompt); setGenerationSourceNames(sources.map((source) => source.name)); setGenerationError(""); setGenerating(true); setNotice("");
    try {
      const generated = normalize({ ...await gemini.generateGame(apiKey, prompt, sources, sourceMode, controller.signal), visibility: "private" });
      let saved = false;
      try { const result = await api.saveGame(generated); lastSavedSignature.current = saveSignature(generated); updateSavedGame(generated, result); saved = true; }
      catch (saveError) { setNotice(`Your game was created, but the first autosave failed: ${saveError.message}`); }
      startEdit(generated, true, saved);
    }
    catch (error) { if (error.name !== "AbortError") setGenerationError(error.message || "Gemini could not build this game."); }
    finally { if (generationController.current === controller) { generationController.current = null; setGenerating(false); } }
  }
  function cancelGeneration() { generationController.current?.abort(); generationController.current = null; setGenerating(false); }
  async function reviseDraft(instruction, categoryIndex) {
    const apiKey = requireGeminiKey(); if (!apiKey) throw new Error("Add your Gemini API key in Settings, then send your message again.");
    const original = gameRef.current;
    const result = await gemini.reviseGame(apiKey, instruction, original, categoryIndex);
    const revised = normalize({ ...result.game, id: original.id, createdAt: original.createdAt, updatedAt: original.updatedAt, visibility: original.visibility });
    const changes = gemini.findGameChanges(original, revised);
    setGame(revised);
    const shown = changes.slice(0, 3).join(", ");
    const remaining = changes.length - 3;
    return { message: `Updated ${shown}${remaining > 0 ? ` and ${remaining} more field${remaining === 1 ? "" : "s"}` : ""}.${result.retried ? " I used the stronger model after the quick edit returned no changes." : ""}` };
  }
  async function remove() { if (!pendingDelete) return; setDeleting(true); try { await api.deleteGame(pendingDelete.id); setPendingDelete(null); await loadGames(false); setNotice("Game deleted."); } catch (e) { setNotice(e.message); } finally { setDeleting(false); } }
  function copy(target) { const url = playUrl(target); navigator.clipboard.writeText(url).then(() => setNotice("Play link copied.")).catch(() => setNotice(url)); }
  async function changeLibraryVisibility(visibility) {
    if (!sharingGame) return;
    const previous = sharingGame;
    const updated = normalize({ ...sharingGame, visibility });
    setSharingGame(updated); setSharingSaving(true);
    try { const result = await api.saveGame(updated); updateSavedGame(updated, result); setSharingGame(normalize({ ...updated, publicUrl: result.publicUrl, updatedAt: result.updatedAt })); }
    catch (error) { setSharingGame(previous); setNotice(`Sharing could not be updated: ${error.message}`); }
    finally { setSharingSaving(false); }
  }

  const guest = isPublicArea;
  const playId = publicPlay?.params.id || privatePlay?.params.id;
  const playGame = game?.id === playId ? game : games.find((candidate) => candidate.id === playId);
  const editorGame = editorRoute && (editorRoute.params.id === "new" ? game : game?.id === editorRoute.params.id ? game : games.find((candidate) => candidate.id === editorRoute.params.id));
  const isPlay = Boolean(publicPlay || privatePlay);
  const previewingFromEditor = Boolean(privatePlay && route.state?.from?.includes("/edit"));

  if (loading && user === undefined) return <div className="splash"><div className="brand-mark large">J!</div><p>Opening your studio…</p></div>;
  if (!user && !guest) return <Login onLogin={doLogin} onRegister={doRegister} onGuest={() => navigate("/public")} />;
  return <main className={isPlay ? "app-shell play-shell" : "app-shell"}>
    <Header user={user} guest={guest} onHome={() => { setGame(null); navigate(guest ? "/public" : "/games"); }} onNew={() => startEdit(blankGame(), true)} onSettings={() => { setSettingsTab("account"); setSettingsOpen(true); }} onLogout={doLogout} />
    {notice && <div className="notice" role="status"><span>{notice}</span><button aria-label="Dismiss message" onClick={() => setNotice("")}>×</button></div>}
    {!isPlay && !editorRoute && <Library games={games} guest={guest} loading={loading} generating={generating} generationError={generationError} onGenerate={generateDraft} onEdit={startEdit} onPlay={(target) => { setGame(target); navigate(`${guest ? "/public" : "/games"}/${target.id}/play`, { state: { from: guest ? "/public" : "/games" } }); }} onDelete={setPendingDelete} onNew={() => startEdit(blankGame(), true)} onShare={setSharingGame} />}
    {editorRoute && editorGame && <Editor game={editorGame} setGame={setGame} onBack={() => leaveEditor("back")} onPreview={() => leaveEditor("preview")} onAiEdit={reviseDraft} autosaveStatus={autosaveStatus} onRetrySave={() => flushAutosave().catch((error) => setNotice(`Save failed: ${error.message}`))} onCopyLink={() => copy({ publicUrl: `https://jens246.github.io/jeopardy/#/public/${editorGame.id}/play` })} />}
    {isPlay && playGame && <Play key={`${guest ? "public" : "private"}-${playGame.id}`} game={playGame} backLabel={guest ? "← Public games" : previewingFromEditor ? "← Back to editor" : "← My games"} onBack={() => route.state?.from ? navigate(-1) : navigate(guest ? "/public" : "/games", { replace: true })} />}
    {(isPlay || editorRoute) && !loading && !(playGame || editorGame) && <section className="route-empty"><h2>Game not found</h2><button className="primary" onClick={() => navigate(guest ? "/public" : "/games")}>Back to games</button></section>}
    {settingsOpen && <Settings initialTab={settingsTab} onClose={() => setSettingsOpen(false)} />}
    {generating && <GenerationOverlay prompt={generationPrompt} sourceNames={generationSourceNames} onCancel={cancelGeneration} />}
    {pendingDelete && <ConfirmDialog game={pendingDelete} busy={deleting} onCancel={() => setPendingDelete(null)} onConfirm={remove} />}
    {sharingGame && <ShareDialog game={sharingGame} complete={isCompleteGame(sharingGame)} saving={sharingSaving} onClose={() => setSharingGame(null)} onVisibility={changeLibraryVisibility} onCopy={() => copy(sharingGame)} />}
  </main>;
}
