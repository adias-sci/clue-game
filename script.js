import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const supabase = createClient(window.MYSTERY_SUPABASE_URL, window.MYSTERY_SUPABASE_KEY);

const suspects = ["Avery Scarlet", "Blake Plum", "Casey Peacock", "Devon Green", "Emerson Mustard", "Finley White"];
const weapons = ["Candlestick", "Dagger", "Rope", "Wrench", "Revolver", "Lead Pipe"];
const rooms = ["Kitchen", "Ballroom", "Conservatory", "Library", "Study", "Hall", "Lounge", "Dining Room", "Billiard Room"];

const mysteryCards = [
  { id:"secret_passage", name:"Secret Passage", type:"power", text:"Use later to move to any room instead of rolling." },
  { id:"extra_roll", name:"Extra Roll", type:"power", text:"Use later to roll again after moving." },
  { id:"peek_note", name:"Private Peek", type:"power", text:"Use now or later to secretly view one random card from any player." },
  { id:"block_show", name:"Refuse to Reveal", type:"power", text:"Use later to block showing one card when disproving." },
  { id:"quick_step", name:"Quick Step", type:"power", text:"Use later to add +3 to your dice roll." },
  { id:"safe", name:"Stay Safe", type:"power", text:"Keep this card. It cancels one non-final hazard." },
  { id:"storm", name:"Storm Delay", type:"hazard", text:"Lose your next movement. You may still suggest if already in a room." },
  { id:"shuffle", name:"Secret Shuffle", type:"hazard", text:"Move to the Foyer immediately." },
  { id:"clock_1", name:"Clock Strikes I", type:"hazard", text:"The clock advances." },
  { id:"clock_2", name:"Clock Strikes II", type:"hazard", text:"The clock advances." },
  { id:"clock_3", name:"Clock Strikes III", type:"hazard", text:"The clock advances." },
  { id:"final_clock", name:"Final Clock Card", type:"hazard", text:"You are out unless you have Stay Safe." }
];

const colors = ["#e7b85f", "#9ad0ff", "#ff9a9a", "#9affb5", "#d7a2ff", "#fff09a"];
const boardLayout = [
  ["Kitchen","Kitchen","Hallway","Ballroom","Ballroom","Hallway","Conservatory","Conservatory","Empty"],
  ["Kitchen","Kitchen","Hallway","Ballroom","Ballroom","Hallway","Conservatory","Conservatory","Hallway"],
  ["Hallway","Hallway","Hallway","Hallway","Hallway","Hallway","Hallway","Hallway","Hallway"],
  ["Dining Room","Dining Room","Hallway","Billiard Room","Billiard Room","Hallway","Library","Library","Hallway"],
  ["Dining Room","Dining Room","Hallway","Billiard Room","Billiard Room","Hallway","Library","Library","Hallway"],
  ["Hallway","Hallway","Hallway","Hallway","Center","Hallway","Hallway","Hallway","Hallway"],
  ["Study","Study","Hallway","Hall","Hall","Hallway","Lounge","Lounge","Hallway"],
  ["Study","Study","Hallway","Hall","Hall","Hallway","Lounge","Lounge","Hallway"],
  ["Empty","Hallway","Hallway","Hallway","Hallway","Hallway","Hallway","Hallway","Foyer"]
];
const starts = [{row:8,col:8},{row:8,col:1},{row:0,col:8},{row:8,col:0},{row:0,col:2},{row:5,col:0}];

let state = freshState();
let mode = "solo";
let gameCode = null;
let myId = null;
let isHost = false;
let channel = null;
let pollTimer = null;
let notes = JSON.parse(localStorage.getItem("mysteryNotes") || "{}");

const $ = id => document.getElementById(id);

