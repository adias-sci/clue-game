import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";

const suspects = ["Avery Scarlet", "Blake Plum", "Casey Peacock", "Devon Green", "Emerson Mustard", "Finley White"];
const weapons = ["Candlestick", "Dagger", "Rope", "Wrench", "Revolver", "Lead Pipe"];
const rooms = ["Kitchen", "Ballroom", "Conservatory", "Library", "Study", "Hall", "Lounge", "Dining Room", "Billiard Room"];
const clockCards = [
  "A distant clock strikes once.",
  "A shadow crosses the hallway.",
  "The old grandfather clock chimes.",
  "A storm shakes the windows.",
  "Footsteps echo upstairs.",
  "A secret passage slams shut.",
  "The lights flicker ominously.",
  "Final Clock Card"
];

const colors = ["#e7b85f", "#9ad0ff", "#ff9a9a", "#9affb5", "#d7a2ff", "#fff09a"];

const boardLayout = [
  ["Kitchen",    "Kitchen",    "Hallway", "Ballroom",   "Ballroom",   "Hallway", "Conservatory", "Conservatory", "Empty"],
  ["Kitchen",    "Kitchen",    "Hallway", "Ballroom",   "Ballroom",   "Hallway", "Conservatory", "Conservatory", "Hallway"],
  ["Hallway",    "Hallway",    "Hallway", "Hallway",    "Hallway",    "Hallway", "Hallway",      "Hallway",      "Hallway"],
  ["Dining Room","Dining Room","Hallway", "Billiard Room","Billiard Room","Hallway","Library",     "Library",      "Hallway"],
  ["Dining Room","Dining Room","Hallway", "Billiard Room","Billiard Room","Hallway","Library",     "Library",      "Hallway"],
  ["Hallway",    "Hallway",    "Hallway", "Hallway",    "Center",     "Hallway", "Hallway",      "Hallway",      "Hallway"],
  ["Study",      "Study",      "Hallway", "Hall",       "Hall",       "Hallway", "Lounge",       "Lounge",       "Hallway"],
  ["Study",      "Study",      "Hallway", "Hall",       "Hall",       "Hallway", "Lounge",       "Lounge",       "Hallway"],
  ["Empty",      "Hallway",    "Hallway", "Hallway",    "Hallway",    "Hallway", "Hallway",      "Hallway",      "Foyer"]
];

const startPositions = [
  { row: 8, col: 8 },
  { row: 8, col: 1 },
  { row: 0, col: 8 },
  { row: 8, col: 0 },
  { row: 0, col: 2 },
  { row: 5, col: 0 }
];

let firebaseReady = false;
let firebase = {};
let unsubscribe = null;

try {
  const cfg = window.MYSTERY_FIREBASE_CONFIG || {};
  if (cfg.apiKey && cfg.projectId) {
    const app = initializeApp(cfg);
    firebase.auth = getAuth(app);
    firebase.db = getFirestore(app);
    await signInAnonymously(firebase.auth);
    firebaseReady = true;
  }
} catch (err) {
  console.warn("Firebase not ready:", err);
}

const localState = freshState();
let state = localState;
let mode = "solo"; // solo, local, online
let gameCode = null;
let myPlayerId = null;
let isHost = false;
let localNotes = loadNotes();

const $ = (id) => document.getElementById(id);

const screens = {
  home: $("homeScreen"),
  lobby: $("lobbyScreen"),
  game: $("gameScreen")
};

$("firebaseWarning").classList.toggle("hidden", firebaseReady);
$("soloModeBtn").addEventListener("click", () => openLobby("solo"));
$("localModeBtn").addEventListener("click", () => openLobby("local"));
$("hostOnlineBtn").addEventListener("click", hostOnline);
$("joinOnlineBtn").addEventListener("click", () => openLobby("joinOnline"));
$("backHomeBtn").addEventListener("click", showHome);
$("lobbyActionBtn").addEventListener("click", lobbyAction);
$("startGameBtn").addEventListener("click", startGame);
$("copyCodeBtn").addEventListener("click", copyGameCode);
$("resetLocalBtn").addEventListener("click", resetAll);

$("rollBtn").addEventListener("click", rollDice);
$("drawClockBtn").addEventListener("click", drawClockCard);
$("suggestBtn").addEventListener("click", makeSuggestion);
$("accuseBtn").addEventListener("click", makeAccusation);
$("endTurnBtn").addEventListener("click", endTurn);

