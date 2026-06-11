const suspects = ["Avery Scarlet", "Blake Plum", "Casey Peacock", "Devon Green", "Emerson Mustard", "Finley White"];
const weapons = ["Candlestick", "Dagger", "Rope", "Wrench", "Revolver", "Lead Pipe"];
const rooms = ["Kitchen", "Ballroom", "Conservatory", "Library", "Study", "Hall", "Lounge", "Dining Room", "Billiard Room"];

const playerColors = ["#e2b25f", "#9ad0ff", "#ff9a9a", "#9affb5", "#d7a2ff", "#fff09a"];

const boardLayout = [
  ["Kitchen", "Hallway", "Ballroom", "Hallway", "Conservatory", "Hallway", "Study"],
  ["Hallway", "Hallway", "Hallway", "Hallway", "Hallway", "Hallway", "Hallway"],
  ["Dining Room", "Hallway", "Billiard Room", "Hallway", "Library", "Hallway", "Lounge"],
  ["Hallway", "Hallway", "Hallway", "Foyer", "Hallway", "Hallway", "Hallway"],
  ["Study", "Hallway", "Hallway", "Hallway", "Hallway", "Hallway", "Kitchen"]
];

const state = {
  players: [],
  currentPlayer: 0,
  started: false,
  solution: null,
  deck: [],
  turnRolled: false,
  currentRoll: 0,
  reachable: [],
  eliminated: []
};

const $ = (id) => document.getElementById(id);

const setupScreen = $("setupScreen");
const gameScreen = $("gameScreen");
const playerName = $("playerName");
const playersList = $("playersList");
const board = $("board");
const logEl = $("log");
const choiceDialog = $("choiceDialog");
const dialogTitle = $("dialogTitle");
const dialogBody = $("dialogBody");
const dialogSubmit = $("dialogSubmit");
const winnerDialog = $("winnerDialog");

$("addPlayerBtn").addEventListener("click", addPlayer);
$("startBtn").addEventListener("click", startGame);
$("resetBtn").addEventListener("click", resetGame);
$("rollBtn").addEventListener("click", rollDice);
$("suggestBtn").addEventListener("click", makeSuggestion);
$("accuseBtn").addEventListener("click", makeAccusation);
$("endTurnBtn").addEventListener("click", endTurn);
$("revealBtn").addEventListener("click", toggleHand);
playerName.addEventListener("keydown", (e) => {
  if (e.key === "Enter") addPlayer();
});

function addPlayer() {
  const name = playerName.value.trim();
  if (!name) return;
  if (state.players.length >= 6) return alert("Maximum 6 players.");
  if (state.players.some(p => p.name.toLowerCase() === name.toLowerCase())) return alert("That name is already used.");

  state.players.push({
    name,
    hand: [],
    row: 3,
    col: 3,
    notes: {},
    active: true,
    color: playerColors[state.players.length]
  });

  playerName.value = "";
  renderPlayersList();
}

function renderPlayersList() {
  playersList.innerHTML = "";
  state.players.forEach((p, i) => {
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.textContent = `${i + 1}. ${p.name}`;
    playersList.appendChild(chip);
  });
}

function startGame() {
  if (state.players.length < 2) return alert("Add at least 2 players.");
  state.started = true;
  setupScreen.classList.add("hidden");
  gameScreen.classList.remove("hidden");

  const solution = {
    suspect: pick(suspects),
    weapon: pick(weapons),
    room: pick(rooms)
  };
  state.solution = solution;

  const remaining = [
    ...suspects.filter(x => x !== solution.suspect).map(name => ({ type: "suspect", name })),
    ...weapons.filter(x => x !== solution.weapon).map(name => ({ type: "weapon", name })),
    ...rooms.filter(x => x !== solution.room).map(name => ({ type: "room", name }))
  ];

  state.deck = shuffle(remaining);
  state.deck.forEach((card, i) => state.players[i % state.players.length].hand.push(card));

  for (const p of state.players) {
    [...suspects, ...weapons, ...rooms].forEach(card => p.notes[card] = false);
  }

  addLog("The mystery begins. One suspect, one weapon, and one room are sealed in the case file.");
  renderAll();
}

