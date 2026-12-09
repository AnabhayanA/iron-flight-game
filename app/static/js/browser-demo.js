import { activeDemoPilot, DEMO_PILOTS, readDemoFlights, selectDemoPilot } from "./demo-storage.js";

const title = document.querySelector("#demo-title");
const status = document.querySelector("#demo-status");
const login = document.querySelector("#demo-login");
const menu = document.querySelector("#demo-return");
const account = document.querySelector("#demo-account");
const accountLink = document.querySelector("#demo-account-link");
const history = document.querySelector("#history");
const historyLink = document.querySelector("#demo-history-link");
const historyMessage = document.querySelector("#demo-history-message");
const historyList = document.querySelector("#demo-history-list");

function render() {
  const pilot = activeDemoPilot();
  const inHistory = Boolean(pilot) && location.hash === "#history";
  const pageName = !pilot ? "Sign In" : inHistory ? "Player History" : "My Account";
  title.textContent = pageName;
  document.title = pageName + " | Iron Flight";
  login.hidden = Boolean(pilot);
  document.querySelector("#demo-notice").hidden = Boolean(pilot);
  account.hidden = !pilot;
  history.hidden = !inHistory;
  accountLink.hidden = !inHistory;
  historyLink.hidden = inHistory;

  if (!pilot) return;
  document.querySelector("#demo-account-name").textContent = pilot.name + " · " + pilot.email;
  if (!inHistory) return;
  historyList.replaceChildren();
  try {
    const flights = readDemoFlights(pilot.id);
    historyMessage.textContent = flights.length ? "Flight Trials saved in this browser."
      : "No Flight Trials saved in this browser yet.";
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

login.addEventListener("submit", event => {
  event.preventDefault();
  const pilot = DEMO_PILOTS.find(item => item.email === login.elements.email.value.trim().toLowerCase()
    && item.password === login.elements.password.value);
  if (!pilot) {
    status.textContent = "Username or password is incorrect.";
    return;
  }
  try {
    selectDemoPilot(pilot);
    login.reset();
    status.textContent = "";
    if (location.hash === "#history") render();
    else window.location.replace(menu.href);
  } catch {
    status.textContent = "Browser storage is unavailable.";
  }
});

document.querySelector("#demo-sign-out").addEventListener("click", () => {
  selectDemoPilot(null);
  window.location.replace(menu.href);
});

window.addEventListener("hashchange", render);
render();