$("playerNameInput").addEventListener("keydown", e => {
  if (e.key === "Enter") lobbyAction();
});
$("joinCodeInput").addEventListener("keydown", e => {
  if (e.key === "Enter") lobbyAction();
});

function freshState() {
  return {
    status: "lobby",
    players: [],
    currentPlayerIndex: 0,
    solution: null,
    deck: [],
    clockDeck: shuffle([...clockCards]),
    clockDrawn: [],
    turnRolled: false,
    currentRoll: 0,
    reachable: [],
    log: [],
    lastShownCards: {},
    createdAt: Date.now()
  };
}

function showScreen(name) {
  Object.values(screens).forEach(s => s.classList.add("hidden"));
  screens[name].classList.remove("hidden");
}

function showHome() {
  if (unsubscribe) unsubscribe();
  unsubscribe = null;
  state = localState;
  mode = "solo";
  gameCode = null;
  myPlayerId = null;
  isHost = false;
  $("copyCodeBtn").classList.add("hidden");
  showScreen("home");
}

function openLobby(nextMode) {
  mode = nextMode === "joinOnline" ? "online" : nextMode;
  isHost = nextMode === "solo" || nextMode === "local";
  gameCode = null;
  myPlayerId = null;

  $("lobbyTitle").textContent =
    nextMode === "solo" ? "Single Player" :
    nextMode === "local" ? "Pass-and-Play Lobby" :
    nextMode === "joinOnline" ? "Join Online Game" :
    "Online Lobby";

  $("lobbyHelp").textContent =
    nextMode === "solo" ? "Enter your name. Computer detectives will be added automatically." :
    nextMode === "local" ? "Add 2–6 players on this device." :
    "Enter your name and the game code from the host.";

  $("gameCodeBox").classList.add("hidden");
  $("joinCodeBox").classList.toggle("hidden", nextMode !== "joinOnline");
  $("startGameBtn").classList.add("hidden");
  $("lobbyActionBtn").textContent =
    nextMode === "local" ? "Add Player" :
    nextMode === "joinOnline" ? "Join Game" :
    "Continue";

  $("playersList").innerHTML = "";
  $("lobbyStatus").textContent = "";
  $("playerNameInput").value = "";
  showScreen("lobby");
}

async function hostOnline() {
  if (!firebaseReady) {
    message("Firebase Needed", "Online multiplayer needs your Firebase config in firebase-config.js. Single-player and pass-and-play still work.");
    return;
  }

  mode = "online";
  isHost = true;
  gameCode = makeCode();
  myPlayerId = makeId();
  state = freshState();

  await setDoc(doc(firebase.db, "mysteryGames", gameCode), {
    ...state,
    code: gameCode,
    hostId: myPlayerId,
    updatedAt: serverTimestamp()
  });

  subscribeGame(gameCode);
  $("lobbyTitle").textContent = "Host Online Game";
  $("lobbyHelp").textContent = "Share this code with players. Add yourself, then start when everyone has joined.";
  $("gameCodeBox").classList.remove("hidden");
  $("joinCodeBox").classList.add("hidden");
  $("gameCodeText").textContent = gameCode;
  $("copyCodeBtn").classList.remove("hidden");
  $("lobbyActionBtn").textContent = "Add Me";
  $("startGameBtn").classList.remove("hidden");
  $("playersList").innerHTML = "";
  showScreen("lobby");
}

