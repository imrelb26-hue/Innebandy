const API_BASE = "https://api.app04.nbf.clh.no/api/v1";
const TOURNAMENT_ID = 450414;
const KAMPSENTER_URL =
  "https://bandyforbundet.no/innebandy/?page_id=15828#/sport/72/season/201073/region/447853/tournament/450414/tab/0";

const sources = {
  scorers: {
    url: `${API_BASE}/nbf/floorball/tournament/players/${TOURNAMENT_ID}`,
    list: document.querySelector("#scorers-list"),
    stat: "goals",
    label: "mål",
    showMoreButton: document.querySelector("#scorers-more"),
  },
  assists: {
    url: `${API_BASE}/nbf/floorball/tournament/players/${TOURNAMENT_ID}`,
    list: document.querySelector("#assists-list"),
    stat: "assists",
    label: "assists",
    showMoreButton: document.querySelector("#assists-more"),
  },
  goalkeepers: {
    url: `${API_BASE}/nbf/floorball/tournament/goalkeeper/${TOURNAMENT_ID}`,
    list: document.querySelector("#goalkeepers-list"),
    stat: "saves",
    label: "redninger",
  },
  savePercentage: {
    list: document.querySelector("#save-percentage-list"),
    stat: "savePercentage",
    label: "%",
  },
  goalPercentage: {
    list: document.querySelector("#goal-percentage-list"),
    stat: "goalPercentage",
    label: "%",
  },
};

const searchInput = document.querySelector("#player-search");
const searchResults = document.querySelector("#search-results");
const status = document.querySelector("#data-status");
const retryButton = document.querySelector("#retry-button");
const tournamentName = document.querySelector("#tournament-name");
const askGeminiButton = document.querySelector("#ask-gemini-button");
const geminiDialog = document.querySelector("#gemini-dialog");
const geminiDialogClose = document.querySelector("#gemini-dialog-close");
const geminiForm = document.querySelector("#gemini-form");
const geminiQuestion = document.querySelector("#gemini-question");
const geminiChat = document.querySelector("#gemini-chat");
const categoryToggle = document.querySelector("#category-toggle");
const categoryPanel = document.querySelector("#category-panel");

let allPlayers = [];
let matchSummaries = [];
let goalEvents = [];
let matchPlayerPerformances = [];

function firstValue(record, keys) {
  for (const key of keys) {
    const value = record?.[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return "";
}

function playerName(record) {
  const directName = firstValue(record, [
    "playerName",
    "fullName",
    "personName",
    "displayName",
    "name",
  ]);
  if (typeof directName === "string") return directName.trim();

  const first = firstValue(record, ["firstName", "playerFirstName", "personFirstName"]);
  const last = firstValue(record, ["lastName", "playerLastName", "personLastName"]);
  if (first || last) return `${first} ${last}`.trim();
  return "";
}

function teamName(record) {
  const team = firstValue(record, ["teamName", "clubName", "team", "club", "organizationName"]);
  if (typeof team === "string") return team;
  return firstValue(team, ["teamName", "clubName", "name"]);
}

function statValue(record, stat) {
  const keys = stat === "saves"
    ? ["saves", "saveCount", "shotsSaved", "savesMade", "numberOfSaves", "redninger"]
    : stat === "goals"
      ? ["goals", "goalCount", "totalGoals", "numberOfGoals", "mål"]
      : ["assists", "assistCount", "totalAssists", "numberOfAssists", "goalAssists"];
  const rawValue = firstValue(record, keys);
  if (rawValue === "") return null;
  const value = Number(rawValue);
  return Number.isFinite(value) ? value : null;
}

function normalizePlayers(data, stat) {
  const records = Array.isArray(data) ? data : data?.result;
  if (!Array.isArray(records)) {
    throw new Error("Statistikk-API-et returnerte et uventet dataformat.");
  }

  const players = records
    .map((record) => ({
      name: playerName(record),
      team: teamName(record) || "Ukjent lag",
      value: statValue(record, stat),
    }))
    .filter((player) => player.name && player.value !== null)
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, "no"));
  if (records.length > 0 && players.length === 0) {
    throw new Error("Statistikk-API-et returnerte data i et ukjent format.");
  }
  return players;
}