$("soloBtn").onclick = () => openLobby("solo");
$("localBtn").onclick = () => openLobby("local");
$("hostBtn").onclick = hostOnline;
$("joinBtn").onclick = () => openLobby("join");
$("backBtn").onclick = showHome;
$("lobbyAction").onclick = lobbyAction;
$("startBtn").onclick = startGame;
$("copyBtn").onclick = () => navigator.clipboard?.writeText(gameCode || "");
$("resetBtn").onclick = () => location.reload();
$("rollBtn").onclick = rollDice;
$("mysteryBtn").onclick = drawMystery;
$("usePowerBtn").onclick = usePower;
$("suggestBtn").onclick = makeSuggestion;
$("accuseBtn").onclick = makeAccusation;
$("endTurnBtn").onclick = () => endTurn();

function freshState() {
  return {
    status:"lobby", players:[], current:0, solution:null,
    mysteryDeck:shuffle([...mysteryCards]), mysteryDrawn:[],
    turnRolled:false, currentRoll:0, reachable:[], lastShown:{}, log:[]
  };
}

function openLobby(kind) {
  mode = kind === "join" ? "online" : kind;
  isHost = kind !== "join" && kind !== "online";
  gameCode = null; myId = null; state = freshState();
  $("homeScreen").classList.add("hidden"); $("gameScreen").classList.add("hidden"); $("lobbyScreen").classList.remove("hidden");
  $("codeBox").classList.add("hidden"); $("joinCode").classList.toggle("hidden", kind !== "join");
  $("startBtn").classList.add("hidden"); $("playersList").innerHTML = ""; $("statusText").textContent = "";
  $("lobbyAction").classList.remove("hidden"); $("playerName").value = "";
  $("lobbyTitle").textContent = kind === "solo" ? "Single Player" : kind === "local" ? "Pass-and-Play Lobby" : "Join Online Game";
  $("lobbyHelp").textContent = kind === "solo" ? "Enter your name. Bots will join automatically." : kind === "local" ? "Add 2–6 players." : "Enter the game code and your name.";
}

function showHome() {
  stopSync();
  $("homeScreen").classList.remove("hidden"); $("lobbyScreen").classList.add("hidden"); $("gameScreen").classList.add("hidden");
}

async function hostOnline() {
  mode = "online"; isHost = true; myId = makeId(); gameCode = makeCode(); state = freshState();
  const { error } = await supabase.from("mystery_games").insert({ code: gameCode, state });
  if (error) return msg("Supabase Error", error.message + " — Make sure you ran the updated SQL setup.");
  subscribe(gameCode);
  $("homeScreen").classList.add("hidden"); $("lobbyScreen").classList.remove("hidden");
  $("lobbyTitle").textContent = "Host Online Game"; $("lobbyHelp").textContent = "Share the code. Add yourself, then start the game.";
  $("codeBox").classList.remove("hidden"); $("codeText").textContent = gameCode; $("joinCode").classList.add("hidden"); $("startBtn").classList.remove("hidden");
}

async function lobbyAction() {
  const name = $("playerName").value.trim();
  if (!name) return msg("Name needed", "Enter a detective name.");

  if (mode === "solo") {
    state = freshState(); addPlayer(name, "human");
    ["Bot Plum", "Bot Peacock", "Bot Green"].forEach(n => addPlayer(n, "bot"));
    myId = state.players[0].id; isHost = true; return startGame();
  }

  if (mode === "local") {
    if (state.players.length >= 6) return msg("Full", "Maximum 6 players.");
    addPlayer(name, "human"); $("playerName").value = ""; renderLobby(); $("startBtn").classList.toggle("hidden", state.players.length < 2); return;
  }

  if (mode === "online" && !isHost) {
    const code = $("joinCode").value.trim().toUpperCase();
    const { data, error } = await supabase.from("mystery_games").select("state").eq("code", code).single();
    if (error || !data) return msg("Game not found", "Check the code and try again.");
    state = data.state; gameCode = code; myId = makeId();
    if (state.status !== "lobby") return msg("Already started", "That game has already started.");
    if (state.players.length >= 6) return msg("Full", "That game already has 6 players.");
    state.players.push(makePlayer(name, "human", state.players.length, myId));
    await saveState();
    subscribe(code);
    $("codeBox").classList.remove("hidden"); $("codeText").textContent = code; $("joinCode").classList.add("hidden");
    $("lobbyAction").classList.add("hidden"); $("statusText").textContent = "Joined. Waiting for host.";
    renderLobby();
  }

  if (mode === "online" && isHost) {
    if (state.players.some(p => p.id === myId)) return;
    state.players.push(makePlayer(name, "human", state.players.length, myId));
    await saveState(); $("playerName").value = ""; renderLobby();
  }
}