async function lobbyAction() {
  const name = $("playerNameInput").value.trim();
  if (!name) return message("Name Needed", "Enter a detective name.");

  if (mode === "solo") {
    resetStateInPlace(localState);
    addPlayerToState(name, "human");
    ["Bot Plum", "Bot Peacock", "Bot Green"].forEach(n => addPlayerToState(n, "bot"));
    isHost = true;
    myPlayerId = state.players[0].id;
    startGame();
    return;
  }

  if (mode === "local") {
    if (state.players.length >= 6) return message("Lobby Full", "Maximum 6 players.");
    addPlayerToState(name, "human");
    $("playerNameInput").value = "";
    isHost = true;
    $("startGameBtn").classList.toggle("hidden", state.players.length < 2);
    renderLobby();
    return;
  }

  if (mode === "online" && !isHost) {
    const code = $("joinCodeInput").value.trim().toUpperCase();
    if (!firebaseReady) return message("Firebase Needed", "Online multiplayer needs Firebase configured.");
    if (!/^[A-Z0-9]{6}$/.test(code)) return message("Invalid Code", "Enter the 6-character game code.");

    const ref = doc(firebase.db, "mysteryGames", code);
    const snap = await getDoc(ref);
    if (!snap.exists()) return message("Game Not Found", "No game exists with that code.");

    const remote = snap.data();
    if (remote.status !== "lobby") return message("Game Already Started", "This game has already started.");
    if (remote.players.length >= 6) return message("Lobby Full", "This game already has 6 players.");

    gameCode = code;
    myPlayerId = makeId();
    const players = [...remote.players, makePlayer(name, "human", remote.players.length, myPlayerId)];
    await updateDoc(ref, { players, updatedAt: serverTimestamp() });
    subscribeGame(code);
    $("gameCodeBox").classList.remove("hidden");
    $("gameCodeText").textContent = code;
    $("copyCodeBtn").classList.remove("hidden");
    $("joinCodeBox").classList.add("hidden");
    $("lobbyActionBtn").classList.add("hidden");
    $("lobbyStatus").textContent = "Joined. Waiting for host to start.";
    return;
  }

  if (mode === "online" && isHost) {
    if (state.players.some(p => p.id === myPlayerId)) return;
    const players = [...state.players, makePlayer(name, "human", state.players.length, myPlayerId)];
    await savePatch({ players });
    $("playerNameInput").value = "";
  }
}

function addPlayerToState(name, kind = "human") {
  state.players.push(makePlayer(name, kind, state.players.length));
}

function makePlayer(name, kind, index, forcedId) {
  return {
    id: forcedId || makeId(),
    name,
    kind,
    hand: [],
    row: startPositions[index].row,
    col: startPositions[index].col,
    active: true,
    eliminatedReason: "",
    color: colors[index % colors.length]
  };
}

function renderLobby() {
  $("playersList").innerHTML = "";
  state.players.forEach((p, i) => {
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.innerHTML = `<span class="token" style="background:${p.color}">${p.name[0].toUpperCase()}</span> ${i + 1}. ${escapeHtml(p.name)}${p.kind === "bot" ? " / Bot" : ""}`;
    $("playersList").appendChild(chip);
  });
  $("startGameBtn").classList.toggle("hidden", !(isHost && state.players.length >= 2 && mode !== "solo"));
}

async function startGame() {
  if (!isHost) return message("Host Only", "Only the host can start the game.");
  if (state.players.length < 2) return message("Need Players", "Add at least 2 players.");

  const solution = {
    suspect: pick(suspects),
    weapon: pick(weapons),
    room: pick(rooms)
  };

  const remaining = [
    ...suspects.filter(x => x !== solution.suspect).map(name => ({ type: "suspect", name })),
    ...weapons.filter(x => x !== solution.weapon).map(name => ({ type: "weapon", name })),
    ...rooms.filter(x => x !== solution.room).map(name => ({ type: "room", name }))
  ];

  const deck = shuffle(remaining);
  const players = state.players.map(p => ({ ...p, hand: [] }));
  deck.forEach((card, i) => players[i % players.length].hand.push(card));

  const patch = {
    status: "playing",
    players,
    solution,
    deck,
    clockDeck: shuffle([...clockCards]),
    clockDrawn: [],
    currentPlayerIndex: 0,
    turnRolled: false,
    currentRoll: 0,
    reachable: [],
    lastShownCards: {},
    log: [`The mystery begins. The host sealed one suspect, one weapon, and one room in the case file.`]
  };

  if (mode === "online") await savePatch(patch);
  else {
    Object.assign(state, patch);
    enterGame();
  }
}

function enterGame() {
  showScreen("game");
  renderAll();
  maybeBotTurn();
}

function renderAll() {
  if (state.status === "lobby") {
    renderLobby();
    return;
  }
  if (state.status === "playing" || state.status === "ended") {
    if (!screens.game.classList.contains("hidden")) {
      renderSidebar();
      renderBoard();
      renderNotepad();
    } else {
      enterGame();
    }
  }
}

