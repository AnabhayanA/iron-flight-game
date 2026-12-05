export function createFlightMenu(arena, { onPause, onStart, onScreen }) {
  const find = id => document.getElementById(id);
  const panels = {
    main: find("flight-menu"), pause: find("city-menu"), modes: find("flight-modes"),
    settings: find("flight-settings"), suits: find("flight-suits"), controls: find("flight-controls"), result: find("flight-result")
  };
  const pauseObjective = find("pause-objective");
  const currentObjective = find("flight-objective");
  const canvas = find("city");
  const hud = find("flight-hud");
  const hint = find("city-hint");
  const readout = find("city-flight-readout");
  const save = find("result-save");
  const message = find("result-message");
  const history = find("result-history");
  const signedIn = Boolean(arena.dataset.player);
  const staticPreview = arena.dataset.static === "true";
  let screen = "loading";
  let parent = "main";
  let mode = "free";
  let result = null;
  let starting = false;

  function show(next) {
    screen = next;
    if (next === "pause" && pauseObjective) {
      pauseObjective.textContent = currentObjective.textContent.trim() || "Explore Midtown at your own pace.";
    }
    for (const [name, panel] of Object.entries(panels)) panel.hidden = name !== next;
    const playing = next === "play";
    hud.hidden = hint.hidden = canvas.inert = !playing;
    if (!playing) readout.hidden = true;
    onPause(!playing);
    onScreen(next);
    if (playing) canvas.focus();
    else panels[next]?.querySelector("button:not(:disabled), a")?.focus();
  }

  async function post(url, body) {
    const response = await fetch(url, {
      method: "POST",
      headers: { "X-CSRF-Token": arena.dataset.csrf, "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    if (!response.ok) throw new Error("Request failed (" + response.status + ")");
    return response.json();
  }

  async function start(next) {
    if (starting) return;
    starting = true;
    let runId = null;
    let failed = false;
    for (const button of document.querySelectorAll("[data-mode], #flight-play, #flight-restart, #result-retry")) {
      if (!button.disabled) {
        button.dataset.startEnabled = "true";
        button.disabled = true;
      }
    }
    try {
      if (next === "flight" && signedIn) ({ id: runId } = await post(arena.dataset.runUrl, {}));
    } catch {
      failed = true;
    } finally {
      document.querySelectorAll("[data-start-enabled]").forEach(button => {
        button.disabled = false;
        delete button.dataset.startEnabled;
      });
      starting = false;
    }
    mode = next;
    result = null;
    onStart(next, runId, failed);
    show("play");
  }

  for (const button of document.querySelectorAll("[data-open]")) {
    button.addEventListener("click", () => {
      if (starting) return;
      parent = screen;
      show(button.dataset.open);
    });
  }
  for (const button of document.querySelectorAll("[data-back]")) {
    button.addEventListener("click", () => { if (!starting) show(parent); });
  }
  for (const button of document.querySelectorAll("[data-mode]")) {
    button.addEventListener("click", () => start(button.dataset.mode));
  }

  find("flight-play").addEventListener("click", () => start("free"));
  find("city-pause").addEventListener("click", () => show("pause"));
  find("city-resume").addEventListener("click", () => { if (!starting) show("play"); });
  find("flight-restart").addEventListener("click", () => start(mode));
  find("result-retry").addEventListener("click", () => start("flight"));
  for (const id of ["flight-return", "result-return"]) {
    find(id).addEventListener("click", () => {
      if (starting) return;
      result = null;
      onStart("free", null, false);
      show("main");
    });
  }

  save.addEventListener("click", async () => {
    const current = result;
    if (!current?.runId || save.disabled) return;
    save.disabled = true;
    message.textContent = "Saving flight result…";
    try {
      await post(arena.dataset.runUrl + "/" + encodeURIComponent(current.runId), { elapsed_ms: current.elapsedMs });
      if (result !== current) return;
      message.textContent = "Saved to your private history.";
      history.hidden = false;
    } catch (error) {
      if (result !== current) return;
      message.textContent = error.message.includes("(401)")
        ? "Your session expired. Sign in again before your next flight."
        : "Could not save. Try again.";
      save.disabled = false;
    }
  });

  return {
    show,
    restart() { start(mode); },
    escape() {
      if (starting) return;
      if (screen === "play") show("pause");
      else if (screen === "pause") show("play");
      else if (["modes", "settings", "controls", "suits"].includes(screen)) show(parent);
    },
    complete(flight) {
      if (screen !== "play") return;
      result = flight;
      find("result-stats").textContent = `${flight.completed ? "Completed" : "Time expired"} · ${flight.score} points · ${(flight.elapsedMs / 1000).toFixed(2)} s`;
      save.disabled = !flight.completed || !flight.runId;
      history.hidden = true;
      message.textContent = flight.completed && !flight.runId
        ? staticPreview ? "Saving is available when running the Flask app."
          : signedIn ? "The server could not start this run. Try another flight to save."
            : "Sign in before starting a flight to save it."
        : "";
      show("result");
    }
  };
}
