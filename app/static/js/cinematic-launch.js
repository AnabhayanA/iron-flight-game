const shots = [
  ["02-superhero-landing.webp", "Landing", "Press F in flight to begin a controlled landing."],
  ["03-forward-flight.webp", "Flight", "Hold Space to climb or C to descend."],
  ["04-repulsor-combat.webp", "Repulsors", "Press Q to ready the suit on the ground. Use 1 for both palms, 4 for left, or 5 for right."],
  ["05-midtown-rooftop.webp", "Recon", "Approach rooftops slowly and look for a clear landing area."]
];

export function rotateLaunchArt(screen) {
  const layers = [...screen.querySelectorAll(".loading-art img")];
  const tip = screen.querySelector("#cinematic-tip");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let shot = Math.floor(Math.random() * shots.length);
  let active = 1;
  let stopped = false;
  let timer;
  async function next() {
    const [file, title, hint] = shots[shot];
    const layer = layers[1-active];
    layer.src = new URL("../cinematic/"+file, import.meta.url).href;
    try {
      await layer.decode();
      if (stopped) return;
      layers[active].classList.remove("is-visible");
      layer.classList.add("is-visible");
      active = 1-active;
      tip.textContent = title+" · "+hint;
    } catch {
      // A failed decorative image never blocks game startup.
    }
    if (!stopped && !reducedMotion) {
      shot = (shot+1)%shots.length;
      timer = setTimeout(next, 4300);
    }
  }
  next();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
