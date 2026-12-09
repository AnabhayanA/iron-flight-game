import { activeDemoPilot, demoArmorCollection, equipDemoArmor } from "./demo-storage.js";
import { createArmorPreview } from "./armor-preview.js";

export function createArmorCollection(arena, catalog, collection, character, renderer, environment) {
  const find = id => document.getElementById(id);
  const stage = find("armor-stage");
  const preview = createArmorPreview(renderer, environment, stage);
  const finishSelect = find("armor-finish");
  const equip = find("armor-equip");
  const message = find("armor-message");
  const demo = find("armor-demos");
  const signIn = Boolean(arena.dataset.player);
  const staticPreview = arena.dataset.static === "true";
  const demoPilot = staticPreview ? activeDemoPilot() : null;
  const suits = [...catalog.suits, ...(catalog.exhibits || [])];
  const skins = new Map(catalog.skins.map(skin => [skin.id, skin]));
  const defaultIndex = suits.findIndex(item => item.id === catalog.defaultSuit);
  let index = defaultIndex;
  let selectedSkin = catalog.defaultSkin;
  let open = false;
  let saving = false;
  let refresh = 0;
  let refreshing = false;
  let hasCollection = Boolean(collection);
  let current = collection || {
    equipped: { suit: catalog.defaultSuit, skin: catalog.defaultSkin },
    unlockedSuits: [catalog.defaultSuit], unlockedSkins: [catalog.defaultSkin],
    achievements: [], savedFlights: 0
  };
  let previousScreenWasSuits = false;

  function loadDemoCollection() {
    try {
      current = demoArmorCollection(demoPilot.id, catalog);
      hasCollection = true;
    } catch {
      hasCollection = false;
      message.textContent = "Browser demo progress could not be read.";
    }
  }

  if (demoPilot) loadDemoCollection();

  for (const skin of skins.values()) {
    finishSelect.add(new Option(skin.name, skin.id));
  }

  function applyEquipped() {
    character.setFinish(skins.get(current.equipped.skin));
  }

  function renderSelection() {
    const suit = suits[index];
    const skin = skins.get(selectedSkin);
    const available = Boolean(suit.asset);
    const modelPath = suit.asset || suit.exhibit;
    const unlocked = current.unlockedSuits.includes(suit.id) && current.unlockedSkins.includes(skin.id);
    const equipped = current.equipped.suit === suit.id && current.equipped.skin === skin.id;
    find("armor-mark").textContent = suit.mark;
    find("armor-name").textContent = suit.name;
    find("armor-description").textContent = suit.description;
    find("armor-count").textContent = `${index + 1} / ${suits.length}`;
    find("armor-status").textContent = suit.exhibit ? "Display Only" : !available ? "Coming Soon" : equipped ? "Equipped" : unlocked ? "Unlocked" : "Locked";
    const equippedSuit = suits.find(item => item.id === current.equipped.suit);
    find("armor-equipped").textContent = `Equipped · ${equippedSuit?.mark} · ${skins.get(current.equipped.skin)?.name}`;
    find("armor-placeholder").hidden = Boolean(modelPath);
    find("armor-preview-tip").hidden = !modelPath;
    find("armor-finish-controls").hidden = !available;
    find("armor-progress").hidden = !available;
    demo.hidden = !available;
    finishSelect.value = skin.id;
    for (const option of finishSelect.options) {
      const item = skins.get(option.value);
      const locked = !current.unlockedSkins.includes(item.id);
      option.text = item.name + (locked ? " · Locked" : "");
    }
    const goal = skin.flights;
    const bar = find("armor-unlock-bar");
    bar.max = Math.max(1, goal);
    bar.value = goal ? Math.min(current.savedFlights, goal) : 1;
    find("armor-requirement").textContent = goal
      ? `${Math.min(current.savedFlights, goal)} / ${goal} saved Flight Checks`
      : "Included with Mark III";
    const achievements = catalog.achievements.filter(item => current.achievements.includes(item.id));
    find("armor-achievements").textContent = achievements.map(item => item.name).join(" · ");
    equip.hidden = !available;
    equip.disabled = saving || refreshing || !(signIn || demoPilot) || !hasCollection || !unlocked || equipped;
    equip.textContent = equipped ? "Equipped" : "Equip";
    const path = modelPath ? new URL(modelPath, new URL(arena.dataset.assetBase, location.href)).href : undefined;
    preview.show(path, available ? skin : undefined).catch(() => { message.textContent = "The armor preview could not load."; });
  }

  function navigate(step) {
    index = (index + step + suits.length) % suits.length;
    message.textContent = "";
    renderSelection();
  }

  find("armor-previous").addEventListener("click", () => navigate(-1));
  find("armor-next").addEventListener("click", () => navigate(1));
  for (const button of demo.querySelectorAll("button")) {
    button.addEventListener("click", () => {
      message.textContent = preview.play(button.dataset.clips.split("|"))
        ? ""
        : "This animation is unavailable for the current preview.";
    });
  }
  finishSelect.addEventListener("change", () => {
    selectedSkin = finishSelect.value;
    message.textContent = "";
    renderSelection();
  });

  equip.addEventListener("click", async () => {
    if (equip.disabled) return;
    const suit = suits[index].id;
    const skin = selectedSkin;
    saving = true;
    equip.disabled = true;
    message.textContent = "Equipping armor…";
    try {
      if (demoPilot) {
        current = equipDemoArmor(demoPilot.id, catalog, suit, skin);
      } else {
        const response = await fetch(arena.dataset.armorUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": arena.dataset.csrf },
          body: JSON.stringify({ suit, skin })
        });
        if (!response.ok) throw new Error("Armor update failed");
        current = await response.json();
      }
      applyEquipped();
      message.textContent = demoPilot ? "Armor equipped for this browser demo pilot." : "Armor equipped.";
    } catch {
      message.textContent = "Could not equip this armor. Reopen Suits to refresh your collection.";
    } finally {
      saving = false;
      if (open) renderSelection();
    }
  });

  applyEquipped();
  return {
    render() { if (open) preview.render(); },
    async screen(next) {
      open = next === "suits";
      if (!open) {
        if (previousScreenWasSuits) preview.close();
        previousScreenWasSuits = false;
        return;
      }
      previousScreenWasSuits = true;
      message.textContent = demoPilot || signIn ? ""
        : staticPreview ? "Choose a browser demo pilot to unlock finishes with saved Flight Trials."
          : "Sign in and save Flight Checks to unlock finishes.";
      if (demoPilot) {
        loadDemoCollection();
        applyEquipped();
      }
      index = suits.findIndex(item => item.id === current.equipped.suit);
      if (index < 0) index = defaultIndex;
      selectedSkin = current.equipped.skin;
      const ticket = ++refresh;
      refreshing = signIn && !saving;
      renderSelection();
      if (!refreshing) return;
      try {
        const latest = await fetchArmorCollection(arena);
        if (ticket !== refresh) return;
        current = latest;
        hasCollection = true;
        applyEquipped();
      } catch {
        if (ticket !== refresh) return;
        hasCollection = false;
        if (open) message.textContent = "Your armor collection is temporarily unavailable.";
      }
      refreshing = false;
      if (open) renderSelection();
    }
  };
}

export async function fetchArmorCollection(arena) {
  const response = await fetch(arena.dataset.armorUrl, { signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw new Error("Armor collection unavailable");
  return response.json();
}