function renderEmpty(list, message) {
  list.replaceChildren();
  const item = document.createElement("li");
  item.className = "empty-state";
  item.innerHTML = `
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="8.5"></circle>
      <path d="M12 8v4m0 4h.01"></path>
    </svg>
    <p></p>
  `;
  item.querySelector("p").textContent = message;
  list.append(item);
}

function renderList(list, players, label, showMoreButton) {
  list.replaceChildren();
  list.classList.remove("is-collapsed");
  if (showMoreButton) {
    showMoreButton.hidden = true;
    showMoreButton.textContent = "Se mer";
    showMoreButton.setAttribute("aria-expanded", "false");
  }

  if (players.length === 0) {
    renderEmpty(list, "Statistikk er ikke publisert for denne turneringen ennå.");
    return;
  }

  for (const [index, player] of players.entries()) {
    const item = document.createElement("li");
    item.className = "leader-row";
    item.innerHTML = `
      <span class="leader-rank"></span>
      <span class="leader-player"><strong></strong><span></span></span>
      <span class="leader-value"></span>
    `;
    item.querySelector(".leader-rank").textContent = String(index + 1).padStart(2, "0");
    item.querySelector(".leader-player strong").textContent = player.name;
    item.querySelector(".leader-player span").textContent = player.team;
    item.querySelector(".leader-value").textContent =
      `${new Intl.NumberFormat("no-NO").format(player.value)} ${label}`;
    list.append(item);
  }

  if (showMoreButton) {
    showMoreButton.hidden = players.length <= 8;
    list.classList.toggle("is-collapsed", players.length > 8);
  }
}

function setupShowMore(button, list) {
  button.addEventListener("click", () => {
    const isExpanded = button.getAttribute("aria-expanded") === "true";
    const nextExpanded = !isExpanded;
    button.setAttribute("aria-expanded", String(nextExpanded));
    button.textContent = nextExpanded ? "Vis mindre" : "Se mer";
    list.classList.toggle("is-collapsed", !nextExpanded);
  });
}

function updateSearch() {
  const query = searchInput.value.trim().toLocaleLowerCase("no");
  searchResults.replaceChildren();
  if (!query) return;

  const matches = allPlayers.filter((player) =>
    `${player.name} ${player.team}`.toLocaleLowerCase("no").includes(query),
  );
  if (matches.length === 0) {
    const empty = document.createElement("p");
    empty.className = "search-empty";
    empty.textContent = allPlayers.length
      ? "Ingen spillere fant treff på søket ditt."
      : "Spillersøk blir tilgjengelig når statistikk er publisert.";
    searchResults.append(empty);
    return;
  }

  for (const player of matches.slice(0, 5)) {
    const result = document.createElement("div");
    result.className = "search-result";
    result.innerHTML = `
      <span class="search-result-name"><strong></strong><span></span></span>
      <span class="search-result-stats"></span>
    `;
    result.querySelector(".search-result-name strong").textContent = player.name;
    result.querySelector(".search-result-name span").textContent = player.team;
    result.querySelector(".search-result-stats").textContent = [
      `${player.goals ?? 0} mål`,
      `${player.assists ?? 0} assists`,
      player.saves === undefined ? "" : `${player.saves} redninger`,
    ].filter(Boolean).join(" · ");
    searchResults.append(result);
  }
}