function addPlayer(name, kind) { state.players.push(makePlayer(name, kind, state.players.length)); }
function makePlayer(name, kind, i, id = makeId()) {
  return { id, name, kind, hand:[], powers:[], row:starts[i].row, col:starts[i].col, active:true, skipMove:false, color:colors[i % colors.length] };
}

async function startGame() {
  if (state.players.length < 2) return msg("Need players", "Add at least 2 players.");
  const solution = { suspect:pick(suspects), weapon:pick(weapons), room:pick(rooms) };
  const deck = shuffle([
    ...suspects.filter(x => x !== solution.suspect).map(name => ({type:"suspect", name})),
    ...weapons.filter(x => x !== solution.weapon).map(name => ({type:"weapon", name})),
    ...rooms.filter(x => x !== solution.room).map(name => ({type:"room", name}))
  ]);
  state.players = state.players.map(p => ({...p, hand:[], powers:p.powers || []}));
  deck.forEach((card, i) => state.players[i % state.players.length].hand.push(card));
  Object.assign(state, { status:"playing", solution, log:["The mystery begins. The secret case file is sealed."] });
  await changed();
  enterGame();
}

function enterGame() {
  $("homeScreen").classList.add("hidden"); $("lobbyScreen").classList.add("hidden"); $("gameScreen").classList.remove("hidden");
  renderAll(); setTimeout(botTurn, 600);
}

function renderLobby() {
  $("playersList").innerHTML = "";
  state.players.forEach((p,i) => {
    const s = document.createElement("span"); s.className = "chip";
    s.innerHTML = `<span class="token" style="background:${p.color}">${escapeHtml(p.name[0])}</span>${i+1}. ${escapeHtml(p.name)}${p.kind==="bot"?" / Bot":""}`;
    $("playersList").appendChild(s);
  });
}

function renderAll() {
  if (state.status === "lobby") return renderLobby();
  if (state.status === "playing" || state.status === "ended") {
    if ($("gameScreen").classList.contains("hidden")) enterGame();
    renderSide(); renderBoard(); renderNotes();
  }
}

function renderSide() {
  const cp = cur(); const me = viewer();
  $("turnName").textContent = cp?.name || "—";
  $("youName").textContent = me ? `You: ${me.name}` : "You: spectator";
  $("locationText").textContent = cp ? `Location: ${tileName(cp.row, cp.col)}` : "Location: —";
  $("rollText").textContent = state.currentRoll ? `Roll: ${state.currentRoll}` : "Roll: —";
  $("mysteryText").textContent = `Mystery cards: ${state.mysteryDrawn.length} drawn`;
  const mine = isMyTurn();
  $("rollBtn").disabled = !mine || state.turnRolled || !cp?.active || cp.skipMove;
  $("mysteryBtn").disabled = !mine || !cp?.active || state.mysteryDeck.length === 0;
  $("usePowerBtn").disabled = !mine || !cp?.active || !(viewer()?.powers || []).length;
  $("suggestBtn").disabled = !mine || !isRoom(cp);
  $("accuseBtn").disabled = !mine || !isCenter(cp);
  $("endTurnBtn").disabled = !mine;
  $("turnBadge").textContent = state.status === "ended" ? "Game Over" : mine ? "Your Turn" : "Waiting";

  const hand = mode === "local" ? cp?.hand || [] : me?.hand || [];
  $("hand").innerHTML = hand.map(c => `<div class="card ${c.type}">${label(c.type)}: ${escapeHtml(c.name)}</div>`).join("") || "<p class='hint'>No cards.</p>";

  const powers = mode === "local" ? cp?.powers || [] : me?.powers || [];
  $("powers").innerHTML = powers.map(c => `<div class="card power"><strong>${escapeHtml(c.name)}</strong><br><span class="hint">${escapeHtml(c.text)}</span></div>`).join("") || "<p class='hint'>No power-ups.</p>";

  const shown = me ? state.lastShown?.[me.id] : null;
  $("shownBox").classList.toggle("hidden", !shown);
  if (shown) $("shownText").textContent = shown;
  $("log").innerHTML = [...state.log].reverse().slice(0,80).map(x => `<p>${escapeHtml(x)}</p>`).join("");
}

