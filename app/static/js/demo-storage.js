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
