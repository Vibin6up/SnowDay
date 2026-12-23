/* What the list of chapters and the tour itself share: the ticks (kept with the account), the looks, and the way out. */
import { api } from "../js/state.js";

let looks = null;
export const looksReady = () => looks || (looks = new Promise((ok) => {
  document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: "tour/tour.css", onload: ok, onerror: ok }));
}));
export const inTour = () => new URLSearchParams(location.search).has("tour");

/** { offered, done } from the server. When it cannot be reached the tour works all the same, without ticks. */
export const seen = () => api.more((call) => call("GET", "/me/tour"));
let last = Promise.resolve();
const finished = new Set();
/** Everything finished on this page is sent each time, so one lost call is made good by the next. */
export function tick(id, clear = false) {
  if (clear) finished.clear();
  if (id) finished.add(id);
  last = api.more((call) => call("PUT", "/me/tour", { done: [...finished], ...(clear ? { clear } : {}) })).catch(() => {});
  return last;
}
/** Back to the real page. The sample goes with the page that held it. */
export async function leave() {
  await Promise.race([last, new Promise((r) => setTimeout(r, 2000))]);
  location.assign(location.pathname);
}