function normalizeText(value) {
  return value
    .toLocaleLowerCase("no")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function formatPlayerStats(player) {
  const stats = [
    player.goals === undefined ? "" : `${player.goals} mål`,
    player.assists === undefined ? "" : `${player.assists} assists`,
    player.saves === undefined ? "" : `${player.saves} redninger`,
  ].filter(Boolean);
  return stats.length ? stats.join(", ") : "ingen publisert statistikk";
}

function formatGoalTime(time) {
  const seconds = Number(time);
  if (!Number.isFinite(seconds) || seconds < 0) return "";
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.round(seconds % 60);
  return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}

function formatMatchDate(matchDate) {
  const date = new Date(matchDate);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("no-NO", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function findPlayer(question) {
  const normalizedQuestion = normalizeText(question);
  const exactMatch = allPlayers.find((item) =>
    normalizedQuestion.includes(normalizeText(item.name)),
  );
  if (exactMatch) return exactMatch;

  const firstNameMatches = allPlayers.filter((item) => {
    const firstName = normalizeText(item.name).split(/\s+/)[0];
    return firstName && normalizedQuestion.includes(firstName);
  });
  return firstNameMatches.length === 1 ? firstNameMatches[0] : undefined;
}

function answerQuestion(question) {
  const normalizedQuestion = normalizeText(question);
  const player = findPlayer(question);

  const asksForGoalTime = normalizedQuestion.includes("nar")
    || normalizedQuestion.includes("når");
  const asksForGoal = normalizedQuestion.includes("mal")
    || normalizedQuestion.includes("mål")
    || normalizedQuestion.includes("score");
  if (player && asksForGoalTime && asksForGoal) {
    const playerGoals = goalEvents.filter((event) =>
      event.name === player.name
      && event.team === player.team
    );
    if (playerGoals.length > 0) {
      return playerGoals.map((event) => {
        const time = formatGoalTime(event.time);
        const date = formatMatchDate(event.matchDate);
        const match = `${event.home} - ${event.away}`;
        const details = [time ? `${time} inn i kampen` : "", match, date]
          .filter(Boolean)
          .join(", ");
        return `${event.name} scoret målet sitt ${details}.`;
      }).join("\n");
    }
    return `Jeg finner ikke måltid for ${player.name} i de publiserte kampene.`;
  }

  if (player) {
    return `${player.name} (${player.team}): ${formatPlayerStats(player)}.`;
  }

  const asksForBest = normalizedQuestion.includes("best")
    || normalizedQuestion.includes("beste");
  const asksForMatch = normalizedQuestion.includes("kamp")
    || normalizedQuestion.includes("match");
  if (asksForBest && asksForMatch) {
    const latestMatch = matchPlayerPerformances[0];
    if (!latestMatch) {
      return "Jeg finner ikke spillerdata for den siste publiserte kampen.";
    }

    const bestPlayer = [...latestMatch.players]
      .sort((a, b) =>
        (b.goals + b.assists) - (a.goals + a.assists)
        || b.goals - a.goals
        || b.assists - a.assists
      )[0];
    if (bestPlayer && (bestPlayer.goals > 0 || bestPlayer.assists > 0)) {
      const details = [
        bestPlayer.goals > 0 ? `${bestPlayer.goals} mål` : "",
        bestPlayer.assists > 0
          ? `${bestPlayer.assists} ${bestPlayer.assists === 1 ? "assist" : "assists"}`
          : "",
      ].filter(Boolean).join(" og ");
      return `Beste spiller i siste publiserte kamp (${latestMatch.home} - ${latestMatch.away}): ${bestPlayer.name} (${bestPlayer.team}) med ${details}.`;
    }

    const bestKeeper = [...latestMatch.keepers]
      .sort((a, b) => b.saves - a.saves || b.savePercentage - a.savePercentage)[0];
    if (bestKeeper && bestKeeper.saves > 0) {
      return `Beste keeper i siste publiserte kamp (${latestMatch.home} - ${latestMatch.away}): ${bestKeeper.name} (${bestKeeper.team}) med ${bestKeeper.saves} redninger og ${bestKeeper.savePercentage}% redningsprosent.`;
    }

    return `Jeg finner ikke nok spillerdata fra siste publiserte kamp (${latestMatch.home} - ${latestMatch.away}).`;
  }

  if (
    normalizedQuestion.includes("kamp")
    || normalizedQuestion.includes("match")
    || normalizedQuestion.includes("resultat")
  ) {
    const requestedMatch = matchSummaries.find((match) =>
      normalizedQuestion.includes(normalizeText(match.home))
      || normalizedQuestion.includes(normalizeText(match.away)),
    );
    const match = requestedMatch || matchSummaries[0];
    if (match) {
      return `Siste publiserte kamp: ${match.home} ${match.homeGoals}-${match.awayGoals} ${match.away}.`;
    }
    return "Jeg finner ikke en publisert kamp i turneringen.";
  }

  if (
    normalizedQuestion.includes("keeper")
    || normalizedQuestion.includes("malvakt")
    || normalizedQuestion.includes("redning")
  ) {
    const keeper = allPlayers
      .filter((item) => item.saves !== undefined)
      .sort((a, b) => b.saves - a.saves)[0];
    if (keeper) {
      return `${keeper.name} (${keeper.team}) har flest redninger i de publiserte kampene: ${keeper.saves}.`;
    }
    return "Keeperstatistikk er ikke publisert ennå.";
  }

  if (normalizedQuestion.includes("assist")) {
    const leader = allPlayers
      .filter((item) => item.assists !== undefined)
      .sort((a, b) => b.assists - a.assists)[0];
    if (leader) {
      return `${leader.name} (${leader.team}) leder assists med ${leader.assists}.`;
    }
  }

  if (
    normalizedQuestion.includes("mal")
    || normalizedQuestion.includes("toppscorer")
    || normalizedQuestion.includes("scorer")
  ) {
    const leader = allPlayers
      .filter((item) => item.goals !== undefined)
      .sort((a, b) => b.goals - a.goals)[0];
    if (leader) {
      return `${leader.name} (${leader.team}) leder målstatistikken med ${leader.goals} mål.`;
    }
  }

  const topScorer = allPlayers
    .filter((item) => item.goals !== undefined)
    .sort((a, b) => b.goals - a.goals)[0];
  const topAssist = allPlayers
    .filter((item) => item.assists !== undefined)
    .sort((a, b) => b.assists - a.assists)[0];
  if (topScorer || topAssist) {
    const summaries = [];
    if (topScorer) {
      summaries.push(`Toppscorer: ${topScorer.name} med ${topScorer.goals} mål.`);
    }
    if (topAssist) {
      summaries.push(`Mest assists: ${topAssist.name} med ${topAssist.assists}.`);
    }
    return summaries.join("\n");
  }

  return "Jeg finner ikke nok statistikk til å svare på det spørsmålet.";
}

function appendChatMessage(message, kind) {
  const item = document.createElement("p");
  item.className = `chat-message is-${kind}`;
  item.textContent = message;
  geminiChat.append(item);
  geminiChat.scrollTop = geminiChat.scrollHeight;
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Kampsenteret svarte med HTTP ${response.status}.`);
  }
  return response.json();
}

async function loadStatistics() {
  status.classList.remove("is-error");
  status.classList.add("is-loading");
  status.querySelector("span:last-child").textContent = "Laster statistikk";
  retryButton.hidden = true;
  allPlayers = [];
  matchSummaries = [];
  goalEvents = [];
  matchPlayerPerformances = [];
  for (const source of [sources.scorers, sources.assists]) {
    source.showMoreButton.hidden = true;
    source.showMoreButton.textContent = "Se mer";
    source.showMoreButton.setAttribute("aria-expanded", "false");
    source.list.classList.remove("is-collapsed");
  }

  const [playerResult, goalkeeperResult, tournamentResult, matchesResult] = await Promise.allSettled([
    fetchJson(sources.scorers.url),
    fetchJson(sources.goalkeepers.url),
    fetchJson(`${API_BASE}/ta/Tournament/?tournamentId=${TOURNAMENT_ID}`),
    fetchJson(`${API_BASE}/ta/TournamentMatches/?tournamentId=${TOURNAMENT_ID}`),
  ]);

  let hasError = false;
  let playerStats = [];
  let assists = [];
  let matchKeeperStats = [];

  if (playerResult.status === "fulfilled") {
    try {
      const sourceData = playerResult.value;
      playerStats = normalizePlayers(sourceData, "goals");
      assists = normalizePlayers(sourceData, "assists");
      renderList(
        sources.scorers.list,
        playerStats,
        sources.scorers.label,
        sources.scorers.showMoreButton,
      );
      renderList(
        sources.assists.list,
        assists,
        sources.assists.label,
        sources.assists.showMoreButton,
      );

      const byName = new Map();
      for (const player of playerStats) {
        byName.set(`${player.name}|${player.team}`, {
          name: player.name,
          team: player.team,
          goals: player.value,
          assists: 0,
        });
      }
      for (const player of assists) {
        const key = `${player.name}|${player.team}`;
        const existing = byName.get(key) ?? { name: player.name, team: player.team };
        existing.assists = player.value;
        if (existing.goals === undefined) existing.goals = 0;
        byName.set(key, existing);
      }
      allPlayers = [...byName.values()];
    } catch (error) {
      hasError = true;
      renderEmpty(sources.scorers.list, error.message);
      renderEmpty(sources.assists.list, error.message);
    }
  } else {
    hasError = true;
    renderEmpty(sources.scorers.list, "Kunne ikke hente målstatistikk fra Kampsenteret.");
    renderEmpty(sources.assists.list, "Kunne ikke hente assiststatistikk fra Kampsenteret.");
  }

  // The tournament statistics endpoints can be empty while match statistics
  // are already available. Build player and keeper statistics from incidents.
  if (matchesResult.status === "fulfilled") {
    const matches = Array.isArray(matchesResult.value?.matches)
      ? matchesResult.value.matches
      : [];
    matchSummaries = matches
      .filter((match) => match.matchResult)
      .map((match) => ({
        home: match.hometeamOverriddenName || match.hometeam,
        away: match.awayteamOverriddenName || match.awayteam,
        homeGoals: match.matchResult.homeGoals,
        awayGoals: match.matchResult.awayGoals,
        matchDate: match.matchDate,
      }))
      .sort((a, b) => b.matchDate.localeCompare(a.matchDate));

    if (matches.length > 0) {
      const incidentResults = await Promise.allSettled(
        matches
          .filter((match) => match.matchResult)
          .map((match) =>
            fetchJson(`${API_BASE}/ta/MatchIncidents/?matchId=${match.matchId}`)
              .then((data) => ({ match, data })),
          ),
      );

      const matchPlayers = new Map();
      const matchKeepers = new Map();
      const matchGoalEvents = [];
      for (const result of incidentResults) {
        if (result.status !== "fulfilled") continue;
        const { match, data } = result.value;
        const teamsByOrg = new Map([
          [match.hometeamId, match.hometeamOverriddenName || match.hometeam],
          [match.awayteamId, match.awayteamOverriddenName || match.awayteam],
        ]);
        const matchPlayerMap = new Map();
        const matchKeeperMap = new Map();
        for (const incident of data?.matchIncidents || []) {
          if (
            incident.incidentSubType === "Målvakt"
            && (incident.incidentType === "Skudd" || incident.incidentType === "Mål")
          ) {
            const name = `${incident.firstName || ""} ${incident.lastName || ""}`.trim();
            const team = teamsByOrg.get(incident.orgId) || "Ukjent lag";
            const key = `${name}|${team}`;
            const keeper = matchKeeperMap.get(key) || {
              name,
              team,
              shotsAgainst: 0,
              goalsAgainst: 0,
            };
            keeper.shotsAgainst += 1;
            if (incident.incidentType === "Mål") keeper.goalsAgainst += 1;
            matchKeeperMap.set(key, keeper);
          }

          if (incident.incidentType !== "Mål") continue;
          if (incident.incidentSubType !== "Målscorer" && incident.incidentSubType !== "Assist") continue;
          if (!incident.firstName && !incident.lastName) continue;

          const name = `${incident.firstName || ""} ${incident.lastName || ""}`.trim();
          const team = teamsByOrg.get(incident.orgId) || "Ukjent lag";
          const key = `${name}|${team}`;
          const existing = matchPlayerMap.get(key) || { name, team, value: 0, assists: 0 };
          if (incident.incidentSubType === "Målscorer") existing.value += 1;
          if (incident.incidentSubType === "Assist") existing.assists += 1;
          matchPlayerMap.set(key, existing);

          if (incident.incidentSubType === "Målscorer") {
            matchGoalEvents.push({
              name,
              team,
              time: incident.time,
              matchDate: match.matchDate,
              home: match.hometeamOverriddenName || match.hometeam,
              away: match.awayteamOverriddenName || match.awayteam,
            });
          }
        }

        for (const [key, player] of matchPlayerMap) {
          const existing = matchPlayers.get(key) || {
            name: player.name,
            team: player.team,
            value: 0,
            assists: 0,
          };
          existing.value += player.value;
          existing.assists += player.assists;
          matchPlayers.set(key, existing);
        }

        for (const [key, keeper] of matchKeeperMap) {
          const existing = matchKeepers.get(key) || {
            name: keeper.name,
            team: keeper.team,
            shotsAgainst: 0,
            goalsAgainst: 0,
          };
          existing.shotsAgainst += keeper.shotsAgainst;
          existing.goalsAgainst += keeper.goalsAgainst;
          matchKeepers.set(key, existing);
        }

        matchPlayerPerformances.push({
          matchDate: match.matchDate,
          home: match.hometeamOverriddenName || match.hometeam,
          away: match.awayteamOverriddenName || match.awayteam,
          players: [...matchPlayerMap.values()].map((player) => ({
            name: player.name,
            team: player.team,
            goals: player.value,
            assists: player.assists,
          })),
          keepers: [...matchKeeperMap.values()].map((keeper) => ({
            name: keeper.name,
            team: keeper.team,
            saves: keeper.shotsAgainst - keeper.goalsAgainst,
            savePercentage: keeper.shotsAgainst
              ? Math.round(((keeper.shotsAgainst - keeper.goalsAgainst) / keeper.shotsAgainst) * 100)
              : 0,
          })),
        });
      }

      matchPlayerPerformances.sort((a, b) => b.matchDate.localeCompare(a.matchDate));
      goalEvents = matchGoalEvents;
      matchKeeperStats = [...matchKeepers.values()]
        .map((keeper) => ({
          name: keeper.name,
          team: keeper.team,
          value: keeper.shotsAgainst - keeper.goalsAgainst,
          shotsAgainst: keeper.shotsAgainst,
          goalsAgainst: keeper.goalsAgainst,
          savePercentage: keeper.shotsAgainst
            ? Math.round(((keeper.shotsAgainst - keeper.goalsAgainst) / keeper.shotsAgainst) * 100)
            : 0,
        }))
        .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, "no"));

      if (matchPlayers.size > 0) {
        const fallbackPlayers = [...matchPlayers.values()];
        if (playerStats.length === 0) {
          playerStats = fallbackPlayers
            .filter((player) => player.value > 0)
            .map((player) => ({ name: player.name, team: player.team, value: player.value }))
            .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, "no"));
          renderList(
            sources.scorers.list,
            playerStats,
            sources.scorers.label,
            sources.scorers.showMoreButton,
          );
        }
        if (assists.length === 0) {
          assists = fallbackPlayers
            .filter((player) => player.assists > 0)
            .map((player) => ({ name: player.name, team: player.team, value: player.assists }))
            .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, "no"));
          renderList(
            sources.assists.list,
            assists,
            sources.assists.label,
            sources.assists.showMoreButton,
          );
        }

        const byName = new Map(allPlayers.map((player) => [`${player.name}|${player.team}`, player]));
        for (const player of fallbackPlayers) {
          const key = `${player.name}|${player.team}`;
          const existing = byName.get(key) ?? { name: player.name, team: player.team };
          existing.goals = player.value;
          existing.assists = player.assists;
          byName.set(key, existing);
        }
        allPlayers = [...byName.values()];
      }
    }
  } else {
    hasError = true;
  }

  let goalkeepers = [];
  if (goalkeeperResult.status === "fulfilled") {
    try {
      goalkeepers = normalizePlayers(goalkeeperResult.value, "saves");
    } catch (error) {
      hasError = true;
    }
  } else {
    hasError = true;
  }

  if (goalkeepers.length === 0 && matchKeeperStats.length > 0) {
    goalkeepers = matchKeeperStats;
  }
  if (goalkeepers.length > 0) {
    renderList(sources.goalkeepers.list, goalkeepers, sources.goalkeepers.label);
    for (const player of goalkeepers) {
      const existing = allPlayers.find(
        (item) => item.name === player.name && item.team === player.team,
      );
      if (existing) {
        existing.saves = player.value;
        existing.savePercentage = player.savePercentage;
      } else {
        allPlayers.push({
          ...player,
          goals: 0,
          assists: 0,
          saves: player.value,
        });
      }

      const savePercentagePlayers = goalkeepers
        .filter((player) => player.savePercentage !== undefined)
        .map((player) => ({
          name: player.name,
          team: player.team,
          value: player.savePercentage,
        }))
        .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, "no"));
      renderList(
        sources.savePercentage.list,
        savePercentagePlayers,
        sources.savePercentage.label,
      );

      const totalGoals = playerStats.reduce((sum, player) => sum + player.value, 0);
      const goalPercentagePlayers = totalGoals
        ? playerStats
          .map((player) => ({
            name: player.name,
            team: player.team,
            value: Math.round((player.value / totalGoals) * 1000) / 10,
          }))
          .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, "no"))
        : [];
      renderList(
        sources.goalPercentage.list,
        goalPercentagePlayers,
        sources.goalPercentage.label,
      );
    }
  } else {
    renderEmpty(
      sources.goalkeepers.list,
      "Keeperstatistikk er ikke publisert for denne turneringen ennå.",
    );
  }

  if (tournamentResult.status === "fulfilled") {
    const tournament = Array.isArray(tournamentResult.value)
      ? tournamentResult.value[0]
      : tournamentResult.value;
    if (tournament?.tournamentName) {
      tournamentName.textContent = tournament.tournamentName;
    }
  } else {
    hasError = true;
  }

  status.classList.remove("is-loading");
  status.classList.toggle("is-error", hasError);
  status.querySelector("span:last-child").textContent = hasError
    ? "Noe statistikk kunne ikke lastes"
    : allPlayers.length === 0
      ? "Ingen publisert statistikk"
      : "Oppdatert fra Kampsenteret";
  retryButton.hidden = !hasError;
  updateSearch();
}

document.querySelector("#player-search-form").addEventListener("submit", (event) => {
  event.preventDefault();
});
searchInput.addEventListener("input", updateSearch);
retryButton.addEventListener("click", loadStatistics);

setupShowMore(sources.scorers.showMoreButton, sources.scorers.list);
setupShowMore(sources.assists.showMoreButton, sources.assists.list);

categoryToggle.addEventListener("click", () => {
  const isExpanded = categoryToggle.getAttribute("aria-expanded") === "true";
  categoryToggle.setAttribute("aria-expanded", String(!isExpanded));
  categoryPanel.hidden = isExpanded;
});

for (const categoryLink of categoryPanel.querySelectorAll("a")) {
  categoryLink.addEventListener("click", () => {
    categoryToggle.setAttribute("aria-expanded", "false");
    categoryPanel.hidden = true;
  });
}

askGeminiButton.addEventListener("click", () => {
  geminiDialog.showModal();
  geminiQuestion.focus();
});

geminiDialogClose.addEventListener("click", () => {
  geminiDialog.close();
});

geminiDialog.addEventListener("click", (event) => {
  if (event.target === geminiDialog) geminiDialog.close();
});

for (const suggestion of document.querySelectorAll("[data-prompt]")) {
  suggestion.addEventListener("click", () => {
    geminiQuestion.value = suggestion.dataset.prompt;
    geminiQuestion.focus();
  });
}

geminiForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const question = geminiQuestion.value.trim();
  if (!question) return;
  appendChatMessage(question, "user");
  appendChatMessage(answerQuestion(question), "assistant");
  geminiQuestion.value = "";
});

document.querySelector(".source-link").href = KAMPSENTER_URL;
loadStatistics();
