import { activeDemoPilot, demoStory, recordDemoFlight, saveDemoStory } from "./demo-storage.js";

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
  const resultTitle = find("result-title");
  const flightTitle = resultTitle.textContent;
  const retry = find("result-retry");
  const signInResult = find("result-sign-in");
  const save = find("result-save");
  const message = find("result-message");
  const history = find("result-history");
  const signedIn = Boolean(arena.dataset.player);
  const staticPreview = arena.dataset.static === "true";
  const demoPilot = staticPreview ? activeDemoPilot() : null;
  const demoLink = find("demo-menu-link");
  if (demoPilot && demoLink) {
    demoLink.textContent = "My Account";
    demoLink.href += "#account";
  }
  let screen = "loading";
  let parent = "main";
  let mode = "free";
  let result = null;
  let starting = false;
  let story = demoPilot ? demoStory(demoPilot.id) : JSON.parse(arena.dataset.blackout || "null");
  let storyWrites = Promise.resolve();
  let storySaved = true;

  function updateContinue() {
    const button = find("continue-story");
    if (button) button.disabled = !story || story.checkpoint >= 4 || !(signedIn || demoPilot);
  }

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
    if (next === "story-new" && story && (signedIn || demoPilot)
        && !window.confirm("Start a new story and replace your Operation Blackout checkpoint?")) return;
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
      if (next === "story-new") {
        await storyWrites;
        story = signedIn ? await post(arena.dataset.blackoutUrl,{action:"new",run_key:story?.run_key ?? null})
          : {checkpoint:0};
        if (demoPilot) saveDemoStory(demoPilot.id, story.checkpoint);
        storySaved = true;
        next = "story";
        const error = find("story-start-error");
        if (error) error.hidden = true;
      }
    } catch {
      if (next === "story-new") {
        const error = find("story-start-error");
        if (error) {
          error.textContent = "Could not start a new story. Refresh and try again.";
          error.hidden = false;
        }
        return;
      }
      failed = true;
    } finally {
      document.querySelectorAll("[data-start-enabled]").forEach(button => {
        button.disabled = false;
        delete button.dataset.startEnabled;
      });
      starting = false;
      updateContinue();
    }
    mode = next;
    result = null;
    onStart(next, runId, failed, story?.checkpoint);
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
  retry.addEventListener("click", () => start(mode === "story" && result?.completed ? "story-new" : mode));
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
    const localFlight = demoPilot && current?.completed && !current.story && !current.encounter;
    if (save.disabled || (!current?.runId && !localFlight)) return;
    save.disabled = true;
    message.textContent = "Saving flight result…";
    try {
      if (localFlight) {
        recordDemoFlight(demoPilot.id, current);
      } else {
        await post(arena.dataset.runUrl + "/" + encodeURIComponent(current.runId), { elapsed_ms: current.elapsedMs });
      }
      if (result !== current) return;
      message.textContent = localFlight ? "Saved in this browser." : "Saved to your private history.";
      history.hidden = false;
    } catch (error) {
      if (result !== current) return;
      message.textContent = error.message.includes("(401)")
        ? "Your session expired. Sign in again before your next flight."
        : "Could not save. Try again.";
      save.disabled = false;
    }
  });

  updateContinue();
  return {
    show,
    advanceStory(checkpoint) {
      if (!story || story.checkpoint !== checkpoint) return;
      const key = story.run_key;
      story.checkpoint++;
      if (demoPilot) {
        try {
          saveDemoStory(demoPilot.id, story.checkpoint);
        } catch {
          storySaved = false;
        }
      }
      updateContinue();
      if (!signedIn) return;
      storyWrites = storyWrites.then(async () => {
        if (!storySaved) return;
        try {
          await post(arena.dataset.blackoutUrl,{action:"advance",run_key:key,checkpoint});
        } catch {
          storySaved = false;
        }
      });
    },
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
      resultTitle.textContent = flight.story ? "System Initialization" : flight.encounter ? "Drone Intercept" : flightTitle;
      retry.textContent = flight.story ? (flight.completed ? "Replay Chapter" : "Retry Checkpoint") : flight.encounter ? "Retry Encounter" : "Fly Again";
      save.hidden = Boolean(flight.encounter);
      const localFlight = demoPilot && flight.completed && !flight.story && !flight.encounter;
      if (signInResult) signInResult.hidden = Boolean(flight.encounter || (staticPreview && demoPilot));
      find("result-stats").textContent = `${flight.completed ? "Completed" : flight.encounter ? "Suit disabled" : "Time expired"} · ${flight.score} points · ${(flight.elapsedMs / 1000).toFixed(2)} s`;
      save.disabled = !flight.completed || (!flight.runId && !localFlight);
      history.hidden = true;
      message.textContent = flight.completed && !flight.runId && !flight.encounter && !localFlight
        ? staticPreview ? "Sign in before starting another trial to save a result in this browser."
          : signedIn ? "The server could not start this run. Try another flight to save."
            : "Sign in before starting a flight to save it."
        : "";
      if (flight.story && flight.completed) {
        message.textContent = signedIn ? "Saving chapter checkpoint…"
          : demoPilot ? (storySaved ? "Chapter checkpoint saved in this browser." : "Chapter complete. Checkpoint save failed.")
            : staticPreview ? "Chapter complete. Sign in to save future checkpoints in this browser."
            : "Chapter complete. Sign in to save campaign progress.";
        if (signedIn) storyWrites.then(()=>{
          if (result === flight) message.textContent = storySaved ? "Chapter checkpoint saved." : "Chapter complete. Checkpoint save failed.";
        });
      }
      show("result");
    }
  };
}
