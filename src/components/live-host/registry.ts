/**
 * Tiny module-level registry so the chat panel and the hero stage can find each other
 * without prop drilling: whichever LiveHostStage is currently on screen registers itself,
 * and the chat calls say()/react()/setLookTarget() on it.
 */
import type { LiveHostStage } from './stage';

type Host = LiveHostStage;

let activeFull: Host | null = null;
let activeDock: Host | null = null;
let dockPrimary = false;

export function registerFullHost(stage: Host | null) {
  if (stage) activeFull = stage;
  else if (activeFull) activeFull = null;
}
export function unregisterFullHost(stage: Host) {
  if (activeFull === stage) activeFull = null;
}
export function registerDockHost(stage: Host | null) {
  activeDock = stage;
}
export function unregisterDockHost(stage: Host) {
  if (activeDock === stage) activeDock = null;
}
/** While the chat panel is open its dock host is the one that talks; otherwise the hero wins. */
export function setDockPrimary(on: boolean) { dockPrimary = on; }

/** The visible host: the chat dock while the panel is open, else the hero stage, else the dock. */
export function getActiveHost(): Host | null {
  return dockPrimary ? activeDock ?? activeFull ?? null : activeFull ?? activeDock ?? null;
}
export function getFullHost(): Host | null { return activeFull; }
export function getDockHost(): Host | null { return activeDock; }