function resetGame() {
  if (!confirm("Reset the whole game?")) return;
  location.reload();
}

function renderAll() {
  renderBoard();
  renderSidebar();
  renderNotepad();
}

function renderSidebar() {
  const p = current();
  $("currentPlayerName").textContent = p ? p.name : "—";
  $("currentLocation").textContent = p ? `Location: ${boardLayout[p.row][p.col]}` : "Location: —";
  $("rollResult").textContent = state.currentRoll ? `Roll: ${state.currentRoll}` : "Roll: —";
  $("rollBtn").disabled = state.turnRolled || !p.active;
  $("suggestBtn").disabled = !isCurrentPlayerInRoom() || !p.active;
  $("accuseBtn").disabled = !p.active;
  renderHand(false);
}

function renderBoard() {
  board.innerHTML = "";
  for (let r = 0; r < boardLayout.length; r++) {
    for (let c = 0; c < boardLayout[r].length; c++) {
      const name = boardLayout[r][c];
      const tile = document.createElement("button");
      tile.className = `tile ${rooms.includes(name) ? "room" : "hall"}`;
      tile.innerHTML = `<span>${name}</span>`;
      tile.disabled = true;

      if (state.reachable.some(pos => pos.row === r && pos.col === c)) {
        tile.disabled = false;
        tile.classList.add("reachable");
        tile.addEventListener("click", () => moveCurrentPlayer(r, c));
      }

      const playersHere = state.players
        .map((p, i) => ({ ...p, index: i }))
        .filter(p => p.row === r && p.col === c);

      if (playersHere.length) {
        const holder = document.createElement("div");
        holder.className = "players-on-tile";
        playersHere.forEach(p => {
          const token = document.createElement("span");
          token.className = "token";
          token.style.background = p.color;
          token.textContent = p.name[0].toUpperCase();
          token.title = p.name;
          holder.appendChild(token);
        });
        tile.appendChild(holder);
      }

      board.appendChild(tile);
    }
  }
}

function renderHand(show) {
  const box = $("handCards");
  if (!show) {
    box.className = "cards muted";
    box.textContent = "Hidden";
    return;
  }

  box.className = "cards";
  box.innerHTML = "";
  current().hand.forEach(card => {
    const div = document.createElement("div");
    div.className = `card ${card.type}`;
    div.textContent = `${label(card.type)}: ${card.name}`;
    box.appendChild(div);
  });
}

function toggleHand() {
  const box = $("handCards");
  const hidden = box.textContent === "Hidden";
  renderHand(hidden);
}

function renderNotepad() {
  const p = current();
  const notepad = $("notepad");
  notepad.innerHTML = "";
  [
    ["Suspects", suspects],
    ["Weapons", weapons],
    ["Rooms", rooms]
  ].forEach(([title, list]) => {
    const group = document.createElement("div");
    group.className = "note-group";
    group.innerHTML = `<h3>${title}</h3>`;
    list.forEach(name => {
      const row = document.createElement("label");
      row.className = "note-card" + (p.notes[name] ? " checked" : "");
      row.innerHTML = `<input type="checkbox" ${p.notes[name] ? "checked" : ""}/><span>${name}</span>`;
      row.querySelector("input").addEventListener("change", e => {
        p.notes[name] = e.target.checked;
        renderNotepad();
      });
      group.appendChild(row);
    });
    notepad.appendChild(group);
  });
}

function rollDice() {
  if (state.turnRolled) return;
  state.currentRoll = 1 + Math.floor(Math.random() * 6);
  state.turnRolled = true;
  state.reachable = getReachable(current().row, current().col, state.currentRoll);
  addLog(`${current().name} rolled ${state.currentRoll}.`);
  renderAll();
}

function getReachable(startR, startC, moves) {
  const seen = new Set([`${startR},${startC}`]);
  const queue = [{ row: startR, col: startC, dist: 0 }];
  const result = [];

  while (queue.length) {
    const cur = queue.shift();
    if (cur.dist > 0 && cur.dist <= moves) result.push({ row: cur.row, col: cur.col });

    for (const [dr, dc] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nr = cur.row + dr, nc = cur.col + dc;
      if (!boardLayout[nr] || !boardLayout[nr][nc]) continue;
      const key = `${nr},${nc}`;
      if (seen.has(key) || cur.dist + 1 > moves) continue;
      seen.add(key);
      queue.push({ row: nr, col: nc, dist: cur.dist + 1 });
    }
  }

  return result;
}

