export const DEMO_PILOTS = [
  { id: "a", name: "Pilot A", email: "pilot-a@example.test", password: "Midtown-Pilot-A-218!" },
  { id: "b", name: "Pilot B", email: "pilot-b@example.test", password: "Midtown-Pilot-B-218!" },
];

const activeKey = "iron-flight:browser-demo:active";
const historyKey = id => "iron-flight:browser-demo:flights:" + id;

export function activeDemoPilot() {
  try {
    const id = sessionStorage.getItem(activeKey);
    return DEMO_PILOTS.find(pilot => pilot.id === id) ?? null;
  } catch {
    return null;
  }
}

export function selectDemoPilot(pilot) {
  if (pilot) sessionStorage.setItem(activeKey, pilot.id);
  else sessionStorage.removeItem(activeKey);
}

export function readDemoFlights(id) {
  const flights = JSON.parse(localStorage.getItem(historyKey(id)) ?? "[]");
  if (!Array.isArray(flights)) throw new Error("Browser history is unavailable.");
  return flights;
}

export function recordDemoFlight(id, flight) {
  const flights = readDemoFlights(id);
  flights.unshift({ score: flight.score, elapsedMs: flight.elapsedMs, savedAt: new Date().toISOString() });
  localStorage.setItem(historyKey(id), JSON.stringify(flights.slice(0, 100)));
}

const demoKey = (id, section) => "iron-flight:browser-demo:" + section + ":" + id;

export function demoArmorCollection(id, catalog) {
  const savedFlights = readDemoFlights(id).length;
  const unlockedSkins = catalog.skins.filter(skin => skin.flights <= savedFlights).map(skin => skin.id);
  const finish = localStorage.getItem(demoKey(id, "finish"));
  return {
    equipped: { suit: catalog.defaultSuit, skin: unlockedSkins.includes(finish) ? finish : catalog.defaultSkin },
    unlockedSuits: [catalog.defaultSuit],
    unlockedSkins,
    savedFlights,
    achievements: catalog.achievements.filter(item => item.flights <= savedFlights).map(item => item.id),
  };
}

export function equipDemoArmor(id, catalog, suit, skin) {
  const collection = demoArmorCollection(id, catalog);
  if (suit !== catalog.defaultSuit || !collection.unlockedSkins.includes(skin)) {
    throw new Error("This finish is locked.");
  }
  localStorage.setItem(demoKey(id, "finish"), skin);
  return { ...collection, equipped: { suit, skin } };
}

export function demoStory(id) {
  try {
    const checkpoint = JSON.parse(localStorage.getItem(demoKey(id, "story")));
    return Number.isInteger(checkpoint) && checkpoint >= 0 && checkpoint <= 4 ? { checkpoint } : null;
  } catch {
    return null;
  }
}

export function saveDemoStory(id, checkpoint) {
  localStorage.setItem(demoKey(id, "story"), JSON.stringify(checkpoint));
}