function renderSidebar() {
  const cp = currentPlayer();
  const me = viewerPlayer();

  $("currentPlayerName").textContent = cp ? cp.name : "—";
  $("viewerName").textContent = me ? `You: ${me.name}` : mode === "local" ? "Pass-and-play device" : "Spectator";
  $("currentLocation").textContent = cp ? `Location: ${boardLayout[cp.row][cp.col]}` : "Location: —";
  $("rollResult").textContent = state.currentRoll ? `Roll: ${state.currentRoll}` : "Roll: —";
  $("clockStatus").textContent = `Clock cards: ${state.clockDrawn.length} / 8`;

  const myTurn = isMyTurn();
  const active = cp?.active && state.status === "playing";
  $("rollBtn").disabled = !myTurn || !active || state.turnRolled;
  $("drawClockBtn").disabled = !myTurn || !active || state.clockDrawn.length >= 8;
  $("suggestBtn").disabled = !myTurn || !active || !isInRoom(cp);
  $("accuseBtn").disabled = !myTurn || !active || !isGuessingRoom(cp);
  $("endTurnBtn").disabled = !myTurn || !active;

  $("turnBadge").textContent = state.status === "ended" ? "Game Over" : myTurn ? "Your Turn" : "Waiting";
  $("turnBadge").style.background = myTurn ? "var(--accent)" : "var(--panel-2)";
  $("turnBadge").style.color = myTurn ? "#211708" : "var(--text)";

  renderHand();
  renderShownCard();
  renderLog();
}

function renderHand() {
  const me = viewerPlayer();
  const hand = mode === "local" ? currentPlayer()?.hand || [] : me?.hand || [];
  $("handCount").textContent = `${hand.length} card${hand.length === 1 ? "" : "s"}`;
  $("handCards").innerHTML = "";

  if (!hand.length) {
    $("handCards").innerHTML = `<p class="muted">No cards.</p>`;
    return;
  }

  hand.forEach(card => {
    const div = document.createElement("div");
    div.className = `card ${card.type}`;
    div.textContent = `${label(card.type)}: ${card.name}`;
    $("handCards").appendChild(div);
  });
}

function renderShownCard() {
  const me = viewerPlayer();
  const shown = me ? state.lastShownCards?.[me.id] : null;
  $("shownCardBox").classList.toggle("hidden", !shown);
  if (shown) $("shownCardText").textContent = shown;
}

function renderLog() {
  $("log").innerHTML = "";
  [...(state.log || [])].slice().reverse().slice(0, 80).forEach(line => {
    const p = document.createElement("p");
    p.textContent = line;
    $("log").appendChild(p);
  });
}

function renderBoard() {
  $("board").innerHTML = "";
  for (let r = 0; r < boardLayout.length; r++) {
    for (let c = 0; c < boardLayout[r].length; c++) {
      const name = boardLayout[r][c];
      const tile = document.createElement("button");
      tile.className = "tile";

      if (name === "Empty") tile.classList.add("empty");
      else if (name === "Center") tile.classList.add("center");
      else if (rooms.includes(name)) tile.classList.add("room");
      else tile.classList.add("hall");

      tile.innerHTML = `<span class="name">${name === "Center" ? "Guessing Room" : name}</span>`;
      tile.disabled = true;

      addDoorMarkers(tile, r, c);

      if (state.reachable?.some(pos => pos.row === r && pos.col === c) && isMyTurn()) {
        tile.disabled = false;
        tile.classList.add("reachable");
        tile.addEventListener("click", () => movePlayer(r, c));
      }

      const here = state.players.map((p, i) => ({ ...p, index: i })).filter(p => p.row === r && p.col === c);
      if (here.length) {
        const holder = document.createElement("div");
        holder.className = "tokens";
        here.forEach(p => {
          const token = document.createElement("span");
          token.className = "token";
          token.style.background = p.color;
          token.title = p.name + (p.active ? "" : " / out");
          token.textContent = p.name[0].toUpperCase();
          token.style.opacity = p.active ? "1" : ".38";
          holder.appendChild(token);
        });
        tile.appendChild(holder);
      }

      $("board").appendChild(tile);
    }
  }
}

function addDoorMarkers(tile, r, c) {
  const name = boardLayout[r][c];
  if (!rooms.includes(name)) return;
  for (const [cls, dr, dc] of [["top",-1,0],["bottom",1,0],["left",0,-1],["right",0,1]]) {
    if (boardLayout[r + dr]?.[c + dc] === "Hallway") {
      const door = document.createElement("span");
      door.className = `door ${cls}`;
      tile.appendChild(door);
    }
  }
}

