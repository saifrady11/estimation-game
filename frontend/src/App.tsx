
import { useEffect, useState } from "react";
import { api } from "./api";
import { Users, LogOut, Plus, DoorOpen, Trophy, ArrowLeft, Sparkles } from "lucide-react";

type User = { id: string; email: string; username: string; profileId: string; displayName: string };
type Screen = "auth" | "lobby" | "game";
type Player = { userId: string; displayName: string; score: number };
export default function App() {
  const [user,setUser] = useState<User|null>(null);
  const [screen,setScreen] = useState<Screen>("auth");
  const [mode,setMode] = useState<"login"|"register">("login");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [roomName,setRoomName] = useState("Friday Night Estimates");
  const [roomCode,setRoomCode] = useState("EST-482");
  const [roomBusy,setRoomBusy] = useState(false);\n  const [roomId,setRoomId] = useState("");\n  const [players,setPlayers] = useState<Player[]>([]);

  useEffect(()=>{ api.get("/auth/me").then(r=>{setUser(r.data.user);setScreen("lobby");}).catch(()=>{}); },[]);
  async function submit(e:React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError(""); setNotice("");
    const fd = new FormData(e.currentTarget);
    const body = mode==="register"
      ? {email:fd.get("email"),username:fd.get("username"),password:fd.get("password"),displayName:fd.get("displayName")}
      : {email:fd.get("email"),password:fd.get("password")};
    try { const r=await api.post(`/auth/${mode}`,body); setUser(r.data.user);setScreen("lobby"); }
    catch(err:any){setError(err.response?.data?.error || "Something went wrong. Check the backend connection.");}
    finally{setBusy(false);}
  }
  async function logout(){try{await api.post("/auth/logout");}finally{setUser(null);setScreen("auth");setPlayers([]);setRoomId("");}}\n  async function createRoom(){\n    if(!roomName.trim()){setNotice("Enter a room name.");return;}\n    setRoomBusy(true);setNotice("");\n    try{const r=await api.post("/rooms",{name:roomName,maxPlayers:6});setRoomId(r.data.room.id);setRoomCode(r.data.room.code);setRoomName(r.data.room.name);setPlayers(r.data.players||[]);setScreen("game");}\n    catch(err:any){setNotice(err.response?.data?.error||"Could not create the room. Please try again.");}\n    finally{setRoomBusy(false);}\n  }\n  async function joinRoom(){\n    if(!roomCode.trim()){setNotice("Enter a room code.");return;}\n    setRoomBusy(true);setNotice("");\n    try{const r=await api.post("/rooms/join",{code:roomCode});setRoomId(r.data.room.id);setRoomCode(r.data.room.code);setRoomName(r.data.room.name);setPlayers(r.data.players||[]);setScreen("game");}\n    catch(err:any){setNotice(err.response?.data?.error||"Could not join the room. Please check the code.");}\n    finally{setRoomBusy(false);}\n  }
  if(screen==="auth") return <main className="auth-shell"><section className="auth-card">
    <div className="brand"><span className="brand-icon"><Sparkles/></span><span>ESTIMATE<span className="accent">.</span></span></div>
    <p className="eyebrow">THE MULTIPLAYER ESTIMATION GAME</p><h1>{mode==="login"?"Welcome back":"Create your account"}</h1>
    <p className="muted">Make your best estimate. See how close your friends get.</p>
    <form onSubmit={submit} className="auth-form">
      {mode==="register"&&<label>Display name<input name="displayName" placeholder="Your name" required maxLength={100}/></label>}
      {mode==="register"&&<label>Username<input name="username" placeholder="username" required minLength={3} maxLength={50}/></label>}
      <label>Email<input name="email" type="email" placeholder="you@example.com" required/></label>
      <label>Password<input name="password" type="password" placeholder="At least 8 characters" required minLength={mode==="register"?8:1}/></label>
      {error&&<p className="error">{error}</p>}
      <button className="primary" disabled={busy}>{busy?"Please wait…":mode==="login"?"Log in":"Create account"}</button>
    </form>
    <p className="switch">{mode==="login"?"New here?":"Already have an account?"} <button onClick={()=>{setMode(mode==="login"?"register":"login");setError("");}}>{mode==="login"?"Create account":"Log in"}</button></p>
  </section></main>;

  return <main className="app-shell"><header className="topbar"><div className="brand"><span className="brand-icon"><Sparkles/></span>ESTIMATE<span className="accent">.</span></div><div className="user-chip"><span className="avatar">{user?.displayName?.slice(0,1).toUpperCase()}</span><span>{user?.displayName}</span><button className="icon-btn" onClick={logout} title="Log out"><LogOut size={17}/></button></div></header>
    {screen==="lobby"?<section className="content"><p className="eyebrow">YOUR PLAYGROUND</p><h1>Game lobby</h1><p className="muted">Create a room or join your friends to start estimating.</p>
      <div className="lobby-grid"><article className="panel"><div className="panel-icon"><Plus/></div><h2>Create a room</h2><p className="muted">Start a new game and invite your friends.</p><label>Room name<input value={roomName} onChange={e=>setRoomName(e.target.value)} /></label><button className="primary" disabled={roomBusy} onClick={createRoom}>{roomBusy?"Creating…":"Create room"} <ArrowLeft className="rotate" size={17}/></button></article>
      <article className="panel"><div className="panel-icon"><DoorOpen/></div><h2>Join a room</h2><p className="muted">Enter the room code shared by your host.</p><label>Room code<input value={roomCode} onChange={e=>setRoomCode(e.target.value.toUpperCase())} /></label><button className="secondary" disabled={roomBusy} onClick={joinRoom}>{roomBusy?"Joining…":"Join room"}</button></article></div>
      {notice&&<p className="notice">{notice}</p>}<div className="section-heading"><h2>How to play</h2><span className="muted">3 simple steps</span></div><div className="steps"><div><b>01</b><strong>Join a room</strong><span>Play with your group.</span></div><div><b>02</b><strong>Make an estimate</strong><span>Choose the answer you think is right.</span></div><div><b>03</b><strong>Get the closest</strong><span>Compare results and win points.</span></div></div>
    </section>:<section className="content"><button className="back" onClick={()=>setScreen("lobby")}><ArrowLeft size={16}/> Back to lobby</button><div className="game-head"><div><p className="eyebrow">ROOM {roomCode}</p><h1>{roomName}</h1><p className="muted">Round 1 · Estimation phase</p></div><span className="status">WAITING FOR ESTIMATES</span></div>
      <div className="game-grid"><article className="panel question"><p className="eyebrow">QUESTION OF THE ROUND</p><h2>How many bones are there in the adult human body?</h2><p className="muted">Submit your best estimate. Closest answer wins this round.</p><div className="estimate-input"><input type="number" placeholder="Your estimate" min="0"/><button className="primary" onClick={()=>setNotice("Voting API is not connected yet. Your estimate was not saved.")}>Submit estimate</button></div></article>
      <article className="panel"><div className="section-heading"><h2><Users size={18}/> Players</h2><span className="muted">1 / 4</span></div><div className="player"><span className="avatar">Y</span><div><strong>{user?.displayName}</strong><small>Host · You</small></div><span className="online"/></div><div className="player placeholder"><span className="avatar">?</span><div><strong>Waiting for player</strong><small>Invite a friend</small></div></div><div className="player placeholder"><span className="avatar">?</span><div><strong>Waiting for player</strong><small>Invite a friend</small></div></div></article></div>
      {notice&&<p className="notice">{notice}</p>}<div className="score-panel"><Trophy/><div><strong>Ready to reveal?</strong><span className="muted">The host can reveal results when everyone has voted.</span></div><button className="secondary" onClick={()=>setNotice("Round results and scoring will be enabled when the game API is implemented.")}>Reveal results</button></div>
      <p className="muted tiny">Room created and stored in the game database. Share code <strong>{roomCode}</strong> with your friends.</p>
    </section>}
  </main>;
}
