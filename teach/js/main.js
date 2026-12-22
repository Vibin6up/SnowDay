/* Dashboard skeleton: proves that the page, the back end and the server work together. P-12 replaces this screen. */
import { createApi, pickBackend } from "./backend.js";

const backend = pickBackend();
const api = createApi(backend);
const app = document.getElementById("app");

/** Make an element. Text always goes in as text, so a name can never become markup. */
function el(tag, props, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}

async function showStatus() {
  const card = el("section", { className: "card" }, el("h2", {}, "Connection"));
  const state = el("p", {}, "Checking...");
  state.setAttribute("role", "status");
  card.append(state);
  app.replaceChildren(card);
  try {
    const h = await api.health();
    state.className = h.ok ? "good" : "bad";
    state.textContent = h.ok ? "Connected." : "The server answers, but part of it is not working.";
    card.append(el("dl", { className: "facts" },
      el("dt", {}, "Answers from"), el("dd", {}, backend.name === "sample" ? "Made-up sample data" : "The Snow Day server"),
      el("dt", {}, "Database"), el("dd", {}, h.db ? "Working" : "Not working"),
      el("dt", {}, "Database version"), el("dd", {}, h.migration || (h.db ? "Not set up yet" : "Unknown"))));
  } catch (e) {
    state.className = "bad";
    state.textContent = e.message;
  }
  card.append(el("button", { type: "button", onclick: showStatus }, "Check again"));
}

showStatus();