function renderBoard() {
  $("board").innerHTML = "";
  for (let r=0;r<boardLayout.length;r++) for (let c=0;c<boardLayout[r].length;c++) {
    const name = boardLayout[r][c];
    const b = document.createElement("button");
    b.className = `tile ${name==="Empty"?"empty":name==="Center"?"center":rooms.includes(name)?"room":"hall"}`;
    b.textContent = name === "Center" ? "Guessing Room" : name; b.disabled = true;
    if (state.reachable.some(x => x.row===r && x.col===c) && isMyTurn()) {
      b.disabled = false; b.classList.add("reachable"); b.onclick = () => move(r,c);
    }
    const here = state.players.filter(p => p.row===r && p.col===c);
    if (here.length) {
      const d = document.createElement("div"); d.className = "tokens";
      here.forEach(p => { const t=document.createElement("span"); t.className="token"; t.style.background=p.color; t.textContent=p.name[0]; t.title=p.name; t.style.opacity=p.active?1:.35; d.appendChild(t); });
      b.appendChild(d);
    }
    $("board").appendChild(b);
  }
}

function renderNotes() {
  const me = viewer() || cur(); const key = me?.id || "local";
  if (!notes[key]) { notes[key] = {}; [...suspects,...weapons,...rooms].forEach(x => notes[key][x] = false); }
  $("notes").innerHTML = [["Suspects",suspects],["Weapons",weapons],["Rooms",rooms]].map(([title,list]) => `
    <div><h3>${title}</h3>${list.map(n => `<label class="note-card ${notes[key][n]?"checked":""}"><input data-note="${escapeHtml(n)}" type="checkbox" ${notes[key][n]?"checked":""}/><span>${escapeHtml(n)}</span></label>`).join("")}</div>
  `).join("");
  document.querySelectorAll("[data-note]").forEach(i => i.onchange = e => { notes[key][e.target.dataset.note] = e.target.checked; localStorage.setItem("mysteryNotes", JSON.stringify(notes)); renderNotes(); });
}

async function rollDice(boost=0) {
  const p = cur();
  if (p.skipMove) return msg("Storm Delay", "You lose movement this turn, but you may still suggest if you are in a room.");
  const roll = 1 + Math.floor(Math.random()*6) + boost;
  state.currentRoll = roll; state.turnRolled = true; state.reachable = reachable(p.row, p.col, roll); state.log.push(`${p.name} rolled ${roll}.`);
  await changed();
}

async function move(r,c) {
  cur().row = r; cur().col = c; state.reachable = []; state.log.push(`${cur().name} moved to ${tileName(r,c)}.`); await changed();
}