function renderNotepad() {
  const me = viewerPlayer() || currentPlayer();
  const key = me?.id || "local";
  if (!localNotes[key]) {
    localNotes[key] = {};
    [...suspects, ...weapons, ...rooms].forEach(name => localNotes[key][name] = false);
  }

  $("notepad").innerHTML = "";
  [["Suspects", suspects], ["Weapons", weapons], ["Rooms", rooms]].forEach(([title, list]) => {
    const group = document.createElement("div");
    group.className = "note-group";
    group.innerHTML = `<h3>${title}</h3>`;
    list.forEach(name => {
      const row = document.createElement("label");
      row.className = "note-card" + (localNotes[key][name] ? " checked" : "");
      row.innerHTML = `<input type="checkbox" ${localNotes[key][name] ? "checked" : ""}/><span>${name}</span>`;
      row.querySelector("input").addEventListener("change", e => {
        localNotes[key][name] = e.target.checked;
        saveNotes();
        renderNotepad();
      });
      group.appendChild(row);
    });
    $("notepad").appendChild(group);
  });
}

async function rollDice() {
  if (!isMyTurn() || state.turnRolled) return;
  const cp = currentPlayer();
  const roll = 1 + Math.floor(Math.random() * 6);
  const reachable = getReachable(cp.row, cp.col, roll);
  await patchState({
    currentRoll: roll,
    turnRolled: true,
    reachable,
    log: [...state.log, `${cp.name} rolled ${roll}.`]
  });
}

async function movePlayer(row, col) {
  if (!isMyTurn()) return;
  const players = state.players.map((p, i) =>
    i === state.currentPlayerIndex ? { ...p, row, col } : p
  );
  await patchState({
    players,
    reachable: [],
    log: [...state.log, `${currentPlayer().name} moved to ${displayTile(row, col)}.`]
  });
}

async function drawClockCard() {
  if (!isMyTurn()) return;
  if (state.clockDrawn.length >= 8) return;
  const deck = [...state.clockDeck];
  const card = deck.shift();
  const drawn = [...state.clockDrawn, card];
  const log = [...state.log, `${currentPlayer().name} drew a clock card: ${card}`];

  let players = state.players;
  let endedPatch = {};

  if (drawn.length >= 8 || card === "Final Clock Card") {
    players = players.map((p, i) =>
      i === state.currentPlayerIndex ? { ...p, active: false, eliminatedReason: "Drew the final clock card" } : p
    );
    log.push(`${currentPlayer().name} is out after drawing the final clock card.`);
    endedPatch = checkForDefaultWinner(players, log);
  }

  await patchState({
    clockDeck: deck,
    clockDrawn: drawn,
    players,
    log,
    ...endedPatch
  });

  if (drawn.length >= 8 || card === "Final Clock Card") await endTurn(true);
}

async function makeSuggestion() {
  const cp = currentPlayer();
  if (!isMyTurn() || !isInRoom(cp)) return;
  const room = boardLayout[cp.row][cp.col];

  const guess = await askTriple("Make a Suggestion", room, false);
  if (!guess) return;

  const refute = findRefutingCard(guess, cp);
  const lastShownCards = { ...(state.lastShownCards || {}) };
  let log = [...state.log, `${cp.name} suggests ${guess.suspect}, with the ${guess.weapon}, in the ${guess.room}.`];

  if (refute) {
    lastShownCards[cp.id] = `${refute.card.name} shown by ${refute.player.name}`;
    log.push(`${refute.player.name} disproved ${cp.name}'s suggestion.`);
    if (mode === "local" || cp.kind === "bot") {
      message("Suggestion Disproved", `${refute.player.name} shows ${cp.name}: ${refute.card.name}`);
    }
  } else {
    lastShownCards[cp.id] = "No one could disprove this suggestion.";
    log.push("No player could disprove the suggestion.");
  }

  await patchState({ lastShownCards, log });
}

async function makeAccusation() {
  const cp = currentPlayer();
  if (!isMyTurn() || !isGuessingRoom(cp)) {
    message("Guessing Room Required", "Final accusations must be made from the center Guessing Room.");
    return;
  }

  const guess = await askTriple("Make a Final Accusation", null, true);
  if (!guess) return;

  const correct =
    guess.suspect === state.solution.suspect &&
    guess.weapon === state.solution.weapon &&
    guess.room === state.solution.room;

  const log = [...state.log, `${cp.name} makes a final accusation.`];

  if (correct) {
    log.push(`${cp.name} solved the case and wins!`);
    await patchState({
      status: "ended",
      winnerId: cp.id,
      log
    });
    message("Case Solved!", `${cp.name} wins! It was ${state.solution.suspect}, with the ${state.solution.weapon}, in the ${state.solution.room}.`);
    return;
  }

  const players = state.players.map((p, i) =>
    i === state.currentPlayerIndex ? { ...p, active: false, eliminatedReason: "Wrong final accusation" } : p
  );
  log.push(`${cp.name} guessed wrong in the Guessing Room and is out.`);
  const endedPatch = checkForDefaultWinner(players, log);

  await patchState({ players, log, ...endedPatch });
  message("Wrong Accusation", "That was not the solution. You are out, but your cards can still disprove suggestions.");
  await endTurn(true);
}