function moveCurrentPlayer(row, col) {
  const p = current();
  p.row = row;
  p.col = col;
  state.reachable = [];
  addLog(`${p.name} moved to ${boardLayout[row][col]}.`);
  renderAll();
}

async function makeSuggestion() {
  const p = current();
  if (!isCurrentPlayerInRoom()) return alert("You must be in a room to make a suggestion.");

  const room = boardLayout[p.row][p.col];
  const result = await askTriple("Make a Suggestion", room);
  if (!result) return;

  addLog(`${p.name} suggests: ${result.suspect}, with the ${result.weapon}, in the ${room}.`);

  const shown = findRefutingCard(result, p);
  if (shown) {
    addLog(`${shown.player.name} can disprove the suggestion and secretly shows a ${label(shown.card.type)} card.`);
    alert(`${shown.player.name} shows ${p.name}: ${shown.card.name}`);
  } else {
    addLog("No player could disprove the suggestion.");
  }

  renderAll();
}

async function makeAccusation() {
  const result = await askTriple("Make an Accusation");
  if (!result) return;

  const correct =
    result.suspect === state.solution.suspect &&
    result.weapon === state.solution.weapon &&
    result.room === state.solution.room;

  if (correct) {
    $("winnerTitle").textContent = "Case Solved!";
    $("winnerText").textContent = `${current().name} wins! The solution was ${state.solution.suspect}, with the ${state.solution.weapon}, in the ${state.solution.room}.`;
    winnerDialog.showModal();
    addLog(`${current().name} solved the case and wins!`);
  } else {
    current().active = false;
    addLog(`${current().name} made a false accusation and is out of the investigation.`);
    alert("Wrong accusation. You are out, but your cards can still disprove suggestions.");
    if (state.players.filter(p => p.active).length <= 1) {
      const winner = state.players.find(p => p.active);
      $("winnerTitle").textContent = "Last Detective Standing";
      $("winnerText").textContent = `${winner.name} wins by default. The solution was ${state.solution.suspect}, with the ${state.solution.weapon}, in the ${state.solution.room}.`;
      winnerDialog.showModal();
    }
    endTurn();
  }
}

function findRefutingCard(guess, suggester) {
  const start = state.players.indexOf(suggester);
  for (let offset = 1; offset < state.players.length; offset++) {
    const player = state.players[(start + offset) % state.players.length];
    const matches = player.hand.filter(card =>
      card.name === guess.suspect || card.name === guess.weapon || card.name === guess.room
    );
    if (matches.length) return { player, card: pick(matches) };
  }
  return null;
}

function endTurn() {
  state.turnRolled = false;
  state.currentRoll = 0;
  state.reachable = [];

  do {
    state.currentPlayer = (state.currentPlayer + 1) % state.players.length;
  } while (!current().active);

  addLog(`It is now ${current().name}'s turn.`);
  renderAll();
}

function isCurrentPlayerInRoom() {
  const p = current();
  return rooms.includes(boardLayout[p.row][p.col]);
}

function current() {
  return state.players[state.currentPlayer];
}

function addLog(text) {
  const p = document.createElement("p");
  p.textContent = text;
  logEl.prepend(p);
}

function askTriple(title, forcedRoom = null) {
  return new Promise(resolve => {
    dialogTitle.textContent = title;
    dialogBody.innerHTML = `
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
      </div>
    `;

    choiceDialog.showModal();

    const handler = () => {
      choiceDialog.removeEventListener("close", handler);
      if (choiceDialog.returnValue !== "submit") return resolve(null);
      resolve({
        suspect: $("pickSuspect").value,
        weapon: $("pickWeapon").value,
        room: forcedRoom || $("pickRoom").value
      });
    };

    choiceDialog.addEventListener("close", handler);
  });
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