async function drawMystery() {
  const card = state.mysteryDeck.shift();
  state.mysteryDrawn.push(card);
  state.log.push(`${cur().name} drew Mystery Card: ${card.name}.`);
  if (card.type === "power") {
    cur().powers.push(card);
    state.log.push(`${cur().name} gained a power-up: ${card.name}.`);
  } else {
    applyHazard(card);
  }
  checkWinner();
  await changed();
  if (!cur()?.active) await endTurn(true);
}

function applyHazard(card) {
  const p = cur();
  const safeIndex = p.powers.findIndex(x => x.id === "safe");
  if (card.id === "final_clock") {
    if (safeIndex >= 0) {
      p.powers.splice(safeIndex, 1);
      state.log.push(`${p.name}'s Stay Safe card blocked the Final Clock Card.`);
    } else {
      p.active = false;
      state.log.push(`${p.name} is out after drawing the Final Clock Card.`);
    }
    return;
  }
  if (card.id === "storm") {
    p.skipMove = true; state.log.push(`${p.name} must skip their next movement.`);
  }
  if (card.id === "shuffle") {
    p.row = 8; p.col = 8; state.log.push(`${p.name} was sent to the Foyer.`);
  }
}

async function usePower() {
  const p = cur();
  const powers = p.powers || [];
  if (!powers.length) return;
  const choice = await choosePower(powers);
  if (!choice) return;
  const idx = p.powers.findIndex(x => x.id === choice.id);
  if (idx < 0) return;
  const card = p.powers.splice(idx, 1)[0];

  if (card.id === "secret_passage") {
    const room = await chooseRoom("Secret Passage: choose a room");
    if (!room) { p.powers.push(card); return; }
    const pos = firstTile(room);
    p.row = pos.row; p.col = pos.col;
    state.log.push(`${p.name} used Secret Passage and moved to ${room}.`);
  } else if (card.id === "extra_roll") {
    state.turnRolled = false; state.currentRoll = 0; state.reachable = [];
    state.log.push(`${p.name} used Extra Roll and may roll again.`);
  } else if (card.id === "quick_step") {
    await rollDice(3);
    state.log.push(`${p.name} used Quick Step for +3 movement.`);
  } else if (card.id === "peek_note") {
    const others = state.players.filter(x => x.id !== p.id && x.hand.length);
    if (others.length) {
      const target = pick(others); const seen = pick(target.hand);
      state.lastShown[p.id] = `Private Peek: ${target.name} has ${seen.name}`;
      state.log.push(`${p.name} used Private Peek.`);
    }
  } else if (card.id === "block_show" || card.id === "safe") {
    p.powers.push(card);
    return msg("Passive Power", `${card.name} is used automatically when it applies.`);
  }
  await changed();
}

async function makeSuggestion() {
  const room = boardLayout[cur().row][cur().col];
  const g = await chooseTriple("Make Suggestion", room, false); if (!g) return;
  state.log.push(`${cur().name} suggests ${g.suspect}, with the ${g.weapon}, in the ${g.room}.`);
  const shown = refute(g, cur());
  if (shown) {
    state.lastShown[cur().id] = `${shown.card.name} shown by ${shown.player.name}`;
    state.log.push(`${shown.player.name} disproved the suggestion.`);
  } else {
    state.lastShown[cur().id] = "No one could disprove this suggestion.";
    state.log.push("No one could disprove the suggestion.");
  }
  await changed();
}

async function makeAccusation() {
  const g = await chooseTriple("Final Accusation", null, true); if (!g) return;
  if (g.suspect === state.solution.suspect && g.weapon === state.solution.weapon && g.room === state.solution.room) {
    state.status = "ended"; state.winnerId = cur().id; state.log.push(`${cur().name} solved the case and wins!`);
    msg("Case Solved!", `${cur().name} wins! It was ${state.solution.suspect}, with the ${state.solution.weapon}, in the ${state.solution.room}.`);
  } else {
    state.log.push(`${cur().name} made a wrong final accusation in the Guessing Room and is out.`);
    cur().active = false; checkWinner();
  }
  await changed(); if (state.status !== "ended") endTurn(true);
}

