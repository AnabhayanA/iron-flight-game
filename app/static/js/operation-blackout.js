export const BLACKOUT_OBJECTIVES = [
  "JARVIS · Walk 4 m to calibrate the suit.",
  "JARVIS · Thrusters ready. Press F and climb to 8 m.",
  "JARVIS · Unidentified network traffic detected. Use F to land inside the ring. Take off first if grounded.",
  "JARVIS · The drones are hostile. Take off, lock with X, and use 1, 4, or 5."
];

export function blackoutGate(step, origin, physics, wasAirborne) {
  const dx=physics.current.x-origin.x, dz=physics.current.z-origin.z;
  const distance=dx*dx+dz*dz;
  if (step===0) return !physics.flying && physics.grounded && distance>=16;
  if (step===1) return physics.flying && physics.current.y-origin.y>=8;
  return step===2 && wasAirborne && physics.grounded && !physics.flying && distance<=64;
}
