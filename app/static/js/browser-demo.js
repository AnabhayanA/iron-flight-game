import { activeDemoPilot, DEMO_PILOTS, readDemoFlights, selectDemoPilot } from "./demo-storage.js";

const status = document.querySelector("#demo-status");
const picker = document.querySelector("#demo-picker");
const login = document.querySelector("#demo-login");
const menu = document.querySelector("#demo-return");
const signOut = document.querySelector("#demo-sign-out");
const historyMessage = document.querySelector("#demo-history-message");
const historyList = document.querySelector("#demo-history-list");

function usePilot(pilot) {
  try {
    selectDemoPilot(pilot);
    window.location.replace(menu.href);
  } catch {
    status.textContent = "Browser storage is unavailable. You can still play as a guest.";
  }
}

function drawHistory() {
  const pilot = activeDemoPilot();
  signOut.hidden = !pilot;
  historyList.replaceChildren();
  if (!pilot) {
    historyMessage.textContent = "Choose a demo pilot to see its history.";
    return;
  }

  try {
    const flights = readDemoFlights(pilot.id);
    historyMessage.textContent = flights.length ? "Saved on this device for " + pilot.name + "."
      : pilot.name + " has no saved Flight Trial results in this browser.";
    for (const flight of flights) {
      const row = document.createElement("li");
      row.textContent = "Flight Trial · " + flight.score + " points · " +
        (flight.elapsedMs / 1000).toFixed(2) + " s · " + new Date(flight.savedAt).toLocaleDateString();
      historyList.append(row);
    }
  } catch {
    historyMessage.textContent = "Browser history could not be read.";
  }
}

function button(label, action) {
  const control = document.createElement("button");
  control.type = "button";
  control.className = "menu-button";
  control.textContent = label;
  control.addEventListener("click", action);
  return control;
}

for (const pilot of DEMO_PILOTS) {
  const section = document.createElement("section");
  const heading = document.createElement("h2");
  heading.textContent = pilot.name;
  section.append(heading);
  for (const [label, value] of [["Email", pilot.email], ["Password", pilot.password]]) {
    const line = document.createElement("p");
    const credential = document.createElement("code");
    credential.textContent = value;
    const copy = button("Copy " + label.toLowerCase(), async () => {
      try {
        await navigator.clipboard.writeText(value);
        status.textContent = label + " copied.";
      } catch {
        status.textContent = "Select the credential text to copy it.";
      }
    });
    line.append(label + " ", credential, copy);
    section.append(line);
  }
  section.append(button("Play as " + pilot.name, () => usePilot(pilot)));
  picker.append(section);
}

login.addEventListener("submit", event => {
  event.preventDefault();
  const pilot = DEMO_PILOTS.find(item => item.email === login.elements.email.value.trim().toLowerCase()
    && item.password === login.elements.password.value);
  if (pilot) usePilot(pilot);
  else status.textContent = "Use one of the public demo credential pairs above.";
});

signOut.addEventListener("click", () => {
  selectDemoPilot(null);
  status.textContent = "Demo pilot cleared for this tab.";
  drawHistory();
});

drawHistory();
const requested = new URLSearchParams(window.location.search).get("pilot");
const shortcut = DEMO_PILOTS.find(pilot => pilot.id === requested);
if (shortcut) usePilot(shortcut);