async function endTurn(force=false) {
  if (!force && !isMyTurn()) return;
  if (state.players.filter(p => p.active).length <= 1) return;
  cur().skipMove = false;
  do { state.current = (state.current + 1) % state.players.length; } while(!cur().active);
  state.turnRolled = false; state.currentRoll = 0; state.reachable = []; state.log.push(`It is now ${cur().name}'s turn.`);
  await changed(); setTimeout(botTurn, 600);
}

function refute(g, suggester) {
  const start = state.players.findIndex(p => p.id === suggester.id);
  for (let off=1; off<state.players.length; off++) {
    const p = state.players[(start+off)%state.players.length];
    const matches = p.hand.filter(c => c.name === g.suspect || c.name === g.weapon || c.name === g.room);
    if (matches.length) return { player:p, card:pick(matches) };
  }
  return null;
}

function botTurn() {
  if (mode !== "solo" || cur()?.kind !== "bot" || state.status !== "playing") return;
  setTimeout(async () => {
    const roll = 1 + Math.floor(Math.random()*6);
    const opts = reachable(cur().row, cur().col, roll);
    const target = pick(opts.length ? opts : [{row:cur().row,col:cur().col}]);
    cur().row = target.row; cur().col = target.col; state.log.push(`${cur().name} rolled ${roll} and moved to ${tileName(target.row,target.col)}.`);
    if (Math.random() > .65 && state.mysteryDeck.length) { const card = state.mysteryDeck.shift(); state.mysteryDrawn.push(card); if (card.type === "power") cur().powers.push(card); else applyHazard(card); }
    await changed(); endTurn(true);
  }, 700);
}

function checkWinner() {
  const alive = state.players.filter(p => p.active);
  if (alive.length === 1) { state.status = "ended"; state.winnerId = alive[0].id; state.log.push(`${alive[0].name} wins as the last detective standing.`); }
}

function reachable(sr,sc,moves) {
  const seen = new Set([`${sr},${sc}`]), q=[{row:sr,col:sc,d:0}], out=[];
  while(q.length){ const a=q.shift(); if(a.d>0 && a.d<=moves && boardLayout[a.row][a.col] !== "Empty") out.push({row:a.row,col:a.col});
    for(const [dr,dc] of [[1,0],[-1,0],[0,1],[0,-1]]){ const nr=a.row+dr,nc=a.col+dc,t=boardLayout[nr]?.[nc]; if(!t || t==="Empty") continue; const k=`${nr},${nc}`; if(seen.has(k)||a.d+1>moves) continue; seen.add(k); q.push({row:nr,col:nc,d:a.d+1});}
  } return out;
}

async function chooseTriple(title, forcedRoom, accusation) {
  return new Promise(res => {
    $("dialogTitle").textContent = title;
    $("dialogBody").innerHTML = `<div class="dialog-grid">
      <label>Suspect<select id="pickSuspect">${suspects.map(x=>`<option>${x}</option>`).join("")}</select></label>
      <label>Weapon<select id="pickWeapon">${weapons.map(x=>`<option>${x}</option>`).join("")}</select></label>
      <label>Room<select id="pickRoom" ${forcedRoom?"disabled":""}>${rooms.map(x=>`<option ${x===forcedRoom?"selected":""}>${x}</option>`).join("")}</select></label>
      ${accusation?'<p class="hint">Wrong final accusation eliminates you. Final accusations require the Guessing Room.</p>':""}
    </div>`;
    $("choiceDialog").showModal();
    const h=()=>{ $("choiceDialog").removeEventListener("close",h); if($("choiceDialog").returnValue!=="submit") return res(null); res({suspect:$("pickSuspect").value, weapon:$("pickWeapon").value, room:forcedRoom || $("pickRoom").value}); };
    $("choiceDialog").addEventListener("close",h);
  });
}