function findRefutingCard(guess, suggester) {
  const start = state.players.findIndex(p => p.id === suggester.id);
  for (let offset = 1; offset < state.players.length; offset++) {
    const player = state.players[(start + offset) % state.players.length];
    const matches = player.hand.filter(card =>
      card.name === guess.suspect || card.name === guess.weapon || card.name === guess.room
    );
    if (matches.length) return { player, card: pick(matches) };
  }
  return null;
}

async function endTurn(force = false) {
  if (!force && !isMyTurn()) return;
  let next = state.currentPlayerIndex;
  if (state.players.filter(p => p.active).length <= 1) return;

  do {
    next = (next + 1) % state.players.length;
  } while (!state.players[next].active);

  await patchState({
    currentPlayerIndex: next,
    turnRolled: false,
    currentRoll: 0,
    reachable: [],
    log: [...state.log, `It is now ${state.players[next].name}'s turn.`]
  });

  setTimeout(maybeBotTurn, 500);
}

function maybeBotTurn() {
  const cp = currentPlayer();
  if (mode !== "solo" || !cp || cp.kind !== "bot" || state.status !== "playing") return;

  setTimeout(async () => {
    if (!currentPlayer() || currentPlayer().kind !== "bot") return;

    const roll = 1 + Math.floor(Math.random() * 6);
    const reachable = getReachable(cp.row, cp.col, roll);
    const target = pick(reachable.length ? reachable : [{ row: cp.row, col: cp.col }]);
    const players = state.players.map((p, i) =>
      i === state.currentPlayerIndex ? { ...p, row: target.row, col: target.col } : p
    );
    const log = [...state.log, `${cp.name} rolled ${roll} and moved to ${displayTile(target.row, target.col)}.`];

    Object.assign(state, {
      players,
      turnRolled: false,
      currentRoll: 0,
      reachable: [],
      log
    });

    renderAll();
    if (isInRoom(currentPlayer()) && Math.random() > 0.35) {
      await botSuggestion();
    }
    await endTurn(true);
  }, 700);
}

async function botSuggestion() {
  const cp = currentPlayer();
  const guess = {
    suspect: pick(suspects),
    weapon: pick(weapons),
    room: boardLayout[cp.row][cp.col]
  };
  const refute = findRefutingCard(guess, cp);
  const log = [...state.log, `${cp.name} suggests ${guess.suspect}, with the ${guess.weapon}, in the ${guess.room}.`];
  log.push(refute ? `${refute.player.name} disproved ${cp.name}'s suggestion.` : "No player could disprove the suggestion.");
  state.log = log;
  renderAll();
}

function getReachable(startR, startC, moves) {
  const seen = new Set([`${startR},${startC}`]);
  const queue = [{ row: startR, col: startC, dist: 0 }];
  const result = [];

  while (queue.length) {
    const cur = queue.shift();
    if (cur.dist > 0 && cur.dist <= moves && boardLayout[cur.row][cur.col] !== "Empty") {
      result.push({ row: cur.row, col: cur.col });
    }

    for (const [dr, dc] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nr = cur.row + dr;
      const nc = cur.col + dc;
      const tile = boardLayout[nr]?.[nc];
      if (!tile || tile === "Empty") continue;
      const key = `${nr},${nc}`;
      if (seen.has(key) || cur.dist + 1 > moves) continue;
      seen.add(key);
      queue.push({ row: nr, col: nc, dist: cur.dist + 1 });
    }
  }

  return result;
}

function isInRoom(player) {
  if (!player) return false;
  return rooms.includes(boardLayout[player.row][player.col]);
}

function isGuessingRoom(player) {
  if (!player) return false;
  return boardLayout[player.row][player.col] === "Center";
}

