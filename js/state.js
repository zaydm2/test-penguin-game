// Shared game state. Every module reads/writes this one object instead of importing main.js,
// which keeps the module graph one-directional (no circular imports).
export const G = {
  // filled in by main.js at boot
  scene: null, camera: null, renderer: null, player: null, npcs: [], current: null, currentId: null,
  save: null, persist: null, keys: {}, bursts: null, ui: {}, labels: null,
  // gameplay flags
  started: false, hitStop: 0, camKick: null, warmth: 0, zone: 'town', interact: null,
  mode: 'play' // 'play' | 'photo' | 'vista' | 'fishing' | 'brew'
};

// Chain a hook: several modules can all listen to G.onX / G.keyHandler. For handlers that can
// "consume" an event (return true), the first one that does stops the chain.
export function hook(name, fn) {
  const prev = G[name];
  G[name] = prev ? (...a) => fn(...a) || prev(...a) : fn;
}