async function choosePower(powers) {
  return new Promise(res => {
    $("dialogTitle").textContent = "Use Power-Up";
    $("dialogBody").innerHTML = `<div class="dialog-grid"><label>Power-Up<select id="powerPick">${powers.map((p,i)=>`<option value="${i}">${p.name} — ${p.text}</option>`).join("")}</select></label></div>`;
    $("choiceDialog").showModal();
    const h=()=>{ $("choiceDialog").removeEventListener("close",h); if($("choiceDialog").returnValue!=="submit") return res(null); res(powers[Number($("powerPick").value)]); };
    $("choiceDialog").addEventListener("close",h);
  });
}

async function chooseRoom(title) {
  return new Promise(res => {
    $("dialogTitle").textContent = title;
    $("dialogBody").innerHTML = `<div class="dialog-grid"><label>Room<select id="roomPick">${rooms.map(r=>`<option>${r}</option>`).join("")}</select></label></div>`;
    $("choiceDialog").showModal();
    const h=()=>{ $("choiceDialog").removeEventListener("close",h); if($("choiceDialog").returnValue!=="submit") return res(null); res($("roomPick").value); };
    $("choiceDialog").addEventListener("close",h);
  });
}

async function changed(){ if(mode==="online") await saveState(); renderAll(); }
async function saveState(){
  const { error } = await supabase.from("mystery_games").update({ state, updated_at:new Date().toISOString() }).eq("code", gameCode);
  if (error) msg("Save Error", error.message);
}
function subscribe(code) {
  stopSync();
  channel = supabase.channel(`mystery-${code}`)
    .on("postgres_changes", { event:"UPDATE", schema:"public", table:"mystery_games", filter:`code=eq.${code}` }, payload => receiveState(payload.new.state))
    .subscribe();
  pollTimer = setInterval(fetchLatest, 1500);
  fetchLatest();
}
async function fetchLatest() {
  if (!gameCode) return;
  const { data } = await supabase.from("mystery_games").select("state").eq("code", gameCode).single();
  if (data?.state) receiveState(data.state);
}
function receiveState(next) {
  const wasLobby = state.status === "lobby";
  state = next;
  if (state.status === "playing" && wasLobby) enterGame();
  else renderAll();
}
function stopSync() {
  if (channel) supabase.removeChannel(channel);
  if (pollTimer) clearInterval(pollTimer);
  channel = null; pollTimer = null;
}

function cur(){ return state.players[state.current]; }
function viewer(){ return mode==="online" ? state.players.find(p => p.id === myId) : mode==="local" ? cur() : state.players.find(p => p.id === myId) || state.players[0]; }
function isMyTurn(){ return state.status==="playing" && (mode==="local" || cur()?.id === myId); }
function isRoom(p){ return p && rooms.includes(boardLayout[p.row][p.col]); }
function isCenter(p){ return p && boardLayout[p.row][p.col] === "Center"; }
function tileName(r,c){ const n=boardLayout[r][c]; return n==="Center" ? "Guessing Room" : n; }
function firstTile(room){ for(let r=0;r<boardLayout.length;r++) for(let c=0;c<boardLayout[r].length;c++) if(boardLayout[r][c]===room) return {row:r,col:c}; return {row:8,col:8}; }
function makeCode(){ const a="ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; return Array.from({length:6},()=>a[Math.floor(Math.random()*a.length)]).join(""); }
function makeId(){ return "p_" + Math.random().toString(36).slice(2,10); }
function pick(a){ return a[Math.floor(Math.random()*a.length)]; }
function shuffle(a){ const b=[...a]; for(let i=b.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[b[i],b[j]]=[b[j],b[i]];} return b; }
function label(t){ return t[0].toUpperCase()+t.slice(1); }
function escapeHtml(s){ return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c])); }
function msg(title,text){ $("msgTitle").textContent=title; $("msgText").textContent=text; $("msgDialog").showModal(); }