function displayTile(row, col) {
  const name = boardLayout[row][col];
  return name === "Center" ? "the Guessing Room" : name;
}

function currentPlayer() {
  return state.players[state.currentPlayerIndex];
}

function viewerPlayer() {
  if (mode === "online") return state.players.find(p => p.id === myPlayerId);
  if (mode === "solo") return state.players.find(p => p.id === myPlayerId) || state.players[0];
  if (mode === "local") return currentPlayer();
  return null;
}

function isMyTurn() {
  if (state.status !== "playing") return false;
  if (mode === "local") return true;
  const cp = currentPlayer();
  return cp && cp.id === myPlayerId;
}

function checkForDefaultWinner(players, log) {
  const active = players.filter(p => p.active);
  if (active.length === 1) {
    log.push(`${active[0].name} wins as the last detective still in the case.`);
    return { status: "ended", winnerId: active[0].id };
  }
  return {};
}

function resetStateInPlace(target) {
  const fresh = freshState();
  Object.keys(target).forEach(k => delete target[k]);
  Object.assign(target, fresh);
  state = target;
}

async function patchState(patch) {
  if (mode === "online") await savePatch(patch);
  else {
    Object.assign(state, patch);
    renderAll();
  }
}

async function savePatch(patch) {
  if (!gameCode) return;
  await updateDoc(doc(firebase.db, "mysteryGames", gameCode), {
    ...patch,
    updatedAt: serverTimestamp()
  });
}

function subscribeGame(code) {
  if (unsubscribe) unsubscribe();
  unsubscribe = onSnapshot(doc(firebase.db, "mysteryGames", code), snap => {
    if (!snap.exists()) {
      message("Game Removed", "This game no longer exists.");
      showHome();
      return;
    }
    state = snap.data();
    if (state.status === "lobby") renderLobby();
    if (state.status === "playing" || state.status === "ended") renderAll();
    if (state.status === "ended" && state.winnerId) {
      const winner = state.players.find(p => p.id === state.winnerId);
      if (winner) $("turnBadge").textContent = `${winner.name} won`;
    }
  });
}

async function askTriple(title, forcedRoom = null, accusation = false) {
  return new Promise(resolve => {
    $("dialogTitle").textContent = title;
    $("dialogBody").innerHTML = `
      <div class="dialog-grid">
        <label>Suspect
          <select id="pickSuspect">${suspects.map(x => `<option>${x}</option>`).join("")}</select>
        </label>
        <label>Weapon
          <select id="pickWeapon">${weapons.map(x => `<option>${x}</option>`).join("")}</select>
        </label>
        <label>Room
          <select id="pickRoom" ${forcedRoom ? "disabled" : ""}>${rooms.map(x => `<option ${x === forcedRoom ? "selected" : ""}>${x}</option>`).join("")}</select>
        </label>
        ${accusation ? `<p class="warning">A wrong final accusation eliminates you. You can only accuse from the Guessing Room.</p>` : ""}
      </div>
    `;
    $("choiceDialog").showModal();

    const handler = () => {
      $("choiceDialog").removeEventListener("close", handler);
      if ($("choiceDialog").returnValue !== "submit") return resolve(null);
      resolve({
        suspect: $("pickSuspect").value,
        weapon: $("pickWeapon").value,
        room: forcedRoom || $("pickRoom").value
      });
    };

    $("choiceDialog").addEventListener("close", handler);
  });
}

function message(title, text) {
  $("messageTitle").textContent = title;
  $("messageText").textContent = text;
  $("messageDialog").showModal();
}

function copyGameCode() {
  if (!gameCode) return;
  navigator.clipboard?.writeText(gameCode);
  $("copyCodeBtn").textContent = "Copied!";
  setTimeout(() => $("copyCodeBtn").textContent = "Copy Game Code", 1200);
}

function resetAll() {
  if (!confirm("Reset this browser's game view?")) return;
  if (unsubscribe) unsubscribe();
  localStorage.removeItem("mysteryNotes");
  location.reload();
}

function makeCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
}

function makeId() {
  return "p_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function label(type) {
  return type[0].toUpperCase() + type.slice(1);
}

function escapeHtml(text) {
  return text.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c]));
}

function loadNotes() {
  try { return JSON.parse(localStorage.getItem("mysteryNotes") || "{}"); }
  catch { return {}; }
}

function saveNotes() {
  localStorage.setItem("mysteryNotes", JSON.stringify(localNotes));
}
